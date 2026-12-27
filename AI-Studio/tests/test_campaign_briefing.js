'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {build,view}=require('../campaign-briefing');
const {movement}=require('../campaign-discovery');
const project='Harbor Studio',site='https://example.org/',market='River City, Georgia';
const keywords=['shore guide','coastal buses','beach access','city trails'].map(term=>({term,angles:[{assets:{}}]}));
keywords[0].rankPlan={position:7,steps:[{title:'Done',day:'2020-01-01',done:true},
  {title:'Review the page',day:'2020-01-04',done:false}]};
keywords[1].angles[0].assets={video:{status:'draft',body:'private draft'},pin:{status:'ready'},blog:{status:'planned'}};
keywords[2].ranks=[{day:'2020-01-01',position:1}];
const link={term:keywords[0].term,channel:'website',url:site,title:'Event page',
  points:[{day:'2020-01-03',views:35,clicks:0,responses:null},{day:'2020-01-05',views:37,clicks:2,responses:1}]};
const campaign={title:'Spring guide',data:{market,keywords,tracking:[link]}};
const history=(position,source='serpapi')=>[{position,day:'2020-01-01',depth:9,source}];
const organic={site,device:'desktop',day:'2020-01-08',source:'serpapi',market,
  update:{state:'limited',due:'2020-01-09'},rows:keywords.map(({term},i)=>({
    term,depth:9,position:[4,1,null,6][i],history:history([2,3,7,5][i],i===3?'serpclean':'serpapi')}))};
const report={info:{site},organic},tasks=[{title:'Closed',done:true},{title:'Review titles',done:false}];
const input={project,campaign,report,movement:movement(campaign.data,report,'all'),tasks};
const helpers={esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  icon:()=>'',button:(act,body,cls,label)=>'<button data-act="'+act+'" title="'+label+'">'+body+'</button>',
  titleBar:(_,title,tail)=>'<h2>'+title+'</h2>'+(tail||'')};
const frozen=JSON.stringify(input),state=build(input);
const sandbox={window:{studioDiscovery:require('../campaign-discovery'),studioMetrics:require('../campaign-metrics')}};
vm.runInNewContext(fs.readFileSync(require.resolve('../campaign-briefing'),'utf8'),sandbox);
assert.equal(sandbox.window.studioBriefing.build(input).spoken,state.spoken);
const render=s=>view(s,helpers);
assert.equal(state.comparable,2);
assert.equal(state.counts.unknown,2);
assert.deepEqual(state.highlights.map(x=>x.term),['coastal buses','shore guide']);
assert.match(state.spoken,/coastal buses moved from #3 to #1/);
assert.match(state.spoken,/Harbor Studio.*Spring guide.*stale.*1 up, 1 down.*shore guide.*#2.*#4/);
assert.match(state.priority.evidence,/Demand unknown.*2020-01-01 to 2020-01-08/);
assert.match(state.coverage,/4 of 4 tracked/);
assert.match(state.performance,/clicks went from 0 to 2 between 2020-01-03 and 2020-01-05/);
assert.deepEqual(state.work.assets,{ready:1,draft:1,planned:1});
assert.equal(state.work.done,1);
assert.equal(state.work.next.title,'Review the page');
assert.match(render(state),/1 open task in the notebook/);
assert.match(render(state),/Free allowance limited.*Next due 2020-01-09/);
assert.ok(!render(state).includes('private draft'));
for(const name of ['briefRead','briefClose','movementAll','movementNext'])assert.ok(render(state).includes('data-act="'+name+'"'));
assert.equal(JSON.stringify(input),frozen);
const only=build({project,campaign,report:{info:{site},organic:{...organic,source:'serpclean',rows:[
  {...organic.rows[0],history:history(6,'serpclean'),crossCheck:{day:organic.day,position:null,depth:8,source:'serpapi'}}]}}});
assert.equal(only.comparable,0);
assert.ok(only.initial && !only.highlights.length);
assert.doesNotMatch(render(only),/0 up|0 down/);
assert.match(only.coverage,/1 conflict/);
assert.match(only.spoken,/The providers disagree\. Check the next reading/);
assert.equal(only.spoken.match(/disagree/g).length,1);
assert.match(render(only),/Outside first 8/);
const off=build({project,campaign,report:{error:'private error'}});
assert.match(off.spoken,/unavailable.*Review the page/);
assert.ok(!render(off).includes('private error'));
assert.match(build({project,campaign,report:{loading:true}}).spoken,/Checking/);
assert.match(build({...input,report:{marketMismatch:true}}).warning,/another market/);
assert.equal(build({...input,report:{marketMismatch:true}}).counts.all,0);
const minimal={title:'No readings',data:{market,keywords:[{term:'guide'}]}};
const empty=build({project,campaign:minimal});
assert.equal(empty.work.total,0);
assert.match(empty.work.content,/No saved assets/);
assert.match(empty.spoken,/No matching/);
assert.ok(!empty.spoken.includes('0 up'));
const onePoint={...link,points:link.points.slice(1)};
const first=build({project,campaign:{title:'Linked',data:{...campaign.data,tracking:[onePoint]}}});
assert.match(first.performance,/Two dated readings/);
const local={term:'trail shuttle',position:4,monthly:20,history:history(6),depth:9};
const opportunityReview={...organic,volume:{source:'google-ads',market,checkedAt:'2020-01-08'},
  rows:[{...local,term:'trail shuttle in River City',position:1,history:[],monthly:0,local}]};
const pair=build({project,campaign,report:{info:{site},opportunityReview}});
assert.equal(pair.priority.title,local.term);
assert.match(pair.spoken,/20 searches per month/);
assert.match(pair.spoken,/city in the search, the same site ranked #1/);
assert.match(state.spoken,/clicks went from 0 to 2/);
assert.match(pair.priority.evidence,/#6 → #4/);
assert.equal(pair.counts.all,2);
assert.equal(pair.counts.unknown,1);
const note=build({project,campaign:null,tasks:[...tasks,{title:'<script>unsafe</script>',done:false}]});
assert.match(note.spoken,/No campaign.*2 open tasks.*Review titles/);
assert.match(render(note),/Back to notebook/);
assert.match(render(note),/&lt;script&gt;/);
assert.doesNotMatch(render(note),/<script>|movementAll|movementNext|Closed|Google|SEO/);
assert.match(build({project,campaign:null,unavailable:true}).spoken,/Campaigns are unavailable.*0 open tasks/);
assert.doesNotMatch(render(build({...input,project:'<img onerror=bad>',campaign:{...campaign,title:'<script>'}})),/<img|<script>/);
console.log('PASS morning briefing, separate rank and link histories, saved work, evidence controls and notebook fallback');
