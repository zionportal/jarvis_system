// Shared by the desktop and its owner-only workspace endpoint. No private data here.
(function (build) {
  const api=build();
  if (typeof module==='object' && module.exports) module.exports=api;
  else window.studioRadarData=api;
})(function () {
  'use strict';
  const sources=[
    ['trends','Google Trends','trends.google.com/trending?geo=US','US trending searches. Approximate traffic is for a trend, not monthly volume.','trends.google.com',12,'US trends'],
    ['pinterest','Pinterest','trends.pinterest.com/','Pinterest Newsroom and trend reports. Check individual topics in Pinterest Trends.','pinterest.com',72,'Pinterest Trends'],
    ['google','Google Search','www.google.com/','Official Search and Shopping updates. Check individual queries on Google.','google.com blog.google',72,'Google Search'],
    ['bing','Bing Search','www.bing.com/','Official Bing Search updates. Search activity is unmeasured.','bing.com',168,'Bing Search'],
    ['youtube','YouTube','www.youtube.com/','YouTube culture, trends and creator reports. Search counts are unavailable.','youtube.com blog.youtube youtu.be',48,'YouTube'],
    ['instagram','Instagram','www.instagram.com/explore/','Instagram updates from Meta. Use Explore to review individual posts.','instagram.com about.fb.com',72,'Explore'],
    ['x','X / Twitter','x.com/explore','Review trends on X and record what you see. No X account is connected.','x.com twitter.com',72,'Explore X'],
    ['amazon','Amazon','www.amazon.com/Best-Sellers/zgbs','Retail reports from Amazon. Check Best Sellers for current product rankings.','amazon.com aboutamazon.com',48,'Best Sellers']
  ].map(([id,name,path,coverage,hosts,hours,linkLabel])=>({id,name,url:'https://'+path,coverage,hosts:hosts.split(' '),hours,linkLabel,mode:id==='x'?'manual':'automatic'}));
  const hours=[6,12,24,48,72,168,336,720];
  const byId=id=>sources.find(s=>s.id===id);
  // Only build a search URL on an explicit owner action. No outbound watchlist queries on refresh.
  function topic(id,term) {
    if (!byId(id)||!plain(term,40))return '';
    const q=encodeURIComponent(term);
    return {
      trends:'https://trends.google.com/trends/explore?geo=US&q='+q,
      google:'https://www.google.com/search?q='+q,
      bing:'https://www.bing.com/search?q='+q,
      youtube:'https://www.youtube.com/results?search_query='+q,
      pinterest:'https://www.pinterest.com/search/pins/?q='+q,
      instagram:'https://www.instagram.com/explore/search/keyword/?q='+q,
      x:'https://x.com/search?q='+q,
      amazon:'https://www.amazon.com/s?k='+q
    }[id];
  }
  const frequency=h=>h===24?'Daily':h===168?'Weekly':h%24===0?'Every '+(h/24)+' days':'Every '+h+' hours';
  const plain=(v,n,empty=false)=>typeof v==='string' && v===v.trim() && (empty||!!v) && v.length<=n && !/[\p{C}<>]/u.test(v);
  function link(id,url,limit=1024) {
    if (!plain(url,limit) || !/^https:\/\/[a-z0-9.-]+\//.test(url) ||
        /[^\x21-\x7e]|\\|(?:key|token|password|secret|auth|signature|session|code)=/i.test(url))return false;
    try {
      const u=new URL(url);
      return !!byId(id)?.hosts.some(h=>[h,'www.'+h,'trends.'+h,'blogs.'+h,'newsroom.'+h].includes(u.hostname));
    }catch{return false;}
  }
  const watch=w=>Array.isArray(w)&&w.length<=8&&w.every(v=>plain(v,40))&&new Set(w.map(s=>s.toLowerCase())).size===w.length;
  function valid(body,now=Date.now()){
    if(!body||typeof body!=='object'||Array.isArray(body))return false;
    const {op,id,revision}=body,n=Object.keys(body).length;
    if(op==='read')return n===1;
    if(!byId(id))return false;
    if(op==='refresh')return n===2&&id!=='x';
    if(!Number.isInteger(revision)||revision<1||revision>=2147483648)return false;
    if(op==='review')return n===3&&id==='x';
    if(op==='capture')return n===6&&plain(body.title,150)&&plain(body.detail,130,true)&&link(id,body.url,512);
    return op==='configure' && n===7 && hours.includes(body.hours) && typeof body.enabled==='boolean' &&
      watch(body.watchlist) && (body.next===null || (Number.isInteger(body.next)&&body.next>now/1000&&body.next<=now/1000+366*86400));
  }
  const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)&&Number.isFinite(Date.parse(v));
  function snapshot(data){
    if(!['','recent','paused','saved'].includes(data?.notice)||!Array.isArray(data.sources)||data.sources.length!==sources.length)throw Error();
    return {notice:data.notice,sources:data.sources.map((s,i)=>{
      const {id,hours:h,enabled,revision,watchlist,lastCheck,nextCheck,pending,failed,matches,signals}=s;
      if(id!==sources[i].id||!hours.includes(h)||![enabled,pending,failed].every(v=>typeof v==='boolean')||
         !Number.isSafeInteger(revision)||revision<1||!watch(watchlist)||!(lastCheck===null||date(lastCheck))||
         !(enabled?date(nextCheck):nextCheck===null)||!Number.isInteger(matches)||matches<0||matches>20||
         !Array.isArray(signals)||signals.length>20)throw Error();
      return {id,hours:h,enabled,revision,watchlist,lastCheck,nextCheck,pending,failed,matches,signals:signals.map(r=>{
        const {title,detail,publishedAt,url,manual=false,match,fresh=false}=r;
        if(!plain(title,200)||!plain(detail,160,true)||!date(publishedAt)||!link(id,url)||
           typeof manual!=='boolean'||typeof match!=='boolean'||typeof fresh!=='boolean')throw Error();
        return {title,detail,publishedAt,url,manual,match,fresh};
      })};
    })};
  }
  const ordinals='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
  const number=w=>/^\d{1,2}$/.test(w)?Number(w):ordinals.indexOf(w);
  function target(text,active=false){
    const words=text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
      .replace(/^(?:(?:hey|okay|ok) )?ava /,'').replace(/^(?:please |can you |could you )/,'')
      .replace(/^(?:(?:let s |lets )?(?:open|explore|go to|show(?: me)?|bring up|look at|take me to|check|scan|select|switch to)(?: my| our| the)? )/,'');
    if(/^(?:(?:market|marketing|trend|trends) )?(?:radar|scanner)$/.test(words))return {id:''};
    const trend=/^(?:what(?: s| is)? (?:trending|hot)|trending|current trends)(?: (?:on|in) (.+))?(?: today)?$/.exec(words);
    if(trend)return trend[1]?target(trend[1].replace(/ today$/,'')+' radar'):{id:'trends'};
    const match=/^(google trends?|pinterest|google(?: search)?|bing(?: search)?|you ?tube|instagram|twitter|x|amazon)(?: (trends?|trending|searches|best ?sellers?|radar|signals?|scanner|watch ?list|updates))?$/.exec(words);
    if(!match||(!active&&!match[2]&&!match[1].startsWith('google trend')))return null;
    const name=match[1].replace('you tube','youtube');
    return {id:name.startsWith('google trend')?'trends':name==='twitter'?'x':name.split(' ')[0]};
  }
  // Dates are always shown, edited and checked in Central time, including on remote screens.
  const central=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hourCycle:'h23',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  function local(dateTime){
    const t=Object.fromEntries(central.formatToParts(new Date(dateTime)).map(p=>[p.type,p.value]));
    return t.year+'-'+t.month+'-'+t.day+'T'+t.hour+':'+t.minute;
  }
  function epoch(value) {
    if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))return NaN;
    const valid=[5,6].map(h=>Date.parse(value+':00-0'+h+':00')).filter(ms=>Number.isFinite(ms)&&local(ms)===value);
    return valid.length===1?valid[0]/1000:NaN;
  }
  function when(input,now=Date.now()){
    const m=/^(today|tomorrow|\d{4}-\d\d-\d\d)(?: at |[ T])(\d{1,2})(?::(\d\d))?\s*(am|pm)?$/i.exec(input);
    if(!m)return '';
    const today=local(now).slice(0,10),day=/^today$/i.test(m[1])?today:/^tomorrow$/i.test(m[1])?
      new Date(Date.parse(today+'T00:00Z')+86400000).toISOString().slice(0,10):m[1];
    let h=Number(m[2]);
    if(m[4]){
      if(h<1||h>12)return '';
      h=h%12+(/pm/i.test(m[4])?12:0);
    }
    const v=day+'T'+String(h).padStart(2,'0')+':'+(m[3]||'00');
    return Number.isFinite(epoch(v))?v:'';
  }
  return {sources,byId,topic,hours,frequency,valid,snapshot,watch,link,target,number,local,epoch,when};
});
