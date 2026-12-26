'use strict';
const assert=require('node:assert/strict');
const {collect,topic,sameMarket,note,summary}=require('../campaign-discovery');
const market='River City, GA';
const site='https://example.test/';
const place='River City, Georgia, United States';
const page=(path,h1,title=h1)=>({url:site+path+'/',title,h1,marketMentioned:true});
const data={market,keywords:['coastal trail map River City GA','hiking routes','shore trail parking']
  .map(term=>({term,ranks:[],angles:[]}))};
const term=data.keywords[0].term;
const info={site,checkedAt:'2026-11-12',status:'access-required',
  pages:[page('trail','Coastal trail map in River City, Georgia','Coastal trail guide River City, GA | Demo'),
    page('walking','River City GA Hiking Routes'),page('cycle','Bicycle paths in River City, GA'),
    page('bad','<script>'),page('none','Home'),{...page('other','Private title'),url:'https://elsewhere.test/'}],
  matches:[{url:site+'trail/',term}]};
const rows=[{title:'Shore trail parking',topic:'parking'},{title:'Coastal trail guide in River City GA',topic:'guide'},
  {title:'Coastal trail map in River City GA-rendered sample',topic:'duplicate'},
  {title:'Coastal trail map in River City GA-Coastal trail map in River City GA',topic:'duplicate'},
  {title:'Coastal trail map advice',topic:'advice',date:Number.MAX_SAFE_INTEGER},
  {title:'Staff photos',topic:'staff'},{title:'Coastal trail map name@example.com',topic:'unsafe'}];
const report={info,organic:{source:'serpapi',day:'2026-11-12',rows:[
  {term,position:2,title:'Coastal trail lighting River City GA | Example'}]},
  relatedSearches:[{term,queries:['River City Georgia coastal trail map','Parking near the coast','<script>']},
    {term:'A different seed',queries:['Unrelated search']}]};
const original=JSON.stringify([data,report,rows]);
const items=collect(data,report,rows);
assert.deepEqual(items.map(v=>v.kind),['page','wording','related','result','file']);
assert.equal(items[1].sources.length,2);
assert.equal(items[0].term,'Bicycle paths in River City, GA');
assert.equal(items[2].term,'Parking near the coast');
assert.equal(items[3].sources[0].seed,term);
assert.ok(!items.some(i=>'position' in i||'volume' in i));
assert.match(note(items[0]),/example\.test\/cycle/);
assert.match(summary({ideas:items,index:0,market}),/Search volume is unknown/);
assert.equal(JSON.stringify([data,report,rows]),original);
assert.deepEqual(collect(data,{...report,marketMismatch:true}),[]);
assert.deepEqual(collect(data,{}),[]);
assert.equal(collect(data,{info}).length,2);
assert.equal(collect(data,{...report,organic:{...report.organic,source:'serpclean'}}).length,3);
assert.equal(collect({...data,keywords:[...data.keywords,{term:'Bicycle paths River City Georgia'}]},report,rows)
  .some(r=>r.key==='bicycle paths'),false);
assert.equal(topic('River City, Georgia COASTAL TRAIL map',market),topic(term,market));
assert.ok(sameMarket(market,place));
assert.ok(!sameMarket('River City, Florida',place));
assert.ok(!sameMarket('River City',place));
assert.ok(!sameMarket('',place));
assert.ok(sameMarket('New Town NC','New Town, North Carolina'));
// A separate project can use just its own tracker, without a website or ranking feed.
const store={market:'',keywords:['fern wall art','fern wall prints','rose wall art','rose wall prints','palm wall art'].map(term=>({term}))};
const inferred=collect(store);
assert.deepEqual(inferred.map(i=>i.term),['palm wall prints']);
assert.equal(inferred[0].kind,'pattern');
assert.match(note(inferred[0]),/fern wall prints/);
assert.equal(collect({...store,keywords:store.keywords.slice(1)}).length,0);
assert.deepEqual(collect({...store,keywords:[...store.keywords,{term:'palm wall prints'}]}),[]);
console.log('PASS discovery source filtering, priority, topic equivalence, advisory patterns and project isolation');
