'use strict';
const assert=require('node:assert/strict');
const {build,load,spoken,period}=require('../day-overview');
const now=new Date('2026-12-27T14:15:00Z'),night='2026-12-27T04:35:00Z';
const {inWindow}=period(now);
const recorded=[{folder:{id:'demo',title:'Demo',cabinet:'Ideas'},items:[],campaigns:[],reports:new Map(),
  income:{count:1,totalConfirmed:29000,overnight:{day:'2026-12-27',gross:2500}}}];
const money=build(recorded,now);
assert.equal(money.gross,29000);
assert.equal(money.overnightGross,2500);
assert.equal(build(recorded,new Date('2026-12-28T13:50Z')).overnightGross,null);
assert.match(spoken({...money,mode:'income'}),/25.00 dollars in gross receipts recorded overnight/);
for(const [date,truth] of [
  ['2026-12-25T22:00:00Z',false],['2026-12-26T23:59:59Z',false],
  ['2026-12-27T00:00:00Z',true],['2026-12-26T18:00:00-06:00',true],
  ['2026-12-27T13:59:59Z',true],['2026-12-27T14:00:00Z',false],
  ['2026-12-26',false],[null,false],['2026-12-26T22:35:00',false],['invalid',false]
])assert.equal(!!inWindow(date),truth,date);
assert(!period(new Date('2026-12-27T09:15Z')).inWindow('2026-12-27T09:16:00Z'));
const spring=period(new Date('2026-03-08T15:00Z'));
assert(spring.inWindow('2026-03-08T00:00:00Z')&&spring.inWindow('2026-03-08T12:59:59Z'));
assert(!spring.inWindow('2026-03-08T13:00:00Z'));
const fall=period(new Date('2026-11-01T15:00Z'));
assert(fall.inWindow('2026-11-01T06:30:00Z')&&fall.inWindow('2026-11-01T07:30:00Z'));
assert(!fall.inWindow('2026-10-31T22:59:59Z')&&fall.inWindow('2026-11-01T13:59:59Z'));

const folder=id=>({id,title:id,cabinet:'Studio'});
const record=id=>({folder:folder(id),items:[],campaigns:[],reports:new Map()});
const campaign=id=>({id,title:id,revision:2,data:{market:'River City, Georgia',
  keywords:[{term:'trails',angles:[{assets:{}}]}]}});
const book=record('Archive'),shop=record('Shop'),editor=record('Videos');
book.items.push({title:'Review letter',kind:'task',done:false,created_at:night,body:'private message'},
  {title:'Old draft',kind:'note',revision:1,created_at:'2021-01-01T01:00:00Z'},
  {title:'Complete',kind:'task',revision:2,done:true,saved_at:'2026-12-27T09:00:00Z'});
const first=campaign('Seasonal guide'),second=campaign('Trails'),post=campaign('New release');
first.data.keywords[0].angles[0].assets.audio={day:'2026-12-30',title:'Interview',status:'draft'};
second.data.keywords[0].rankPlan={steps:[{day:'2026-12-20',done:true,title:'Released'},
  {day:'2026-12-25',done:false,title:'Check listing'}]};
second.saved_at='2026-12-26T23:52:00-06:00';
post.data.keywords[0].angles[0].assets.video={day:'2026-12-27',title:'Edit the trailer',status:'draft'};
shop.campaigns.push(first,second);
editor.campaigns.push(post);
const state=build([book,shop,editor],now);
assert.deepEqual(state.projects.map(p=>p.project),['Shop','Videos','Archive']);
assert.equal(state.projects[0].id,second.id);
assert.equal(state.projects[0].priority,'Check listing');
assert.equal(state.upNext[0].priority,'Edit the trailer');
assert.equal(state.upNext[1].priority,'Review letter');
assert.equal(state.changes.length,3);
assert.deepEqual(state.changes.map(c=>c.index),[3,1,3]);
assert.equal(state.changes[0].detail,'Task marked complete');
assert(!JSON.stringify(state).includes('private message'));
assert.match(spoken(state),/Start with Shop/);
assert.match(spoken({...state,mode:'next'}),/Then Videos/);
assert.doesNotMatch(spoken({...state,mode:'changes'}),/Start with/);
assert.match(spoken(build([],now)),/No project folders/);

// A weekly change can be reported as a check saved overnight only when the
// connector supplies a timestamp. Disagreements and cross-provider readings
// do not become gains or losses.
const ranking=record('Guide'),trip=campaign('Regional');
ranking.campaigns.push(trip);
const site='https://example.org/',row={term:'trails',position:5,
  history:[{day:'2026-12-19',source:'serpapi',position:3}]};
const organic={day:'2026-12-26',source:'serpapi',site,market:trip.data.market,device:'desktop',rows:[row],
  update:{due:'2027-01-02',state:'current'}};
ranking.reports.set(trip.id,{organic,info:{site}});
assert.equal(build([ranking],now).changes.length,0);
organic.update.savedAt=night;
assert.match(build([ranking],now).changes[0].detail,/1 down.*#3 → #5/);
row.crossCheck={day:organic.day,position:4,source:'serpclean'};
assert.doesNotMatch(build([ranking],now).changes[0].detail,/down|up/);
delete row.crossCheck;
row.history[0].source='serpclean';
assert.doesNotMatch(build([ranking],now).changes[0].detail,/down|up/);
ranking.reports.set(trip.id,{marketMismatch:true,organic,info:{site}});
assert.equal(build([ranking],now).changes.length,0);

(async()=>{
  const calls=[];
  const session={async request(action,args){
    assert.equal(args.overview,true);
    calls.push(action);
    if(action==='cabinet-open')return {items:book.items,linked:args.folderId!=='Archive'};
    if(action==='campaign-list')return {campaigns:args.folderId==='Archive'?[]:[first,second]};
    assert.equal(action,'campaign-briefing');
    assert.equal(args.revision,2);
    throw Error('simulated offline');
  }};
  const stopped=new AbortController();
  const result=await load([shop.folder,book.folder],session,stopped.signal);
  assert.equal(result.projects.length,2);
  assert.match(result.projects.find(p=>p.project==='Shop').warning,/Search unavailable/);
  assert.equal(result.projects.find(p=>p.project==='Archive').priority,'Review letter');
  assert.equal(calls.length,6);
  stopped.abort();
  await assert.rejects(load([shop.folder],session,stopped.signal),{name:'AbortError'});
  assert.equal(calls.length,6);
  console.log('PASS time boundaries, project order, saved evidence, missing data and cancellation');
})().catch(error=>{console.error(error);process.exitCode=1;});
