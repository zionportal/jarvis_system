const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const metrics=require('../campaign-metrics');
const context={window:{},URL};vm.runInNewContext(fs.readFileSync(require.resolve('../campaign-metrics'),'utf8'),context);
assert.deepEqual(Object.keys(context.window.studioMetrics).sort(),['record','summarize','valid','videoId']);
const keywords=[{term:'Coastal guide'},{term:'River photos'}], empty={market:'River City',keywords};
const input={term:'Coastal guide',channel:'youtube',title:'Example video',
  url:' https://www.youtube.com/watch?v=abcdefghijk ',day:'2026-12-25',views:'12',clicks:'',responses:'0'};
let records=metrics.record(empty,input);
assert.equal(empty.tracking,undefined);
assert.deepEqual(records,[{term:'Coastal guide',channel:'youtube',title:'Example video',url:'https://www.youtube.com/watch?v=abcdefghijk',
  points:[{day:'2026-12-25',views:12,clicks:null,responses:0}]}]);
assert(metrics.valid(records,keywords));
assert.deepEqual(metrics.summarize(records[0]).delta,{views:null,clicks:null,responses:null});
assert.equal(metrics.videoId('https://www.youtube.com/watch?v=abcdefghijk'),'abcdefghijk');
assert.equal(metrics.videoId('https://youtu.be/abcdefghijk'),'abcdefghijk');
assert.equal(metrics.videoId('https://youtube.com/shorts/abcdefghijk'),'abcdefghijk');
for(const bad of ['https://youtube.com/watch?v=abcdefghijk&x=1','https://youtube.com.example.org/watch?v=abcdefghijk',
  'https://youtube.com/channel/abcdefghijk','https://youtu.be/short','not a url'])assert.equal(metrics.videoId(bad),null);
assert.throws(()=>metrics.record(empty,{...input,title:'   '}));
assert.throws(()=>metrics.record(empty,{...input,day:'9999-01-01'}));
const source=structuredClone(records);
records=metrics.record({...empty,tracking:records},{...input,day:'2026-12-26',views:'19',clicks:'3',responses:''});
assert.deepEqual(source[0].points,[{day:'2026-12-25',views:12,clicks:null,responses:0}]);
assert.deepEqual(metrics.summarize(records[0]).delta,{views:7,clicks:null,responses:null});
assert.throws(()=>metrics.record({...empty,tracking:records},{...input,day:'2026-12-26'}));
for(const change of [
 {term:'coastal guide'}, {channel:'facebook'}, {title:'x'.repeat(121)}, {url:'http://youtube.com/watch?v=abcdefghijk'},
 {url:'https://user@youtube.com/watch?v=abcdefghijk'}, {url:'https://youtube.com.example.org/watch?v=abcdefghijk'},
 {url:'https://youtube.com/watch?v=abcdefghijk&extra=1'}, {url:'https://youtube.com/watch?v=abcdefghijk#x'},
 {url:'https://youtu.be/short'}, {day:'2027-02-29'}, {views:'-1'}, {views:'1.5'},
 {views:'1e3'}, {views:NaN}, {views:'',clicks:'',responses:''}
])assert.throws(()=>metrics.record(empty,{...input,...change}),JSON.stringify(change));
for(const [channel,link] of [
 ['video','https://vimeo.com/123'],['pinterest','https://www.pinterest.com/pin/123/'],
 ['bluesky','https://bsky.app/profile/example.com/post/abc'],['reddit','https://www.reddit.com/r/test/comments/abc/'],
 ['twitch','https://clips.twitch.tv/example'],['etsy','https://www.etsy.com/listing/123'],
 ['website','https://example.com/article'],['youtube','https://youtu.be/abcdefghijk']
])assert(metrics.valid(metrics.record(empty,{...input,channel,url:link}),keywords),channel);
for(const url of ['https://localhost/','https://10.0.0.1/','https://foo.local/','https://example.test/',
 'https://example.com/path?q=x','https://example.com/#fragment','https://example.com:8443/'])
  assert.throws(()=>metrics.record(empty,{...input,channel:'website',url}),url);
for(const mutate of [
 a=>a[0].points.reverse(),a=>a[0].points.push({...a[0].points[0]}),a=>a[0].term='Not selected',
 a=>a[0].points[0].views=-1,a=>a[0].points[0].views=1.5,a=>a[0].points[0].extra=1,
 a=>a.push(structuredClone(a[0])),a=>a[0].url='https://youtube.com/watch?v=abcdefghijk&x=1'
]){const candidate=structuredClone(records);mutate(candidate);assert.equal(metrics.valid(candidate,keywords),false);}
const twentyFour=Array.from({length:24},(_,i)=>({...source[0],url:'https://youtube.com/watch?v='+String(i).padStart(11,'0')}));
assert(metrics.valid(twentyFour,keywords));
assert.throws(()=>metrics.record({...empty,tracking:twentyFour},{...input,url:'https://youtube.com/watch?v=99999999999'}));
const days=Array.from({length:60},(_,i)=>({day:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),views:i,clicks:null,responses:null}));
const full=[{...source[0],points:days}];assert(metrics.valid(full,keywords));
assert.throws(()=>metrics.record({...empty,tracking:full},{...input,day:'2026-04-01'}));
console.log('PASS campaign metrics validation, channels, normalization, isolation and deltas');
