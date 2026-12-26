// Synthetic owner API and connector tests. No real network or credentials.
const assert=require('node:assert/strict');
const campaigns=require('../api/_lib/campaigns');
const workspace=require('../api/workspace');
const relay=require('../api/_lib/relay');
const {createHmac,randomBytes}=require('node:crypto');
const origin='https://fixture.supabase.co';
const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const folder='33333333-3333-4333-8333-333333333333';
const id='44444444-4444-4444-8444-444444444444';
const root='fixture_root_123';
Object.assign(process.env,{AI_STUDIO_OWNER_EMAIL:'owner@example.test',SUPABASE_URL:origin,
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'});
const user={id:owner,token:'fixture-session'};
let identity={id:owner,email:'owner@example.test',email_confirmed_at:'verified',app_metadata:{ai_studio_role:'super_admin'}};
let campaignFound=true, folderFound=true, links=[];
const calls=[], roots=[];
const campaign={id,title:'Example',revision:1,data:{market:'River City',keywords:[
  {term:'coastal guide',ranks:[],angles:[{question:'What next?',note:'',assets:{}}]}]}};
const link=()=>({id:'55555555-5555-4555-8555-555555555555',kind:'link',title:'Project folder',
  body:'',url:'https://drive.google.com/drive/folders/'+root,done:false,revision:1,position:1,created_at:'2026-01-01T00:00:00Z'});
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
global.fetch=async(url,init={})=>{
  calls.push({url,init});
  if(url===origin+'/auth/v1/user')return response(identity);
  assert(url.startsWith(origin+'/rest/v1/'));
  assert.equal(init.headers.Authorization,'Bearer fixture-session');
  assert.equal(init.headers.apikey,'sb_publishable_fixture');
  assert.equal(init.redirect,'error');
  assert.equal(init.method||'GET','GET');
  const u=new URL(url), p=u.searchParams, table=u.pathname.split('/').at(-1);
  if(table==='ai_studio_campaigns'){
    assert.equal(p.get('id'),'eq.'+id);
    assert.equal(p.get('folder_id'),'eq.'+folder);
    assert.equal(p.get('owner_id'),'eq.'+owner);
    assert.equal(p.get('select'),'id,title,revision,data');
    return response(campaignFound?[structuredClone(campaign)]:[]);
  }
  if(table==='ai_studio_cabinet_folders'){
    assert.equal(p.get('id'),'eq.'+folder);
    return response(folderFound?[{id:folder}]:[]);
  }
  assert.equal(table,'ai_studio_cabinet_items');
  assert.equal(p.get('folder_id'),'eq.'+folder);
  return response(structuredClone(links));
};
const makeRes=()=>({headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(v){this.value=v;return this}});
const req={action:'campaign-baseline',folderId:folder,id};
let baselineResult={baseline:null,info:null}, offline=false;
async function readBaseline(arg){roots.push(arg);if(offline)throw Error('offline');return structuredClone(baselineResult);}
async function run(body=req){const res=makeRes();await campaigns.handle(body.action,body,user,res,readBaseline);return res;}
async function post(body,auth='Bearer fixture-session'){
  const res=makeRes();await workspace({method:'POST',headers:{host:'studio.test',origin:'https://studio.test',authorization:auth},body},res);
  assert.equal(res.headers['Cache-Control'],'no-store');return res;
}
const info={site:'https://example.test/',status:'available',checkedAt:'2026-12-01',start:'2026-11-01',end:'2026-11-28',
  pages:[{url:'https://example.test/coast/',title:'Coastal Guide',h1:'Guide',marketMentioned:true}],
  matches:[{term:'coastal guide',url:'https://example.test/coast/'}]};
const report={property:'https://example.test/',source:'search-console',start:'2026-11-01',end:'2026-11-28',
  rows:[{term:'coastal guide',clicks:0,impressions:8,position:2.3,ctr:0}]};
(async()=>{
  assert.equal((await post(req,'')).statusCode,401);
  identity={...identity,id:other,email:'other@example.test'};
  assert.equal((await post(req)).statusCode,401);
  identity={...identity,id:owner,email:'owner@example.test',app_metadata:{ai_studio_role:'member'}};
  assert.equal((await post(req)).statusCode,401);
  identity={...identity,app_metadata:{ai_studio_role:'super_admin'}};
  assert.equal(calls.filter(x=>x.url.includes('/rest/')).length,0);
  links=[link()];
  for(const extra of [{root}, {query:root}, {account:'workspace'}, {url:'https://example.test/'}, {owner_id:owner}])
    assert.notEqual((await run({...req,...extra})).statusCode,200);
  for(const bad of [{...req,id:'../other'}, {...req,folderId:'not-a-uuid'}, {...req,id:other+'%00'}])
    assert.notEqual((await run(bad)).statusCode,200);
  assert.equal(roots.length,0);

  campaignFound=false;
  assert.notEqual((await run()).statusCode,200);
  assert.equal(roots.length,0);
  campaignFound=true;
  folderFound=false;
  assert.notEqual((await run()).statusCode,200);
  assert.equal(roots.length,0);
  folderFound=true;
  for(const url of [
    'http://drive.google.com/drive/folders/'+root,
    'https://drive.google.com.example.test/drive/folders/'+root,
    'https://user@drive.google.com/drive/folders/'+root,
    'https://drive.google.com/drive/folders/'+root+'?redirect=other',
    'https://drive.google.com/drive/folders/short',
    'https://drive.google.com/drive/folders/'+root+'/extra'
  ]){
    links=[{...link(),url}];
    assert.notEqual((await run()).statusCode,200,url);
  }
  links=[];assert.notEqual((await run()).statusCode,200);
  links=[link(),{...link(),id:'66666666-6666-4666-8666-666666666666'}];
  assert.notEqual((await run()).statusCode,200);
  assert.equal(roots.length,0);

  links=[link()];calls.length=0;
  let r=await run();assert.equal(r.statusCode,200);
  assert.deepEqual(r.value,{baseline:null,info:null});
  assert.deepEqual(roots,[root]);
  assert.equal(calls.filter(x=>x.url.includes('/ai_studio_campaigns?')).length,1);
  baselineResult={baseline:null,info:{...info,status:'access-required'}};
  r=await run();assert.equal(r.statusCode,200);assert.deepEqual(r.value,baselineResult);
  baselineResult={baseline:report,info};
  r=await run();assert.equal(r.statusCode,200);assert.deepEqual(r.value,baselineResult);
  assert.equal(r.value.baseline.rows[0].clicks,0);
  assert.equal(r.value.baseline.rows[0].ctr,0);
  const key=randomBytes(32),original=relay.call;
  process.env.AI_STUDIO_BRIDGE_KEY=key.toString('base64');
  let callsToJupiter=0;
  relay.call=async({payload,signature})=>{
    callsToJupiter++;
    assert.equal(signature,createHmac('sha256',key).update(payload).digest('hex'));
    const {expires,nonce,...request}=JSON.parse(payload);
    assert(nonce&&expires>Date.now()/1000);
    assert.deepEqual(request,{service:'campaign-seo',account:'local',query:root});
    return structuredClone(baselineResult);
  };
  const signed=await post(req);
  assert.equal(signed.statusCode,200);
  assert.deepEqual(signed.value,baselineResult);
  assert.equal(callsToJupiter,1);
  relay.call=original;
  const unrelated={term:'unrelated private term',url:'https://example.test/other/'};
  baselineResult={info:{...info,matches:[...info.matches,unrelated],pages:[...info.pages,{...info.pages[0],url:unrelated.url}]},
    baseline:{...report,rows:[...report.rows,{...report.rows[0],term:unrelated.term}]}};
  assert.deepEqual((await run()).value,{info,baseline:report});
  for(const bad of [
    {start:'2026-10-31'}, {checkedAt:'2026-11-28'}, {status:'access-required'},
    {pages:[{...info.pages[0],url:'https://example.test.invalid/'}]},
    {matches:[{term:'coastal guide',url:'javascript:alert(1)'}]}, {matches:info.matches.concat(info.matches)}
  ]){
    baselineResult={baseline:report,info:{...info,...bad}};
    assert.notEqual((await run()).statusCode,200);
  }
  for(const bad of [{property:'sc-domain:other.test'},{end:'2026-11-27'},{source:'manual'}]){
    baselineResult={info,baseline:{...report,...bad}};
    assert.notEqual((await run()).statusCode,200);
  }
  assert(roots.every(x=>x===root));
  offline=true;
  assert.notEqual((await run()).statusCode,200);
  offline=false;
  for(const change of [{clicks:-1},{impressions:-1},{position:-2},{ctr:-0.1},{ctr:1.1},
    {clicks:'0'},{impressions:null},{position:'2.3'},{ctr:null}]){
    baselineResult={info,baseline:{...report,rows:[{...report.rows[0],...change}]}};
    assert.notEqual((await run()).statusCode,200,JSON.stringify(change));
  }
  assert(calls.every(c=>!c.url.includes('/rest/')||!c.init.method||c.init.method==='GET'));
  console.log('PASS owner SEO baseline scope, reviewed root, offline and metric validation');
})().catch(error=>{console.error(error);process.exitCode=1});
