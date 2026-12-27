'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const session=require('../api/_lib/session');
const {encode}=require('../opportunity-desk');
const user={id:randomUUID(),token:'fixture'},[a,b,c,d]=Array.from({length:4},()=>randomUUID());
const roots=['syntheticRootA','syntheticRootB'];
const link=(folder_id,root)=>({folder_id,id:randomUUID(),kind:'link',title:'Project folder',
  url:'https://drive.google.com/drive/folders/'+root,position:-1,created_at:'2026-12-22T12:00:00Z'});
const ideas=[{folder_id:d,id:randomUUID(),...encode({title:'Experiment',offer:'private details',gross:'14.98',
  sales:'1',evidence:'private evidence',next:'Check delivery'})}];
const books=[link(a,roots[0]),link(b,roots[0]),link(c,roots[1]),...ideas,
  {folder_id:d,id:randomUUID(),kind:'note',title:'Log',body:'private content',created_at:'2026-12-22T12:00:00Z',position:7}];
const plans=Array.from({length:18},(_,i)=>({folder_id:i<16?a:i===16?b:c,id:randomUUID(),title:'Area '+i,
  revision:1,saved_at:null,data:{market:'Market '+i,keywords:[{term:'Example',ranks:[],angles:[
    {question:'What next?',note:'private note',assets:{article:{title:'Example',body:'private draft',status:'draft',day:'',refs:[],style:0}}}
  ]}]}}));
const pages=[],lookups=[];
let failed=false;
session.supa=async(path,token,options)=>{
  const url=new URL(path,'https://fixture.test'),p=url.searchParams;
  assert.equal(token,user.token);
  assert.equal(p.get('owner_id'),'eq.'+user.id);
  assert.equal(options.redirect,'error');
  const isPlan=url.pathname.endsWith('_campaigns'),income=p.get('kind')==='eq.note';
  const rows=isPlan?plans:income?ideas:books;
  if(income)assert.equal(p.get('title'),'like.Income · *');
  if(!isPlan&&!income)assert(!p.get('select').includes('body'));
  const at=Number(p.get('offset'));
  if(isPlan)pages.push(at);
  return {ok:!failed,json:async()=>rows.slice(at,at+Number(p.get('limit')))};
};
const {handle}=require('../api/_lib/day');
const read=async root=>{
  lookups.push(root);
  if(root===roots[1])throw Error('offline');
  return {info:null,baseline:null};
};
const run=(body={},caller=user)=>handle('cabinet-day',{action:'cabinet-day',...body},caller,
  {status(code){this.code=code;return this;},json(data){return {code:this.code,...data};}},read);
(async()=>{
  assert.equal((await run({},null)).code,401);
  for(const extra of [{root:roots[0]},{owner_id:user.id},{url:'https://example.test'},{action:'day-context'}])
    assert.equal((await run(extra)).code,400);
  assert.equal(pages.length,0);
  const result=await run();
  assert.equal(result.code,200);
  assert.deepEqual(pages,[0,15]);
  assert.deepEqual(lookups,roots);
  assert.equal(result.records.length,4);
  const project=id=>result.records.find(r=>r.folderId===id);
  assert.equal(project(a).reports.length,16);
  assert.equal(project(a).items[0].created_at,null);
  assert.equal(project(b).reports[0][1].info,null);
  assert.equal(project(c).reports[0][1].error,true);
  assert.equal(project(d).income.totalConfirmed,1498);
  assert.equal(project(d).income.top.sales,1);
  assert.doesNotMatch(JSON.stringify(result),/private|syntheticRoot|https:|fixture/);
  failed=true;
  assert.equal((await run()).code,503);
  console.log('PASS owner-scoped, paged portfolio with shared reports, offline source and private projections');
})().catch(err=>{console.error(err);process.exitCode=1;});
