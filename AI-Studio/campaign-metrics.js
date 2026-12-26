// Shared, deterministic campaign performance records. No network or provider calls.
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.studioMetrics=api;
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const channels=['youtube','video','pinterest','bluesky','reddit','twitch','etsy','website'];
  const hosts={youtube:['youtube.com','youtu.be'],video:['vimeo.com','rumble.com','youtube.com','youtu.be'],
    pinterest:['pinterest.com'],bluesky:['bsky.app'],reddit:['reddit.com','redd.it'],
    twitch:['twitch.tv'],etsy:['etsy.com']};
  const fields=['views','clicks','responses'];
  const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('\0')===keys.slice().sort().join('\0');
  const printable=(s,n)=>typeof s==='string'&&s.length<=n&&!/\p{C}/u.test(s);
  function date(s){
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.startsWith('0000'))return false;
    const d=new Date(s+'T00:00:00Z');return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===s;
  }
  function url(value,channel){
    if(typeof value!=='string'||value.length>2048||/[\s\\\x00-\x1f\x7f]/.test(value)||!channels.includes(channel))return null;
    try{
      const u=new URL(value),host=u.hostname;
      if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||host.length>253||
         !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)||
         /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|example|onion|arpa)$/.test(host))return null;
      const bare=host.replace(/^www\./,'');
      if(channel!=='website'&&!hosts[channel].some(h=>bare===h||bare.endsWith('.'+h)))return null;
      if(u.search){
        if(!['youtube','video'].includes(channel)||!['youtube.com','m.youtube.com'].includes(bare)||u.pathname!=='/watch'||
           [...u.searchParams.keys()].length!==1||!/^[-_A-Za-z0-9]{11}$/.test(u.searchParams.get('v')||''))return null;
        u.search='?v='+u.searchParams.get('v');
      }else if(['youtube','video'].includes(channel)&&bare==='youtube.com'&&u.pathname==='/watch')return null;
      if(bare==='youtu.be'&&!/^\/[-_A-Za-z0-9]{11}$/.test(u.pathname))return null;
      return u.href;
    }catch{return null;}
  }
  function videoId(value){
    if(typeof value!=='string'||url(value,'youtube')!==value)return null;
    const u=new URL(value),host=u.hostname.replace(/^www\./,'');
    if(host==='youtu.be')return u.pathname.slice(1);
    if(!['youtube.com','m.youtube.com'].includes(host))return null;
    if(u.pathname==='/watch'&&u.search)return u.searchParams.get('v');
    const match=/^\/shorts\/([-_A-Za-z0-9]{11})$/.exec(u.pathname);
    return match&&!u.search?match[1]:null;
  }
  const clock=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'});
  function today(){
    const parts=clock.formatToParts(new Date());
    const get=k=>parts.find(p=>p.type===k).value;
    return get('year')+'-'+get('month')+'-'+get('day');
  }
  const metric=n=>n===null||Number.isSafeInteger(n)&&n>=0;
  const point=(p,limit)=>exact(p,['day',...fields])&&date(p.day)&&p.day<=limit&&fields.every(k=>metric(p[k]))&&fields.some(k=>p[k]!==null);
  const youtubeItem=v=>['youtube','video'].includes(v.channel)&&videoId(v.url);
  const identity=item=>JSON.stringify([item.term,...(youtubeItem(item)?['youtube',videoId(item.url)]:[item.channel,item.url])]);
  function valid(tracking,keywords){
    if(!Array.isArray(tracking)||tracking.length>24||!Array.isArray(keywords))return false;
    const terms=new Set(keywords.map(k=>k&&k.term)),seen=new Set(),limit=today();
    return tracking.every(item=>{
      if(!exact(item,['term','channel','title','url','points'])||!terms.has(item.term)||
        !channels.includes(item.channel)||!printable(item.title,120)||!item.title.trim()||url(item.url,item.channel)!==item.url||
        !Array.isArray(item.points)||(!item.points.length&&!youtubeItem(item))||item.points.length>60)return false;
      const id=identity(item);
      if(seen.has(id))return false;
      seen.add(id);
      let prior='';
      return item.points.every(p=>{if(!point(p,limit)||p.day<=prior)return false;prior=p.day;return true;});
    });
  }
  function record(data,input,linkOnly=false){
    const fail=()=>{throw Error('Check the keyword, link, date and at least one nonnegative whole-number metric.');};
    if(!data||!Array.isArray(data.keywords)||!exact(input,['term','channel','title','url','day',...fields]))return fail();
    const existing=data.tracking===undefined?[]:data.tracking;
    if(!valid(existing,data.keywords)||typeof input.url!=='string')return fail();
    const canonical=url(input.url.trim(),input.channel);
    function parse(n){
      if(n===null||typeof n==='string'&&!n.trim())return null;
      if(typeof n==='string'&&!/^\d+$/.test(n.trim()))return undefined;
      const result=typeof n==='string'?Number(n.trim()):n;
      return Number.isSafeInteger(result)&&result>=0?result:undefined;
    }
    const p={day:input.day};for(const k of fields)p[k]=parse(input[k]);
    const target={term:input.term,channel:input.channel,url:canonical};
    if(!canonical||!data.keywords.some(k=>k.term===input.term)||!channels.includes(input.channel)||
      !printable(input.title,120)||!input.title.trim())return fail();
    // A user-supplied public video link may stand alone. API responses never
    // populate dated owner records or flow into derived performance metrics.
    if(linkOnly?!youtubeItem(target)||fields.some(k=>p[k]!==null):!point(p,today()))return fail();
    const result=existing.map(item=>({...item,points:item.points.map(v=>({...v}))}));
    const item=result.find(v=>identity(v)===identity(target));
    if(item){
      if(linkOnly||item.points.length>=60||item.points.some(v=>v.day===p.day))return fail();
      item.title=input.title;item.points.push(p);item.points.sort((a,b)=>a.day.localeCompare(b.day));
    }else{
      if(result.length>=24)return fail();
      result.push({...target,title:input.title,points:linkOnly?[]:[p]});
    }
    if(!valid(result,data.keywords))return fail();
    return result;
  }
  function summarize(item){
    const limit=today();
    if(!item||!Array.isArray(item.points)||(!item.points.length&&!youtubeItem(item))||!item.points.every((p,i)=>point(p,limit)&&(!i||item.points[i-1].day<p.day)))
      throw Error('No valid measurements to summarize.');
    const latest=item.points.at(-1),previous=item.points.at(-2)||null,delta={};
    for(const k of fields)delta[k]=previous&&previous[k]!==null&&latest[k]!==null?latest[k]-previous[k]:null;
    return {latest:latest?{...latest}:null,previous:previous&&{...previous},delta};
  }
  return {valid,record,summarize,videoId};
});
