'use strict';
const assert=require('node:assert/strict');
const path=require.resolve('../api/_lib/day-context');
const real={fetch:global.fetch,now:Date.now,timeout:AbortSignal.timeout};
const hour=3600000, base=Date.parse('2026-12-27T15:15:00Z');
const config={city:'Denver,co',point:'39.739236,-104.990251'};
const points='https://api.weather.gov/points/39.74,-104.99';
const grid='https://api.weather.gov/gridpoints/BOU/63,62/forecast';
const local='https://news.google.com/rss/search?q=%22Denver%2C%20CO%22%20when%3A2d&hl=en-US&gl=US&ceid=US:en';
const world='https://feeds.bbci.co.uk/news/world/rss.xml';
const article='https://news.google.com/rss/articles/';
const bbc='https://www.bbc.co.uk/news/articles/abc123';
const time=offset=>new Date(base+offset).toISOString();
const gridInfo=forecast=>JSON.stringify({properties:{forecast,relativeLocation:{properties:{state:'CO'}}}});
const weather=(updateTime=time(-hour),end=hour)=>JSON.stringify({properties:{updateTime,periods:[
  {name:'Yesterday',startTime:time(-24*hour),endTime:time(-hour),detailedForecast:'Expired'},
  {name:'Today',startTime:time(-hour),endTime:time(end),detailedForecast:'Sunny, with a high near 50.'}
]}});
const rss=(...items)=>'<rss><channel>'+items.join('')+'</channel></rss>';
const story=(title,link,age=0)=>'<item><title>'+title+'</title><link>'+link+
  '</link><pubDate>'+new Date(base-age).toUTCString()+'</pubDate></item>';
const feeds={
  [points]:gridInfo(grid),[grid]:weather(),
  [local]:rss(
    story('Outside city - Denver Times',article+'external123'),
    story('Denver library &amp; parks - Example',article+'good1234?oc=5',hour),
    story('Denver library &amp; parks - Duplicate',article+'other123',2*hour),
    story('Denver duplicate URL',article+'good1234?oc=5',2*hour),
    story('Denver bulletin &#39;weekend&#x27;',article+'weekend5',2*hour),
    story('Denver obituary - Example',article+'obituary'),
    story('Denver too old',article+'expired1',49*hour),
    story('Denver future',article+'tooearly',-hour),
    story('Denver unsafe',article+'good1234?next=https://example.com/'),
    story('Denver script','javascript:alert(1)'),
    story('Denver lookalike','https://news.google.com.example.com/rss/articles/abc123456'),
    story('Denver &lt;img&gt;',article+'injected')),
  [world]:rss(
    story('<![CDATA[City council & public transport]]>',bbc+'?at_medium=RSS&amp;at_campaign=rss',hour),
    story('Wrong origin','https://example.net/news/travel'),
    story('Bad path','https://www.bbc.co.uk/news/../admin'),
    story('Not a story','https://www.bbc.com/other/info'),
    story('Denver library &amp; parks',bbc+'5'),
    story('Too old',bbc+'1',50*hour),
    story('No date',bbc+'2').replace(/<pubDate>.*<\/pubDate>/,''))
};
let now=base, calls=[];
Date.now=()=>now;
function fixture(overrides={}){
  delete require.cache[path];
  calls=[];
  now=base;
  const data={...feeds,...overrides};
  global.fetch=async (url,opts)=>{
    calls.push({url,opts});
    const body=data[url];
    if(typeof body==='function')return body(opts);
    return body==null?new Response('',{status:503}):new Response(body);
  };
  return require(path).read;
}

async function run(){
  const read=fixture();
  const [one,two]=await Promise.all([read(config),read(config)]);
  assert.deepEqual(two,one);
  assert.deepEqual(calls.map(r=>r.url).sort(),[points,grid,local,world].sort());
  for(const {opts} of calls){
    assert.equal(opts.redirect,'error');
    assert.equal(opts.credentials,'omit');
    assert.ok(opts.signal instanceof AbortSignal);
    assert.match(opts.headers['User-Agent'],/Studio-Day-Overview/);
  }
  assert.deepEqual(one.weather,{title:'Denver, CO · Today',detail:'Sunny, with a high near 50.',
    url:'https://forecast.weather.gov/MapClick.php?lat=39.74&lon=-104.99',at:time(-hour)});
  assert.deepEqual(one.local.map(r=>r.title),['Denver library & parks - Example',
    "Denver bulletin 'weekend'",'Outside city - Denver Times']);
  assert.deepEqual(one.world,[{title:'City council & public transport',url:bbc,at:time(-hour)}]);
  one.weather.detail='changed';
  one.local[0].title='changed';
  assert.deepEqual(await read(config),two);
  assert.equal(calls.length,4);
  now+=11*60000;
  await read(config);
  assert.equal(calls.length,8);

  for(const destination of ['https://api.weather.gov.invalid/forecast','http://127.0.0.1/',
    grid+'?redirect=1',grid+'/../../private','https://api.weather.gov@other.example/']){
    const result=await fixture({[points]:gridInfo(destination)})(config);
    assert.equal(result.weather,null);
    assert.equal(result.world.length,1);
    assert.deepEqual(calls.map(c=>c.url).sort(),[local,world,points].sort());
  }
  const unconfigured=await fixture()({city:'',point:''});
  // The overlapping story is visible in World when Local is disabled.
  assert.deepEqual(unconfigured,{weather:null,local:[],world:[
    {title:'Denver library & parks',url:bbc+'5',at:time(0)},...two.world]});
  assert.deepEqual(calls.map(c=>c.url),[world]);
  const invalid=await fixture()({city:'City?data=abc,ZZ',point:'91,800'});
  assert.deepEqual(invalid,unconfigured);
  assert.deepEqual(calls.map(c=>c.url),[world]);
  const missing=await fixture()({...config,point:'1,2?other'});
  assert.equal(missing.weather,null);
  assert.equal(missing.local.length,3);
  assert.equal(calls.length,2);

  const stale=await fixture({[grid]:weather(time(-19*hour)),[local]:null,[world]:'<!DOCTYPE x>'+feeds[world]})(config);
  assert.deepEqual(stale,{weather:null,local:[],world:[]});
  const anew=fixture({[grid]:weather(time(-hour),1000),
    [local]:rss(story('Almost too old',article+'oldstory',48*hour-1000))});
  assert.ok((await anew(config)).weather);
  now+=2000;
  const expired=await anew(config);
  assert.equal(expired.weather,null);
  assert.deepEqual(expired.local,[]);
  assert.equal(calls.length,6);

  const broken=fixture({[points]:'not json',[local]:feeds[local]+' '.repeat(512*1024),
    [world]:()=>new Response(feeds[world],{headers:{'content-length':'9999999'}})});
  const blank={weather:null,local:[],world:[]};
  assert.deepEqual(await broken(config),blank);
  assert.deepEqual(await broken(config),blank);
  assert.equal(calls.length,3);
  now+=61000;
  await broken(config);
  assert.equal(calls.length,6);
  const delays=[];
  AbortSignal.timeout=ms=>{delays.push(ms);return AbortSignal.abort();};
  const partial=await fixture({[world]:({signal})=>signal.throwIfAborted()})(config);
  assert.deepEqual(partial.world,[]);
  assert.deepEqual(partial.local,two.local);
  assert.deepEqual(partial.weather,two.weather);
  assert.equal(delays.length,3);
  assert.ok(delays.every(ms=>ms>0&&ms<=5000));
  console.log('Day context checks passed');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
  global.fetch=real.fetch;
  Date.now=real.now;
  AbortSignal.timeout=real.timeout;
});
