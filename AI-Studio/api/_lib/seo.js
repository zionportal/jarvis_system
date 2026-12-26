// Project data comes from the signed, encrypted Jupiter relay. Keep the response
// bounded and expose only the keywords in the owner's selected campaign.
'use strict';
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
function projectReport(data,keywords){
  ensure(data && !data.error && Buffer.byteLength(JSON.stringify(data))<=45000);
  const {baseline,info}=data;
  if(info===null && baseline===null)return {baseline:null,info:null};
  const terms=new Set(keywords.map(k=>key(k.term)));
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
  if(baseline===null)return result;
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
  return result;
}
module.exports={projectReport};
