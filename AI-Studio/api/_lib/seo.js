// Project data comes from the signed, encrypted Jupiter relay. Keep the response
// bounded and expose only the keywords in the owner's selected campaign.
'use strict';
const {isIP}=require('node:net');
const ensure = ok => { if(!ok)throw Error('Invalid search report'); };
const key = value => value.trim().toLowerCase();
const count = n => Number.isSafeInteger(n) && n>=0;
const text = (s,n) => typeof s==='string' && s.length<=n && !/[\x00-\x1f]/.test(s);
function day(value){
  ensure(text(value,10)&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!value.startsWith('0000'));
  ensure(new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value);
  return value;
}
function pageUrl(value,origin){
  ensure(text(value,512));
  const url=new URL(value);
  ensure(url.origin===origin&&url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash);
  return url.href;
}
const exact=(v,names)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).sort().join('\0')===names.slice().sort().join('\0');
const printable=(v,n)=>typeof v==='string'&&v.length<=n&&!/\p{C}/u.test(v);
function hostname(value){
  ensure(typeof value==='string'&&value.length<=253&&value===value.toLowerCase()&&
    /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)&&
    !isIP(value)&&!/(?:^|\.)(?:localhost|local|internal|lan|home)$/.test(value));
  ensure(new URL('https://'+value+'/').hostname===value);
  return value;
}
function organicReport(value,site,terms){
  ensure(exact(value,['source','market','device','day','site','rows',...(Object.hasOwn(value||{},'update')?['update']:[])])&&
    ['serpclean','serpapi'].includes(value.source)&&value.device==='desktop'&&value.site===site&&
    printable(value.market,100)&&!!value.market.trim()&&Array.isArray(value.rows)&&value.rows.length<=50);
  day(value.day);
  const own=hostname(new URL(site).hostname).replace(/^www\./,''), seen=new Set(), rows=[];
  for(const row of value.rows){
    const depth=Object.hasOwn(row||{},'depth')?row.depth:value.source==='serpclean'?20:null;
    ensure(exact(row,['term','position','title','second','top','history',...(Object.hasOwn(row||{},'depth')?['depth']:[]),...(Object.hasOwn(row||{},'crossCheck')?['crossCheck']:[])])&&
      Number.isInteger(depth)&&depth>=5&&depth<=20&&printable(row.term,160)&&
      !!key(row.term)&&!seen.has(key(row.term))&&
      (Number.isInteger(row.position)&&row.position>=1&&row.position<=depth||
        value.source==='serpapi'&&row.position===null&&row.second===null&&row.title==='')&&
      printable(row.title,200)&&(row.second===null||Number.isInteger(row.second)&&row.position!==null&&row.second>row.position&&row.second<=depth)&&
      Array.isArray(row.top)&&row.top.length===5&&Array.isArray(row.history)&&row.history.length<=7);
    seen.add(key(row.term));
    const top=row.top.map(hostname), same=h=>h.replace(/^www\./,'')===own;
    const first=top.findIndex(same);
    ensure(row.position!==null&&row.position<=5?first===row.position-1:first===-1);
    if(row.second!==null&&row.second<=5){
      ensure(top.findIndex((h,i)=>i>first&&same(h))===row.second-1);
    }else if(row.position!==null&&row.position<=5){
      ensure(top.findIndex((h,i)=>i>first&&same(h))===-1);
    }
    let previous='';
    const history=row.history.map(entry=>{
      const hasDepth=Object.hasOwn(entry||{},'depth'), hasSource=Object.hasOwn(entry||{},'source');
      const priorDepth=hasDepth?entry.depth:20, priorSource=hasSource?entry.source:value.source;
      ensure(exact(entry,['day','position',...(hasDepth?['depth']:[]),...(hasSource?['source']:[])])&&
        day(entry.day)&&entry.day<value.day&&entry.day>previous&&['serpclean','serpapi'].includes(priorSource)&&
        Number.isInteger(priorDepth)&&priorDepth>=5&&priorDepth<=20&&
        (entry.position===null||Number.isInteger(entry.position)&&entry.position>=1&&entry.position<=priorDepth));
      previous=entry.day;
      return {day:entry.day,position:entry.position,source:priorSource,...(hasDepth?{depth:priorDepth}:{})};
    });
    let crossCheck;
    if(Object.hasOwn(row,'crossCheck')){
      const check=row.crossCheck;
      ensure(value.source==='serpclean'&&exact(check,['source','day','depth','position','top'])&&
        check.source==='serpapi'&&day(check.day)===value.day&&Number.isInteger(check.depth)&&
        check.depth>=5&&check.depth<=20&&
        (check.position===null||Number.isInteger(check.position)&&check.position>=1&&check.position<=check.depth)&&
        Array.isArray(check.top)&&check.top.length===5);
      const checkTop=check.top.map(hostname), checkFirst=checkTop.findIndex(same);
      ensure(check.position!==null&&check.position<=5?checkFirst===check.position-1:checkFirst===-1);
      crossCheck={source:check.source,day:check.day,depth:check.depth,position:check.position,top:checkTop};
    }
    if(terms.has(key(row.term)))rows.push({term:row.term,position:row.position,title:row.title,
      second:row.second,top,history,depth,...(crossCheck?{crossCheck}:{})});
  }
  const result={source:value.source,market:value.market,device:value.device,day:value.day,site:value.site,rows};
  if(Object.hasOwn(value,'update')){
    ensure(exact(value.update,['state','due'])&&['current','checking','paused','unavailable','limited'].includes(value.update.state));
    day(value.update.due);result.update={state:value.update.state,due:value.update.due};
  }
  return result;
}
function publicReviewUrl(value){
  ensure(typeof value==='string'&&value.length<=512&&/^[\x21-\x7e]+$/.test(value)&&!/[%\\]/.test(value));
  const url=new URL(value),host=url.hostname,reserved=['localhost','local','internal','invalid','test','example','home','lan','onion','arpa'];
  ensure(/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(host)&&
    new URL('https://'+host+'/').hostname===host);
  ensure(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&
    !reserved.some(s=>host===s||host.endsWith('.'+s)));
  const path=url.pathname,parts=path.split('/');
  ensure(path.startsWith('/')&&!path.startsWith('//')&&!parts.some(p=>p==='.'||p==='..')&&
    !parts.slice(1,-1).some(p=>!p)&&value==='https://'+host+path);
  return value;
}
const reviewText=(value,max)=>typeof value==='string'&&[...value].length<=max&&
  !/[\p{C}\p{Zl}\p{Zp}]/u.test(value)&&!/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/u.test(value);
function reviewReport(value,pageMap,terms,links){
  const destinations=new Map(links.map(item=>[key(item.term),item.url]));
  ensure(Array.isArray(value)&&value.length>=1&&value.length<=6);
  const seen=new Set(),clean=[],fields=['day','terms','ownUrl','otherUrl','shared','difference','next'];
  for(const item of value){
    const named=Object.hasOwn(item||{},'otherName');
    ensure(exact(item,named?[...fields,'otherName']:fields));
    if(named)ensure(reviewText(item.otherName,80)&&!!item.otherName.trim());
    const reviewedDay=day(item.day),ownUrl=item.ownUrl;
    ensure(typeof ownUrl==='string'&&pageMap.has(ownUrl));
    ensure(Array.isArray(item.terms)&&item.terms.length>=1&&item.terms.length<=20&&
      ['shared','difference','next'].every(name=>reviewText(item[name],220)&&!!item[name].trim()));
    const otherUrl=publicReviewUrl(item.otherUrl),matched=[],termSeen=new Set();
    for(const term of item.terms){
      ensure(reviewText(term,160)&&term.trim()===term&&key(term)&&!termSeen.has(key(term)));
      termSeen.add(key(term));
      if(destinations.get(key(term))===ownUrl&&terms.has(key(term)))matched.push(terms.get(key(term)));
    }
    const identity=JSON.stringify([reviewedDay,ownUrl,otherUrl,matched]);
    ensure(!seen.has(identity));seen.add(identity);
    if(matched.length)clean.push({day:reviewedDay,terms:matched,ownUrl:pageMap.get(ownUrl).url,
      otherUrl,...(named?{otherName:item.otherName.trim()}:{}),shared:item.shared,difference:item.difference,next:item.next});
  }
  return clean;
}
// A Drive folder may contain campaigns targeting different cities. Compare
// the full city and state, allowing the common US postal abbreviation.
const states=('AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|'+
  'DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|'+
  'KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|'+
  'MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|'+
  'NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|'+
  'SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|'+
  'WV West Virginia|WI Wisconsin|WY Wyoming').toLowerCase().split('|');
function sameMarket(campaign,source){
  const normal=v=>key(v).replace(/[,.\s]+/g,' ').replace(/ (?:us|usa|united states)$/,'').trim();
  const target=normal(campaign),market=normal(source);
  if(!target)return false;
  if(target===market)return true;
  const parts=source.toLowerCase().split(',').map(p=>p.trim());
  if(parts.length<2||parts.length>3||parts[2]&&!['us','usa','united states'].includes(parts[2]))return false;
  const state=states.find(s=>s.slice(3)===parts[1]||s.slice(0,2)===parts[1]);
  return !!state&&[state.slice(3),state.slice(0,2)].some(s=>target===normal(parts[0])+' '+s);
}
function projectReport(data,keywords,market){
  ensure(data&&typeof data==='object'&&!Array.isArray(data)&&!data.error);
  const bounded={...data};delete bounded.reviews;
  ensure(Buffer.byteLength(JSON.stringify(bounded))<=45000);
  const {baseline,info}=data;
  if(info===null && baseline===null){ensure(!Object.hasOwn(data,'organic')&&!Object.hasOwn(data,'reviews'));return {baseline:null,info:null};}
  const terms=new Set(keywords.map(k=>key(k.term)));
  const reviewedTerms=new Map(keywords.map(k=>[key(k.term),k.term]));
  const {site,status,checkedAt,pages,matches}=info;
  const origin=new URL(site).origin;
  ensure(site===origin+'/' && site===pageUrl(site,origin));
  ensure(['access-required','grant-required','available','unavailable'].includes(status));
  ensure((status==='available')===(baseline!==null));
  ensure(Array.isArray(pages)&&pages.length<=50&&Array.isArray(matches)&&matches.length<=50);
  const pageMap=new Map();
  for(const {url,title,h1,marketMentioned} of pages){
    ensure(text(title,250)&&text(h1,250)&&typeof marketMentioned==='boolean'&&!pageMap.has(url));
    pageMap.set(url,{url:pageUrl(url,origin),title,h1,marketMentioned});
  }
  const used=new Set(),seen=new Set(),links=[];
  for(const {term,url} of matches){
    ensure(text(term,160)&&key(term)&&!seen.has(key(term))&&(url===''||pageMap.has(url)));
    seen.add(key(term));
    if(!terms.has(key(term)))continue;
    links.push({term,url});
    if(url)used.add(url);
  }
  ensure(Date.parse(day(info.end))-Date.parse(day(info.start))===27*86400000);
  ensure(Date.parse(day(checkedAt))-Date.parse(info.end)>=3*86400000);
  const result={baseline:null,info:{site,checkedAt,status,start:info.start,end:info.end,matches:links,
    pages:[...used].map(url=>pageMap.get(url))}};
  if(Object.hasOwn(data,'organic')){
    const organic=organicReport(data.organic,site,terms);
    if(market!==undefined&&!sameMarket(market,organic.market))result.marketMismatch=true;
    else result.organic=organic;
  }
  if(!result.marketMismatch&&Object.hasOwn(data,'reviews')){
    try{result.reviews=reviewReport(data.reviews,pageMap,reviewedTerms,links);}catch{}
  }
  if(baseline===null){ensure(Buffer.byteLength(JSON.stringify(result))<=80000);return result;}
  const {property,start,end,source,rows}=baseline;
  const hostname=new URL(site).hostname;
  ensure(source==='search-console'&&(property===site||property==='sc-domain:'+hostname||
    property==='sc-domain:'+hostname.replace(/^www\./,'')));
  ensure(start===info.start&&end===info.end);
  ensure(Array.isArray(rows)&&rows.length<=50);
  const recorded=new Set(),clean=[];
  for(const {term,clicks,impressions,ctr,position} of rows){
    ensure(text(term,160)&&seen.has(key(term))&&!recorded.has(key(term)));
    ensure(count(clicks)&&count(impressions)&&clicks<=impressions);
    ensure(Number.isFinite(ctr)&&ctr>=0&&ctr<=1&&Math.abs(ctr-(impressions?clicks/impressions:0))<0.00001);
    ensure(Number.isFinite(position)&&(impressions?position>=1:position===0));
    recorded.add(key(term));
    if(terms.has(key(term)))clean.push({term,clicks,impressions,ctr,position});
  }
  result.baseline={property,start,end,source,rows:clean};
  ensure(Buffer.byteLength(JSON.stringify(result))<=80000);
  return result;
}
module.exports={projectReport};
