// Fixed-shape, owner-scoped campaign records; all database calls use the owner's token.
const {supa}=require('./session');
const metrics=require('../../campaign-metrics');
const {isDeepStrictEqual}=require('node:util');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DRIVE=/^[a-zA-Z0-9_-]{10,128}$/;
const TABLE='/rest/v1/ai_studio_campaigns', FOLDERS='/rest/v1/ai_studio_cabinet_folders';
const FIELDS='id,title,revision,data', LIMIT=262144;
const formats=['article','audio','video','thumb','blog','pin'];
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('\0')===keys.slice().sort().join('\0');
const str=(v,max,required=false)=>typeof v==='string'&&v.length<=max&&!v.includes('\0')&&(!required||!!v.trim());
const uuid=v=>typeof v==='string'&&UUID.test(v);
function day(v,empty=false){
  if(empty&&v==='')return true;
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))return false;
  const d=new Date(v+'T00:00:00Z');return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===v;
}
function unique(values){return new Set(values.map(v=>v.trim().toLowerCase())).size===values.length;}
function validRankPlan(p){
  return exact(p,['source','observed','position','steps'])&&day(p.observed)&&
    ['serpapi','serpclean'].includes(p.source)&&Number.isInteger(p.position)&&p.position>3&&p.position<=1000&&
    Array.isArray(p.steps)&&p.steps.length===6&&p.steps.every(s=>
      exact(s,['title','detail','day','done'])&&str(s.title,100,true)&&str(s.detail,1200,true)&&day(s.day)&&typeof s.done==='boolean');
}
function valid(data){
  if(!exact(data,['market','keywords',...(Object.hasOwn(data||{},'tracking')?['tracking']:[])])||!str(data.market,80)||!Array.isArray(data.keywords)||
     data.keywords.length<1||data.keywords.length>50)return false;
  if(!data.keywords.every(k=>exact(k,['term','ranks','angles',...(Object.hasOwn(k||{},'rankPlan')?['rankPlan']:[])])&&
     (!Object.hasOwn(k,'rankPlan')||validRankPlan(k.rankPlan))&&str(k.term,160,true)&&
     Array.isArray(k.ranks)&&k.ranks.length<=90&&k.ranks.every(r=>exact(r,['day','position'])&&day(r.day)&&
       Number.isInteger(r.position)&&r.position>=1&&r.position<=1000)&&
     new Set(k.ranks.map(r=>r.day)).size===k.ranks.length&&Array.isArray(k.angles)&&
     k.angles.length>=1&&k.angles.length<=12&&k.angles.every(a=>
       exact(a,['question','note','assets'])&&str(a.question,200,true)&&str(a.note,500)&&
       !!a.assets&&typeof a.assets==='object'&&!Array.isArray(a.assets)&&
       Object.keys(a.assets).every(key=>formats.includes(key)&&
         exact(a.assets[key],['title','body','status','day','refs','style'])&&
         str(a.assets[key].title,160)&&str(a.assets[key].body,10000)&&
         ['planned','draft','ready'].includes(a.assets[key].status)&&day(a.assets[key].day,true)&&
         Array.isArray(a.assets[key].refs)&&a.assets[key].refs.length<=20&&
         a.assets[key].refs.every(id=>typeof id==='string'&&DRIVE.test(id))&&
         new Set(a.assets[key].refs).size===a.assets[key].refs.length&&
         Number.isInteger(a.assets[key].style)&&a.assets[key].style>=0&&a.assets[key].style<=2))&&
     unique(k.angles.map(a=>a.question))))return false;
  return unique(data.keywords.map(k=>k.term))&&(!Object.hasOwn(data,'tracking')||metrics.valid(data.tracking,data.keywords))&&Buffer.byteLength(JSON.stringify(data),'utf8')<=LIMIT;
}
function validRow(row){return exact(row,['id','title','revision','data'])&&uuid(row.id)&&str(row.title,160,true)&&
  Number.isSafeInteger(row.revision)&&row.revision>=1&&row.revision<=2147483647&&valid(row.data);}
const result=(res,status,value)=>res.status(status).json(value);
const invalid=res=>result(res,400,{error:'Invalid campaign request.'});
const conflict=res=>result(res,409,{error:'Campaign changed or is unavailable. Refresh and try again.'});
const unavailable=res=>result(res,503,{error:'Campaign storage is unavailable. Try again shortly.'});
const options={redirect:'error'};
async function read(path,user,opts={}){return supa(path,user.token,{...options,signal:AbortSignal.timeout(10000),...opts});}
async function array(response){const data=await response.json().catch(()=>null);if(!Array.isArray(data))throw Error('database');return data;}
async function folder(folderId,user){
  const r=await read(FOLDERS+'?id=eq.'+folderId+'&owner_id=eq.'+user.id+'&select=id&limit=1',user);
  if(!r.ok)throw Error('database');return (await array(r)).length===1;
}
// A day overview can span many projects. Keep drafts, URLs, instructions,
// files and full measurement histories inside the individual project.
function overviewCampaign(row){
  const {saved_at,...campaign}=row;
  if(!validRow(campaign))throw Error('invalid record');
  const {id,title,revision,data}=campaign;
  const keywords=data.keywords.map(({term,rankPlan,angles})=>({
    term,rankPlan:rankPlan&&{steps:rankPlan.steps.map(({title,day,done})=>({title,day,done}))},
    angles:angles.map(({assets})=>({assets:Object.fromEntries(Object.entries(assets)
      .map(([key,{title,status,day}])=>[key,{title,status,day}]))}))
  }));
  const links=(data.tracking||[]).map(({title,channel,points})=>({title,channel,points:points.slice(-2)}));
  return {id,title,revision,saved_at,data:{market:data.market,keywords},links};
}
function overviewReport(report){
  const reduce=({term,position,depth,top,history,crossCheck,monthly,local})=>({
    term,position,depth,top:top?.slice(0,1),history:history?.slice(-1),crossCheck,monthly,
    local:local&&reduce(local)
  });
  const group=g=>g&&{...g,rows:g.rows.map(reduce)};
  return {marketMismatch:report.marketMismatch,info:report.info&&{site:report.info.site},
    organic:group(report.organic),opportunityReview:group(report.opportunityReview)};
}
async function handle(action,body,user,res,readBaseline){
  try{
    const overview=body?.overview===true;
    if(action==='campaign-videos'){
      if(!user?.token||!uuid(user.id))return result(res,401,{error:'Please sign in.'});
      const preview=body?.preview===true;
      if(!exact(body,['action','folderId','id','revision','ids',...(preview?['preview']:[])])||!uuid(body.folderId)||!uuid(body.id)||
        !Number.isSafeInteger(body.revision)||body.revision<1||!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>(preview?1:24)||
        !body.ids.every(id=>typeof id==='string'&&/^[-_A-Za-z0-9]{11}$/.test(id))||new Set(body.ids).size!==body.ids.length)return invalid(res);
      const query=new URLSearchParams({id:'eq.'+body.id,folder_id:'eq.'+body.folderId,owner_id:'eq.'+user.id,select:FIELDS});
      const response=await read(TABLE+'?'+query,user);
      if(!response.ok)throw Error('database');
      const rows=await array(response);
      if(rows.length!==1||!validRow(rows[0])||rows[0].id!==body.id)return result(res,404,{error:'Campaign unavailable.'});
      if(rows[0].revision!==body.revision)return conflict(res);
      if(!await folder(body.folderId,user))return result(res,404,{error:'Cabinet folder is unavailable.'});
      // A preview checks a single link entered by the owner. A background
      // refresh can only request links saved in this exact campaign revision.
      if(!preview){
        const linked=new Set((rows[0].data.tracking||[]).filter(v=>['youtube','video'].includes(v.channel))
          .map(v=>metrics.videoId(v.url)).filter(Boolean));
        if(body.ids.some(id=>!linked.has(id)))return invalid(res);
      }
      try{
        const data=await readBaseline(body.ids.join(','));
        if(!exact(data,['videos'])||!Array.isArray(data.videos)||data.videos.length>body.ids.length)throw Error();
        const seen=new Set();
        for(const video of data.videos){
          if(!exact(video,['id','title','views','responses'])||!body.ids.includes(video.id)||seen.has(video.id)||
             !str(video.title,200,true)||/\p{C}/u.test(video.title)||
             ![video.views,video.responses].every(n=>n===null||Number.isSafeInteger(n)&&n>=0))throw Error();
          seen.add(video.id);
        }
        return result(res,200,{videos:data.videos});
      }catch{return result(res,503,{error:'Video statistics unavailable. Check Jupiter and try again.'});}
    }
    if(action==='campaign-baseline'||action==='campaign-briefing'){
      if(!user?.token||!uuid(user.id))return result(res,401,{error:'Please sign in.'});
      if(!exact(body,['action','folderId','id',...(overview?['overview','revision']:[])])||body.action!==action||
          !uuid(body.folderId)||!uuid(body.id)||overview&&(action!=='campaign-briefing'||
          !Number.isSafeInteger(body.revision)||body.revision<1))return invalid(res);
      const query=new URLSearchParams({id:'eq.'+body.id,folder_id:'eq.'+body.folderId,owner_id:'eq.'+user.id,select:FIELDS});
      const response=await read(TABLE+'?'+query,user);
      if(!response.ok)throw Error('database');
      const rows=await array(response);
      if(rows.length!==1||!validRow(rows[0])||rows[0].id!==body.id)return result(res,404,{error:'Campaign unavailable.'});
      if(overview&&rows[0].revision!==body.revision)return conflict(res);
      const {openFolder,projectRoot}=require('./cabinet');
      const opened=await openFolder(body.folderId,user);
      const root=opened&&projectRoot(opened.items);
      if(!root)return result(res,404,{error:'A single reviewed project folder is required.'});
      try{
        const data=await readBaseline(root);
        const report=require('./seo').projectReport(data,rows[0].data.keywords,rows[0].data.market);
        return result(res,200,overview?overviewReport(report):report);
      }catch{return result(res,503,{error:'Search baseline unavailable. Check Jupiter and try again.'});}
    }
    const list=action==='campaign-list';
    if(!(list?exact(body,['action','folderId',...(overview?['overview']:[])]):action==='campaign-save'&&exact(body,['action','folderId','id','title','revision','data']))||
      !uuid(body.folderId))return invalid(res);
    if(!list&&(!uuid(body.id)||!str(body.title,160,true)||!Number.isSafeInteger(body.revision)||
       body.revision<0||body.revision>2147483646||!valid(body.data)))return invalid(res);
    if(!await folder(body.folderId,user))return result(res,404,{error:'Cabinet folder is unavailable.'});
    if(list){
      const r=await read(TABLE+'?folder_id=eq.'+body.folderId+'&owner_id=eq.'+user.id+'&select='+FIELDS+(overview?',saved_at':'')+'&order=title.asc,id.asc&limit=101',user);
      if(!r.ok)throw Error('database');
      const campaigns=await array(r);
      if(campaigns.length>100||Buffer.byteLength(JSON.stringify(campaigns),'utf8')>4194304)throw Error('invalid records');
      if(overview)return result(res,200,{campaigns:campaigns.map(overviewCampaign)});
      if(!campaigns.every(validRow))throw Error('invalid records');
      return result(res,200,{campaigns});
    }
    const title=body.title.trim();
    if(body.revision===0){
      const row={id:body.id,owner_id:user.id,folder_id:body.folderId,title,revision:1,data:body.data};
      const r=await read(TABLE+'?select='+FIELDS,user,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(row)});
      if(r.ok){const rows=await array(r);return rows.length===1&&validRow(rows[0])?result(res,200,{campaign:rows[0]}):unavailable(res);}
      if(r.status!==409)return [400,401,403].includes(r.status)?conflict(res):unavailable(res);
      const prior=await read(TABLE+'?id=eq.'+body.id+'&owner_id=eq.'+user.id+'&select='+FIELDS+',folder_id',user);
      if(!prior.ok)throw Error('database');
      const rows=await array(prior), item=rows.length===1?rows[0]:null;
      if(item&&item.folder_id===body.folderId&&item.title===title&&item.revision===1&&isDeepStrictEqual(item.data,body.data)){
        const {folder_id,...campaign}=item;return validRow(campaign)?result(res,200,{campaign}):unavailable(res);
      }
      return conflict(res);
    }
    const qs=new URLSearchParams({id:'eq.'+body.id,folder_id:'eq.'+body.folderId,owner_id:'eq.'+user.id,
      title:'eq.'+title,revision:'eq.'+body.revision,select:FIELDS});
    const r=await read(TABLE+'?'+qs,user,{method:'PATCH',headers:{Prefer:'return=representation'},
      body:JSON.stringify({revision:body.revision+1,data:body.data})});
    if(!r.ok)return [400,401,403,409].includes(r.status)?conflict(res):unavailable(res);
    const rows=await array(r);
    if(rows.length===1)return validRow(rows[0])?result(res,200,{campaign:rows[0]}):unavailable(res);
    if(rows.length!==0)return unavailable(res);
    // A lost response may be retried once. Equivalent data at exactly the next
    // revision already satisfies this request; any different state is stale.
    const prior=await read(TABLE+'?id=eq.'+body.id+'&owner_id=eq.'+user.id+'&select='+FIELDS+',folder_id',user);
    if(!prior.ok)throw Error('database');
    const found=await array(prior), item=found.length===1?found[0]:null;
    if(item&&item.folder_id===body.folderId&&item.title===title&&item.revision===body.revision+1&&isDeepStrictEqual(item.data,body.data)){
      const {folder_id,...campaign}=item;return validRow(campaign)?result(res,200,{campaign}):unavailable(res);
    }
    return conflict(res);
  }catch{return unavailable(res);}
}
module.exports={handle,overviewCampaign,overviewReport};
