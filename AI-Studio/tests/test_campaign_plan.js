const assert=require('node:assert/strict');
const {select,build}=require('../campaign-plan');
const parse=require('../campaign-intent'),command=require('../campaign-commands');
const terms=['city trail map','north trail','18 wheeler route','river trail'];
const data={market:'River City',keywords:terms.map(term=>({term,angles:[],ranks:[]}))};
const site='https://example.org/',url=site+'trail/';
const rows=terms.map((term,index)=>({term,position:[4,1,4,5][index],
  top:['one.example','two.example','three.example','example.org'],depth:20}));
const report={info:{site,matches:terms.map((term,i)=>({term,url:i?url:site}))},
  organic:{source:'serpclean',market:'River City,Georgia,United States',day:'2026-12-26',rows,site},
  reviews:['one','two'].map(host=>({terms:[terms[2]],ownUrl:url,otherUrl:'https://'+host+'.example/path',
    otherName:host,day:'2026-12-25',difference:host+' test',next:'Try '+host}))};
const start='2026-12-26';
assert.equal(select(data,report).index,2);
assert.equal(select(data,report,{index:0}).index,0);
assert.equal(select(data,report,{index:0,query:'eighteen-wheeler'}).index,2);
assert.equal(select(data,report,{stored:[terms[0]]}).index,0);
assert.ok(select(data,report,{query:'trail'}).error);
assert.ok(select(data,report,{query:'other project'}).error);
assert.ok(select(data,{...report,reviews:[]}).error);
assert.ok(build(data,report,1,start).error);
assert.ok(build(data,{...report,marketMismatch:true},2,start).error);
const snapshot=JSON.stringify({data,report});
const one=build(data,report,2,start).plan, two=build(data,report,2,start,'two.example').plan;
assert.equal(one.position,4);
assert.deepEqual(one.steps.map(s=>s.day),['2026-12-26','2026-12-27','2026-12-28','2026-12-29','2027-01-05','2027-01-12']);
assert.ok(one.steps.every(s=>!s.done));
assert.match(one.steps[2].detail,/Try one/);
assert.match(two.steps[2].detail,/Try two/);
assert.match(two.steps[3].detail,/north trail/);
assert.equal(JSON.stringify({data,report}),snapshot);
rows[2].crossCheck={position:6,source:'serpapi'};
assert.ok(build(data,report,2,start).error);
assert.equal(select(data,report).index,0);
rows[2].position=null;
assert.ok(build(data,report,2,start).error);
const ctx={folderName:'Blue Coast Studio',assistantName:'Ava',active:true,board:true,rankPlan:true};
assert.equal(parse('Exactly how are we doing the keyword research?',ctx).value.focus,'proof');
assert.equal(command('Save plan',ctx).action,'rankSave');
assert.equal(command('Ava, mark step three done',ctx).value,2);
assert.equal(command('Save plan and publish it',ctx),null);
assert.equal(command('Save plan',{...ctx,rankPlan:false}),null);
assert.equal(command('Save plan',{...ctx,active:false}),null);
assert.equal(command('Complete step two',{...ctx,editor:'draft'}),null);
console.log('PASS research scope, comparable positions, plan dates, action guards and rival selection');
