const assert=require('node:assert/strict');
const model=require('../radar-data');
const {valid,watch,target,when,epoch,local,snapshot}=model;
for(const words of ['Open the marketing scanner','Ava, show me my radar','Okay, Ava, open Market Radar','Trend radar'])assert.equal(target(words).id,'');
for(const [words,id] of [
  ['Open Google Trends','trends'],['show me youtube searches','youtube'],['check amazon best sellers','amazon'],
  ['Show Pinterest trends','pinterest'],['open Bing radar','bing'],['Instagram watchlist','instagram'],['Twitter signals','x'],
  ['Open Google search updates','google']
])assert.equal(target(words).id,id);
for(const words of ['Open video','Show my inbox','How is Pinterest doing?','Open YouTube','Show Google Drive','Open my calendar','Show my day','What is trending in my campaign?'])assert.equal(target(words),null);
assert.equal(target('show twitter',true).id,'x');
assert.equal(target('Show YouTube',true).id,'youtube');
assert.equal(target("What's trending on Instagram today?").id,'instagram');
assert.equal(target("Ava, what's trending?").id,'trends');
assert.equal(target("What's trending on my sites?"),null);
assert.equal(watch(['kit','kit']),false);
assert.equal(watch(['abc','ABC']),false);
assert.equal(watch(['中文', 'Video']),true);
assert.equal(valid({op:'read',id:'trends'}),false);
assert.equal(valid({op:'refresh',id:'trends'}),true);
assert.equal(valid({op:'refresh',id:'x'}),false);
const now=Date.parse('2026-12-29T03:00:00Z');
assert.equal(when('Tomorrow at 9 AM',now),'2026-12-29T09:00');
assert.equal(when('today at 10 pm',now),'2026-12-28T22:00');
assert.equal(when('2027-03-14 at 02:30',now),'');
assert.equal(when('2027-11-07 at 1:30 am',now),'');
assert.equal(when('2027-02-29 at 8 AM',now),'');
for(const v of ['2027-03-14T03:00','2027-11-07T03:00','2026-12-28T12:12'])assert.equal(local(epoch(v)*1000),v);
const update={op:'configure',id:'trends',hours:12,enabled:true,next:null,watchlist:['art'],revision:1};
assert(valid(update,now));
for(const patch of [{hours:1},{next:1},{revision:0},{enabled:1},{hours:'12'},{id:'unknown'},{user:'X'},{watchlist:['<tag>']}])assert(!valid({...update,...patch},now));
for(const s of model.sources)assert(valid({op:'capture',id:s.id,revision:1,title:'Observe',url:s.url,detail:''}),s.id);
for(const s of model.sources)assert(model.link(s.id,model.topic(s.id,'travel & hiking')),s.id);
assert.equal(model.topic('bing','A&B'),'https://www.bing.com/search?q=A%26B');
assert.equal(model.topic('unknown','travel'),'');
assert(valid({op:'review',id:'x',revision:2}));
assert(!valid({op:'review',id:'bing',revision:1}));
const data={notice:'',sources:model.sources.map(s=>({
  id:s.id,hours:s.hours,enabled:true,revision:1,watchlist:[],pending:false,failed:false,
  lastCheck:null,nextCheck:'2026-12-31T06:00:00Z',matches:0,signals:[]
}))};
const signal={title:'Sample',url:'https://trends.google.com/trends/explore?geo=US&q=Shoes',detail:'Official',
  publishedAt:'2026-12-28T10:00:00Z',match:false};
data.sources[0].signals=[signal];
assert.equal(snapshot(data).sources[0].signals[0].title,'Sample');
for(const url of ['javascript:alert(1)','http://example.org','https://trends.google.com@evil.net','https://example.org/','https://trends.google.com/abc?token=demo']){
  data.sources[0].signals=[{...signal,url}];
  assert.throws(()=>snapshot(data));
}
console.log('Radar routing, editing, Central time and safe references passed.');
