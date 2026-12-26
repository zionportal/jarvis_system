const assert=require('node:assert/strict');
const {analyze}=require('../campaign-analysis');
const metrics=require('../campaign-metrics');
const inquiry=require('../campaign-intent');
const controls=require('../campaign-commands');
const terms=['coastal guide','coastal guide near me','shore walks','city guide'];
const data={keywords:terms.map(term=>({term,angles:[{assets:{}}],ranks:[]}))};
const page='https://example.org/coast/';
const rows=terms.map((term,i)=>({term,position:[5,1,4,null][i],top:[
  ['places.org','places.org','tours.org','other.org','www.example.org'],
  ['example.org','places.org','tours.org','other.org','more.org'],
  ['tours.org','places.org','other.org','example.org','more.org'],
  ['places.org','tours.org','other.org','best.org','more.org']][i],depth:20,history:[]}));
rows[0].crossCheck={day:'2025-01-01',position:null,depth:8,source:'serpapi',top:['other.org']};
rows[0].history.push({day:'2024-12-25',position:8,source:'serpclean'});
rows[1].history.push({day:'2024-12-25',position:7,source:'serpapi'});
rows[2].history.push({day:'2024-12-25',position:7,source:'serpclean'});
const report={organic:{site:'https://example.org/',day:'2025-01-01',source:'serpclean',rows},
  info:{matches:terms.map((term,i)=>({term,url:i===3?'https://example.org/':page}))},
  reviews:[{otherName:'City Walks',ownUrl:page,otherUrl:'https://tours.org/guides/',terms:terms.slice(0,3),
    shared:'Both have maps.',difference:'The other page has a route index.',next:'Test an index?'}]};
const original=JSON.stringify({data,report});
const query={topic:'coastal',focus:'overview'};
const result=analyze(data,report,query);
assert.equal(result.scope.length,3);
assert.equal(result.scope[2].related,true);
assert.equal(result.top.length,1);
assert.equal(result.choice.index,2);
assert.equal(result.conflicts.length,1);
assert.equal(result.leaders.find(r=>r.name==='places.org').places.length,2);
assert.equal(result.leaders.some(r=>r.name==='example.org'),false);
assert.equal(result.leaders.find(r=>r.name==='tours.org').label,'City Walks');
assert.deepEqual(result.scope.map(r=>r.delta),[null,null,3]);
assert.match(result.answer,/first 8 results/);
assert.match(result.answer,/route index/);
assert.match(result.steps.join(' '),/Recheck keyword 1/);
assert.equal(analyze(data,report,{...query,rival:'other.org'}).reviews.length,0);
assert.equal(analyze(data,report,{...query,rival:'tours.org'}).evidence.next,'Test an index?');
assert.equal(analyze(data,report,{topic:'coastal guide'}).scope.length,1);
assert.equal(analyze(data,report,{topic:'unknown'}).choice,undefined);
assert.equal(analyze(data,report,{topic:'city'}).reviews.length,0);
assert.equal(analyze(data,report,{topic:'city'}).scope[0].rank,'Outside first 20');
assert.equal(analyze(data,report,{topic:'coastal',index:3}).scope.length,0);
assert.equal(analyze(data,{},query).measured.length,0);
assert.equal(analyze(data,{...report,organic:undefined},query).leaders.length,0);
assert.equal(JSON.stringify({data,report}),original);
const context={active:true,editor:'inquiry',assistantName:'Ava',folderName:'Blue Coast',
  competitors:[{label:'City Walks',name:'tours.org'}]};
for(const [question,focus] of [
 ['What do you think we should probably be doing?', 'actions'],['How do you know?', 'proof'],
 ['OK. Ava. Let’s go down that coastal rabbit hole. Where is Blue ranking?', 'overview'],
 ['Show the Blue Sky metrics', 'performance'],['Who ranks above us?','competitors'],
 ['Where do we have room to improve?', 'gaps'],['Which sources support that conclusion?', 'proof'],
 ['Who keeps showing up above us?', 'competitors'],['Has our position shifted at all?', 'changes'],
 ['How is City Walks doing differently?', 'gaps'],['What is City Walks doing differently?', 'gaps'],['Compare tours.org','competitors']
])assert.equal(inquiry(question,context)?.value.focus,focus,question);
assert.equal(inquiry('What is City Walks doing differently?',context).value.rival,'tours.org');
for(const bad of ['Who is beating him and then delete the folder?', 'Go down that inbox rabbit hole',
  'Show someone else’s video metrics', 'Show another video and upload it'])
  assert.equal(inquiry(bad,context),null,bad);
for(const [command,act] of [['Compare competitor one','iqRival'],['Work on this keyword','iqWork'],
  ['Show sources','iqTab'],['Go back','iqBack'],['Draft an angle','iqAngle'],['Link a video','iqAdd']])
  assert.equal(controls(command,context).action,act);
assert.equal(controls('Work on this keyword and publish',context),null);
assert.deepEqual(controls('Work on keyword three',context),{action:'iqWork',value:2});
assert.equal(inquiry('Check YouTube metrics',context),null);
assert.equal(controls('Check YouTube metrics',context).action,'iqVideos');
assert.equal(inquiry('Who is beating Other?',context),null);
assert.equal(inquiry('Where do we have room to improve?',{...context,editor:''}),null);
assert.match(analyze(data,report,{...query,focus:'performance'}).answer,/ranked first/);
assert.match(analyze(data,report,{...query,focus:'performance'}).answer,/cannot show visits/);
const entry={term:terms[0],channel:'youtube',url:'https://youtu.be/abcdefghijk',day:'2025-01-02',title:'Walkthrough',
  views:'',clicks:'',responses:''};
let tracking=metrics.record(data,entry,true);
assert.deepEqual(tracking[0].points,[]);
assert.equal(metrics.summarize(tracking[0]).latest,null);
assert.throws(()=>metrics.record(data,{...entry,url:'https://example.org',channel:'website'},true));
assert.throws(()=>metrics.record({...data,tracking},{...entry,url:'https://www.youtube.com/watch?v=abcdefghijk'},true));
assert.throws(()=>metrics.record(data,{...entry,views:'20'},true));
assert.equal(analyze({...data,tracking},report,{...query,channel:'video'}).items.length,1);
for(const [title,count] of [['Guide A','80'],['Guide B','45']]){
  const input={...entry,title,url:'https://www.pinterest.com/pin/'+count+'/',channel:'pinterest'};
  tracking=metrics.record({...data,tracking},{...input,day:'2025-01-01',views:'10',clicks:'3'});
  tracking=metrics.record({...data,tracking},{...input,day:'2025-01-08',views:count,clicks:title==='Guide A'?'3':'5'});
}
const measured=analyze({...data,tracking},report,{...query,focus:'performance',channel:'pinterest'});
assert.equal(measured.items.length,2);
assert.match(measured.answer,/Guide B/);
assert.match(measured.answer,/2 more clicks/);
assert.doesNotMatch(measured.answer,/YouTube/);
const elsewhere=analyze({...data,tracking},report,{topic:'city',focus:'performance'});
assert.equal(elsewhere.items.length,0);
assert.doesNotMatch(elsewhere.answer,/Guide [AB]/);
console.log('PASS topic grouping, scoped evidence, conflicts, conversation and comparable channel measurements');
