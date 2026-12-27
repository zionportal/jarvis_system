'use strict';
const assert=require('node:assert/strict');
const {collect,topic,sameMarket,note,summary,movement,movementView}=require('../campaign-discovery');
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
const report={info,organic:{source:'serpapi',market:place,day:'2026-11-12',rows:[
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

// Rank and demand attach to the exact search, never to a neighboring variant.
const sample={source:'serpapi',site,day:'2026-01-02',device:'desktop',market:place,
  volume:{source:'google-ads',provider:'itseo',market:place,months:12,checkedAt:'2026-01-03'},
  rows:items.slice(0,4).map(({term},i)=>({term,position:[1,3,4,null][i],depth:9,
    url:i===3?'':site+'actual/',monthly:[800,null,0,null][i],
    top:['north.test','south.test','west.test','east.test','news.test']}))};
const measured=(s=sample,other=report)=>collect(data,{...other,opportunityReview:s},rows);
const tested=measured();
assert.equal(tested[0].term,items[2].term);
assert.equal(tested[1].sample.paired,true);
assert.match(summary({ideas:tested,index:0}),/zero monthly searches/);
assert.match(summary({ideas:tested,index:1}),/unknown/);
assert.match(note(tested[0]),/actual/);
assert.equal(tested.find(i=>i.sample?.pos===1).sample.label,'Protect');
assert.equal(tested.find(i=>i.sample?.pos===null).sample.rank,'Outside first 9');
assert.equal(tested.filter(i=>i.sample).length,4);
assert.deepEqual(measured({...sample,market:'Other City, GA'}),items);
assert.deepEqual(measured({...sample,site:'https://outside.test/'}),items);
assert.deepEqual(measured({...sample,rows:[{...sample.rows[0],term:'Bicycle paths River City GA'}]}),items);
assert.equal(measured({...sample,rows:[sample.rows[2],{...sample.rows[1],monthly:30}]})[0].term,items[1].term);
console.log('PASS priority order, shared leaders, landing page, uncertain demand, literal scope');
const paired=measured({...sample,rows:[{...sample.rows[0],monthly:0,
  local:{...sample.rows[3],term:'Bicycle paths',monthly:10}}]})[0];
assert.equal(paired.sample.term,'Bicycle paths');
assert.equal(paired.pair[0].pos,1);
assert.equal(paired.pair[1].pos,null);
assert.match(summary({ideas:[paired],market:place,index:0}),/With the city in the search, position 1, zero reported searches.*Without it, outside the first 9, about 10/);
assert.match(note(paired),/Bicycle paths · Outside first 9 · 10 est./);
assert.equal(measured({...sample,rows:[{...sample.rows[0],local:{...sample.rows[3],term:'Bicycle paths'}}]})[0].sample.monthly,800);

// A campaign target, a manual reading and a second search from the same city are not prior ranks.
const history=(position,source='serpapi',day='2026-01-01')=>[{position,source,day,depth:9}];
const tracked={site,market:place,source:'serpclean',device:'desktop',day:'2026-01-09',
  update:{state:'limited',due:'2026-01-10'},rows:[
    {term,position:5,depth:20,history:history(8,'serpclean'),
      crossCheck:{day:'2026-01-09',source:'serpapi',position:null,depth:7}},
    {term:'hiking routes',position:3,depth:20,history:[...history(9,'serpclean','2025-12-25'),...history(4)]},
    {term:'shore trail parking',position:6,depth:20,history:history(6,'serpclean')},
    {term:'Different project',position:1,depth:20,history:history(9,'serpclean')}
  ]};
const review={...sample,update:{state:'checking',due:'2026-01-10'},rows:[
  {...sample.rows[0],position:1,history:history(3)},
  {...sample.rows[1],position:4,monthly:0,history:history(2),
    local:{...sample.rows[1],term:'Coastal trail guide',monthly:30,position:5,history:history(7)}},
  {...sample.rows[2],position:4,monthly:null,history:history(null)},
  {...sample.rows[3],history:history(5)}
]};
const bundle={info,organic:tracked,opportunityReview:review};
const frozen=JSON.stringify([data,bundle]);
const state=movement(data,bundle);
assert.deepEqual(state.counts,{all:8,up:2,down:1,same:1,unknown:4,next:3});
assert.match(state.rows[0].cross,/Same day.*SerpApi.*Outside first 7/);
assert.equal(state.rows[0].change,'Sources disagree');
assert.equal(state.rows[1].change,'Provider changed');
assert.equal(state.rows[2].delta,0);
assert.equal(state.rows[6].prior,'Outside first 9');
assert.equal(state.rows[7].rank,'Outside first 9');
assert.equal(state.rows[6].delta,null);
assert.equal(state.rows[7].delta,null);
assert.equal(state.rows[4].demand,'0 reported');
assert.equal(state.rows[5].monthly,30);
assert.equal(state.rows[6].demand,'Demand unknown');
assert.equal(state.suggestions[0].term,review.rows[1].term);
assert.deepEqual(movement(data,bundle,'up').rows.map(r=>r.term),[review.rows[0].term,review.rows[1].local.term]);
assert.deepEqual(movement(data,bundle,'down').rows.map(r=>r.delta),[-2]);
assert.deepEqual(movement(data,bundle,'next').rows,state.suggestions);
assert.match(state.spoken,/2 up, 1 down and 1 unchanged/);
assert.ok(state.spoken.includes(review.rows[0].term+' moved from #3 to #1'));
assert.ok(state.spoken.includes(review.rows[1].term+' moved from #2 to #4'));
assert.equal(movement(data,{...bundle,marketMismatch:true}).rows.length,0);
assert.equal(movement(data,{...bundle,info:{site:'https://other.test/'}}).rows.length,0);
assert.equal(movement(data,{...bundle,opportunityReview:{...review,market:'Other City, GA'}}).rows.length,3);
assert.equal(movement(data,{...bundle,organic:{...tracked,device:'mobile'}}).rows.length,5);
assert.match(movement(data,{loading:true}).spoken,/Checking/);
const manual={market,keywords:[{term,ranks:[{day:'2026-01-01',position:9}],rankPlan:{position:8}}]};
const only=movement(manual,{info,organic:{...tracked,rows:[{term,position:4,depth:20,history:[]}]}});
assert.equal(only.rows[0].delta,null);
assert.equal(only.rows[0].prior,'—');
assert.equal(only.rows[0].rank,'#4');
const offline=movement(data,{...bundle,error:'private details'});
assert.ok(offline.feeds.every(f=>f.stale&&f.status==='Update unavailable'));
assert.match(offline.spoken,/Refresh unavailable/);
const standalone=movement(data,{info,opportunityReview:sample});
assert.equal(standalone.rows.every(r=>r.delta===null&&r.change==='No history'),true);
assert.match(standalone.spoken,/No comparable rank history/);
assert.equal(standalone.suggestions[0].position,4);
assert.equal(movement(data,{info,opportunityReview:{...sample,rows:[
  {...sample.rows[0],position:4,history:history(2,'serpapi',sample.day)}]}}).rows[0].delta,null);
const helpers={esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  icon:()=>'',button:(act,body,cls,label,more)=>'<button data-act="'+act+'" '+more+'>'+body+'</button>',
  titleBar:(_,name,controls)=>name+(controls||'')};
const html=movementView(state,helpers);
for(const act of ['All','Up','Down','Next','Read','Close'])assert.ok(html.includes('data-act="movement'+act+'"'));
assert.match(html,/campaign-discovery kd-movement/);
assert.match(html,/limited.*Next due 2026-01-10/);
assert.match(html,/2026-01-01/);
assert.match(html,/0 reported/);
assert.ok(!html.includes('Different project'));
assert.ok(!movementView(offline,helpers).includes('private details'));
const unsafe=movement(data,{info,opportunityReview:{...sample,rows:[{...sample.rows[0],term:'<script>bad</script>'}]}});
assert.ok(!movementView(unsafe,helpers).includes('<script>'));
assert.equal(JSON.stringify([data,bundle]),frozen);
console.log('PASS rank movement, matched histories, separated local terms, stale status and safe next steps');
