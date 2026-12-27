// Signed-in day reads. Keep notebooks, provider IDs and drafts server-side.
'use strict';
const {supa}=require('./session');
const {projectRoot}=require('./cabinet');
const {overviewCampaign,overviewReport}=require('./campaigns');
const {projectReport}=require('./seo');
const {summarize}=require('../../opportunity-desk');

async function rows(user,table,fields,filter='',limit=250){
  const all=[];
  for(let offset=0;offset<5000;offset+=limit){
    const response=await supa('/rest/v1/ai_studio_'+table+'?owner_id=eq.'+user.id+
      '&select='+fields+'&order=id.asc&limit='+limit+'&offset='+offset+filter,
      user.token,{redirect:'error',signal:AbortSignal.timeout(8500)});
    if(!response.ok)throw Error('Storage unavailable');
    const batch=await response.json();
    if(!Array.isArray(batch)||batch.length>limit)throw Error('Invalid response');
    all.push(...batch);
    if(batch.length<limit)return all;
  }
  throw Error('Use individual reads');
}
async function context(user){
  // Only provisioned links are eligible. No submitted search or location.
  const refs=await rows(user,'cabinet_items','body,url','&kind=eq.link&title=eq.Local%20forecast',2);
  const link=refs.length===1&&/^https:\/\/forecast\.weather\.gov\/MapClick\.php\?lat=(-?\d+\.\d{1,3})&lon=(-?\d+\.\d{1,3})$/.exec(refs[0].url);
  const place=link?{city:refs[0].body,point:link[1]+','+link[2]}:{};
  return require('./day-context').read(place);
}
function group(records){
  const groups=new Map();
  for(const {folder_id,...data} of records){
    if(!groups.has(folder_id))groups.set(folder_id,[]);
    groups.get(folder_id).push(data);
  }
  return groups;
}
async function portfolio(user,read){
  const [items,plans,ideas]=await Promise.all([
    rows(user,'cabinet_items','folder_id,id,kind,title,url,done,position,revision,created_at,saved_at'),
    rows(user,'campaigns','folder_id,id,title,data,revision,saved_at','',15),
    rows(user,'cabinet_items','folder_id,id,kind,title,body','&kind=eq.note&title=like.Income%20%C2%B7%20*',100)
  ]);
  const notebooks=group(items),campaigns=group(plans),income=group(ideas);
  const ids=[...new Set([...notebooks.keys(),...campaigns.keys(),...income.keys()])];
  const records=[],checks=[],reportsByRoot=new Map();
  for(const folderId of ids){
    const book=notebooks.get(folderId)||[],root=projectRoot(book);
    const record={folderId,reports:[],items:book.sort((a,b)=>a.position-b.position||
      a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id))
      .map(({kind,title,done,revision,position,saved_at,created_at})=>
        ({kind,title,done,revision,saved_at,created_at:position<0?null:created_at}))};
    records.push(record);
    if(income.has(folderId))record.income=summarize(income.get(folderId));
    try{record.campaigns=(campaigns.get(folderId)||[]).map(overviewCampaign);}
    catch{continue;}
    if(!root||!record.campaigns.length)continue;
    // A connector report belongs to a Drive root. Never repeat the read per market.
    checks.push(async()=>{
      if(!reportsByRoot.has(root))reportsByRoot.set(root,Promise.resolve().then(()=>read(root)).catch(()=>null));
      const data=await reportsByRoot.get(root);
      for(const c of record.campaigns){
        let report;
        try{report=overviewReport(projectReport(data,c.data.keywords,c.data.market));}
        catch{report={error:true};}
        record.reports.push([c.id,report]);
      }
    });
  }
  async function work(){while(checks.length)await checks.shift()();}
  await Promise.all([work(),work()]);
  if(Buffer.byteLength(JSON.stringify(records))>3900000)throw Error('Use individual reads');
  return {records};
}
async function handle(action,body,user,res,read){
  if(!user?.token||!user.id)return res.status(401).json({error:'Please sign in.'});
  if(body?.action!==action||Object.keys(body).length!==1||!['cabinet-day','day-context','opportunity-leads'].includes(action))
    return res.status(400).json({error:'Invalid overview request.'});
  try{
    if(action==='opportunity-leads'){
      const {checked,rows}=await read(),now=Math.floor(Date.now()/1000);
      if(!Number.isInteger(checked)||checked>now+60||now-checked>=86400||!Array.isArray(rows)||rows.length>4)
        throw Error('Stale market index');
      return res.status(200).json({checked,rows:rows.filter(({at,title,url})=>
        Number.isInteger(at)&&at<=checked&&now-at<172800&&typeof title==='string'&&title.trim()&&title.length<=250&&
        !/[@<>\p{C}]|\d{10}|https?:\/\//iu.test(title)&&typeof url==='string'&&
        /^https:\/\/www\.upwork\.com\/freelance-jobs\/apply\/[A-Za-z0-9_-]{1,240}_~[0-9]{10,30}\/?$/.test(url))
        .map(({at,title,url})=>({at,title,url}))});
    }
    return res.status(200).json(await (action==='day-context'?context(user):portfolio(user,read)));
  }
  catch{return res.status(503).json({error:'Day overview unavailable. Try again shortly.'});}
}
module.exports={handle};
