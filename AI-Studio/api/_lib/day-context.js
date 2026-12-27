// Public feeds for the signed-in owner's overview. Only the server's city
// and coarse city center belong here. Never pass a request body or workspace.
'use strict';

const HOUR=3600000, NEWS_AGE=48*HOUR, FORECAST_AGE=18*HOUR;
const weatherApi='https://api.weather.gov';
const worldFeed='https://feeds.bbci.co.uk/news/world/rss.xml';
const agent='Studio-Day-Overview/1.0 (+https://jupiter-voice-studio.vercel.app/)';
const cache=new Map();

// Cache per source, including concurrent reads. A failed source backs off
// briefly without blocking the others. No scheduled work or durable storage.
function cached(key,load){
  const entry=cache.get(key);
  if(entry && entry.until>Date.now())return entry.promise;
  const next={until:Infinity};
  next.promise=load(AbortSignal.timeout(4500)).catch(()=>null).then(value=>{
    next.until=Math.min(value?.until??Infinity,Date.now()+(value && value.length!==0?600000:60000));
    return value;
  });
  cache.set(key,next);
  if(cache.size>12)cache.delete(cache.keys().next().value);
  return next.promise;
}

async function download(url,signal,format){
  const json=format==='json', limit=json?128*1024:512*1024;
  const accept=json?'application/geo+json':'application/rss+xml, application/xml, text/xml';
  const res=await fetch(url,{signal,redirect:'error',credentials:'omit',
    headers:{'User-Agent':agent,Accept:accept}});
  if(res.status!==200 || Number(res.headers.get('content-length'))>limit){
    await res.body?.cancel();
    throw Error('Feed unavailable');
  }
  let length=0;
  const chunks=[];
  for await(const chunk of res.body){
    length+=chunk.byteLength;
    if(length>limit)throw Error('Oversized feed');
    chunks.push(chunk);
  }
  const text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
  return json?JSON.parse(text).properties:text;
}

function pointText(point){
  if(typeof point!=='string'||!/^[-+]?\d{1,2}(?:\.\d{1,8})?,\s*[-+]?\d{1,3}(?:\.\d{1,8})?$/.test(point.trim()))return '';
  const [lat,lon]=point.split(',').map(Number);
  if(Math.abs(lat)>90||Math.abs(lon)>180)return '';
  return [lat,lon].map(n=>Number(n.toFixed(2))).join(',');
}
function plain(input,max){
  if(typeof input!=='string')return '';
  const value=input.trim().replace(/\s+/g,' ');
  return value.length<=max&&!/[<>\p{C}]/u.test(value)?value:'';
}
function fresh(at,age,now){
  const time=Date.parse(at);
  return time>=now-age&&time<=now+5*60000;
}

async function forecast(city,point,signal){
  const grid=await download(weatherApi+'/points/'+point,signal,'json');
  const state=grid?.relativeLocation?.properties?.state;
  if(state && state!==city.slice(-2))return null;
  // Never follow arbitrary URLs returned in the point metadata.
  const url=grid?.forecast;
  if(typeof url!=='string'||!/^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d{1,3},\d{1,3}\/forecast$/.test(url))return null;
  const data=await download(url,signal,'json'), now=Date.now();
  const at=data?.updateTime||data?.generatedAt;
  if(!fresh(at,FORECAST_AGE,now)||!Array.isArray(data.periods))return null;
  // A freshly issued forecast may begin at the next whole hour.
  const period=data.periods.find(p=>Date.parse(p?.startTime)<=now+HOUR&&Date.parse(p?.endTime)>now);
  const name=plain(period?.name,60), detail=plain(period?.detailedForecast,900);
  if(!name||!detail)return null;
  const [lat,lon]=point.split(',');
  return {until:Date.parse(period.endTime),weather:{title:city+' · '+name,detail,
    url:'https://forecast.weather.gov/MapClick.php?lat='+lat+'&lon='+lon,at:new Date(at).toISOString()}};
}

// Read only three text fields from these two RSS feeds. No HTML, linked
// resources, general XML expansion or provider-supplied attributes.
function field(item,name){
  const start=item.indexOf('<'+name+'>'), end=item.indexOf('</'+name+'>');
  if(start<0||end<=start)return '';
  const raw=item.slice(start+name.length+2,end).trim();
  if(raw.startsWith('<![CDATA[')&&raw.endsWith(']]>'))return raw.slice(9,-3);
  const named={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
  return raw.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d{1,7}|#x[\da-fA-F]{1,6});/g,(_,code)=>{
    if(code[0]!=='#')return named[code];
    const n=Number(code.slice(1).replace(/^x/,'0x'));
    return String.fromCodePoint(n<=0x10ffff?n:0);
  });
}
function storyLink(link,local){
  if(local)return /^https:\/\/news\.google\.com\/rss\/articles\/[\w-]{8,1900}(?:\?oc=\d{1,2})?$/.test(link)?link:'';
  const page=link.split('?')[0];
  return /^https:\/\/www\.bbc\.(?:co\.uk|com)\/news\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(page)?page:'';
}
async function headlines(city,signal){
  const url=city?'https://news.google.com/rss/search?q='+encodeURIComponent('"'+city+'" when:2d')+
    '&hl=en-US&gl=US&ceid=US:en':worldFeed;
  const xml=await download(url,signal,'rss'), rows=[], now=Date.now();
  const cityName=city.split(',')[0].toLowerCase();
  if(!xml.includes('</rss>')||/<!DOCTYPE|<!ENTITY/i.test(xml))return [];
  for(const part of xml.split('<item>',121).slice(1)){
    const end=part.indexOf('</item>');
    if(end<0||end>16384)continue;
    const item=part.slice(0,end), title=plain(field(item,'title'),240);
    if(city&&/\b(?:obituar(?:y|ies)|funeral notices?|classifieds?)\b/i.test(title))continue;
    const link=storyLink(plain(field(item,'link'),2048),!!city);
    const at=field(item,'pubDate');
    if(title&&link&&fresh(at,NEWS_AGE,now))rows.push({title,url:link,at:new Date(at).toISOString()});
  }
  // City searches can also match an out-of-town story's byline or publisher.
  const named=row=>cityName&&row.title.replace(/ - [^-]+$/,'').toLowerCase().includes(cityName)?1:0;
  return rows.sort((a,b)=>named(b)-named(a)||b.at.localeCompare(a.at));
}

async function read({city=process.env.STUDIO_DAY_CITY,point=process.env.STUDIO_DAY_POINT}={}){
  const match=plain(city,70).match(/^([\p{L}][\p{L} .'-]{0,59}), *([a-zA-Z]{2})$/u);
  const label=match?match[1].trim()+', '+match[2].toUpperCase():'';
  const center=pointText(point);
  const [report,local,world]=await Promise.all([
    label&&center?cached('weather '+label+' '+center,signal=>forecast(label,center,signal)):null,
    label?cached('local '+label,signal=>headlines(label,signal)):null,
    cached('world',signal=>headlines('',signal))
  ]);
  const now=Date.now(), seen=new Set();
  function unique(rows){
    const result=[];
    for(const row of rows||[]){
      const key=row.title.replace(/ - [^-]+$/,'').toLowerCase().replace(/[^\p{L}\d]/gu,'');
      if(!key||seen.has(key)||seen.has(row.url)||!fresh(row.at,NEWS_AGE,now))continue;
      seen.add(key);
      seen.add(row.url);
      result.push({...row});
      if(result.length===3)break;
    }
    return result;
  }
  const weather=report?.until>now&&fresh(report.weather.at,FORECAST_AGE,now)?{...report.weather}:null;
  return {weather,local:unique(local),world:unique(world)};
}

module.exports={read};
