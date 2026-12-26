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
  const review={day:'2026-11-30',terms:['COASTAL GUIDE','unselected phrase'],
    ownUrl:'https://example.test/coast/',otherUrl:'https://research.example.org/guides/coast/',
    shared:'Both pages answer a planning question.',difference:'The other page includes a checklist.',
    next:'Add a short checklist to the reviewed guide.'};
  const cleanReview={...review,terms:['coastal guide']};
  baselineResult={info:{...info,status:'access-required'},baseline:null,
    reviews:[review,{...review,day:'2026-12-01',terms:['unselected phrase']}]};
  r=await run();assert.equal(r.statusCode,200);assert.deepEqual(r.value.reviews,[cleanReview]);
  assert.equal(r.value.baseline,null);
  baselineResult={info,baseline:report,reviews:[review]};
  r=await run();assert.equal(r.statusCode,200);assert.deepEqual(r.value.reviews,[cleanReview]);
  baselineResult={info,baseline:report,reviews:[{...review,terms:['unselected phrase']}]};
  r=await run();assert.equal(r.statusCode,200);assert.deepEqual(r.value.reviews,[]);
  for(const matches of [[],info.matches.map(row=>({...row,url:''}))]){
    const scoped=require('../api/_lib/seo').projectReport({info:{...info,matches,status:'access-required'},baseline:null,
      reviews:[review]},campaign.data.keywords);
    assert.deepEqual(scoped.reviews,[]);
  }
  const sixReviews=Array.from({length:6},(_,i)=>({...review,day:`2026-11-${String(20+i).padStart(2,'0')}`}));
  baselineResult={info,baseline:report,reviews:sixReviews};
  r=await run();assert.equal(r.statusCode,200);assert.equal(r.value.reviews.length,6);
  // Malformed private comparisons are omitted without failing the verified rank report.
  for(const bad of [
    [], Array(7).fill(review), [{...review,extra:'private'}],
    [{...review,ownUrl:'https://example.test/unreviewed/'}],
    [{...review,terms:Array(21).fill('unselected phrase')}],
    [{...review,shared:'x'.repeat(221)}],
    [{...review,otherUrl:'http://research.example.org/guides/coast/'}],
    [{...review,otherUrl:'https://research.example.org:443/guides/coast/'}],
    [{...review,otherUrl:'https://research.example.org/guides/coast/?view=one'}],
    [{...review,otherUrl:'https://research.example.org/guides/coast/#part'}],
    [{...review,otherUrl:'https://research.example.org/a/../coast/'}],
    [{...review,otherUrl:'https://research.example.org/a/%2e%2e/coast/'}],
    [{...review,otherUrl:'https://user@research.example.org/guides/coast/'}],
    [{...review,otherUrl:'https://127.0.0.1/guides/coast/'}],
    [{...review,otherUrl:'https://research.example.invalid/guides/coast/'}],
    [{...review,otherUrl:'https://service.internal/guides/coast/'}],
    [review,{...review,terms:['coastal guide']}],
    [{...review,shared:'x'.repeat(50000)}]
  ]){
    baselineResult={info,baseline:report,reviews:bad};
    r=await run();assert.equal(r.statusCode,200);assert.equal(r.value.baseline.rows.length,1);
    assert.equal(Object.hasOwn(r.value,'reviews'),false);
  }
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
  // Organic snapshot is independently available when Search Console is not.
  const organic={source:'serpclean',market:'River City',device:'desktop',day:'2026-12-02',site:info.site,
    rows:[{term:'COASTAL GUIDE',position:2,title:'A useful guide',second:4,
      top:['first.example','www.example.test','third.example','example.test','fifth.example'],
      history:[{day:'2026-11-29',position:5},{day:'2026-12-01',position:3}]}]};
  const normalizedOrganic={...organic,rows:organic.rows.map(row=>({...row,depth:20,
    history:row.history.map(item=>({...item,source:'serpclean'}))}))};
  baselineResult={info:{...info,status:'access-required'},baseline:null,organic};
  r=await run();assert.equal(r.statusCode,200);assert.deepEqual(r.value,{...baselineResult,organic:normalizedOrganic});
  baselineResult={info,baseline:report,organic};
  r=await run();assert.equal(r.statusCode,200);assert.deepEqual(r.value,{...baselineResult,organic:normalizedOrganic});
  const projectReport=require('../api/_lib/seo').projectReport;
  const geo={...baselineResult,organic:{...organic,market:'River City,Georgia,United States'}};
  const more={url:info.site+'parking/',title:'Trail parking',h1:'Trail parking',marketMentioned:true};
  const reviewInfo={...info,pages:[...info.pages,{...more,discoveryMarket:'River City, Georgia'}]};
  const scope=(extra={})=>projectReport({...geo,info:reviewInfo,...extra},campaign.data.keywords,'River City GA');
  assert.deepEqual(scope().info.pages,[...info.pages,more]);
  assert.deepEqual(scope({info:{...reviewInfo,matches:reviewInfo.matches.concat({term:'Different campaign',url:more.url})}}).info.pages,info.pages);
  assert.deepEqual(projectReport({...geo,info:reviewInfo},campaign.data.keywords,'Other City GA').info.pages,info.pages);
  const relatedSearches=[{term:'coastal guide',queries:['Coastal trail parking','name@example.com','https://invalid.example']},
    {term:'other campaign',queries:['Unrelated private search']}];
  const feed={...geo.organic,source:'serpapi',rows:normalizedOrganic.rows};
  assert.deepEqual(scope({organic:feed,relatedSearches}).relatedSearches,[{term:'COASTAL GUIDE',queries:['Coastal trail parking']}]);
  assert.equal(scope({relatedSearches}).relatedSearches,undefined);
  assert.equal(scope({organic:feed,relatedSearches:[{}]}).relatedSearches,undefined);
  for(const target of ['River City, GA','River City GA','River City, Georgia','River City, Georgia, USA'])
    assert.equal(projectReport(geo,campaign.data.keywords,target).organic.rows.length,1);
  for(const target of ['','River City','River City, FL','Other City, GA']){
    const unavailable=projectReport(geo,campaign.data.keywords,target);
    assert.equal(unavailable.marketMismatch,true);assert.equal(unavailable.organic,undefined);
    assert.deepEqual(unavailable.baseline,report);
  }
  // A well-formed unselected keyword never leaves the project API.
  const otherOrganic={...organic.rows[0],term:'unselected query'};
  baselineResult={info,baseline:report,organic:{...organic,rows:[...organic.rows,otherOrganic]}};
  assert.deepEqual((await run()).value,{info,baseline:report,organic:normalizedOrganic});
  for(const change of [
    {source:'manual'}, {device:'mobile'}, {market:''}, {market:'x'.repeat(101)},
    {market:'River\nCity'}, {site:'https://other.example/'}, {day:'2026-02-29'},
    {rows:[organic.rows[0],{...organic.rows[0],term:'coastal guide'}]},
    {rows:Array(51).fill(organic.rows[0])}
  ]){
    baselineResult={info,baseline:report,organic:{...organic,...change}};
    assert.notEqual((await run()).statusCode,200,JSON.stringify(change));
  }
  for(const change of [
    {position:0},{position:21},{position:1},{position:2.5},
    {second:2},{second:21},{second:3},{title:'x'.repeat(201)}, {title:'bad\u202etext'},
    {top:['https://first.example','example.test','third.example','example.test','fifth.example']},
    {top:['127.0.0.1','example.test','third.example','example.test','fifth.example']},
    {top:['user@first.example','example.test','third.example','example.test','fifth.example']},
    {top:['FIRST.example','example.test','third.example','example.test','fifth.example']},
    {top:['host.localhost','example.test','third.example','example.test','fifth.example']},
    {top:['first.example','other.example','third.example','example.test','fifth.example']},
    {top:['first.example','example.test']},
    {history:[{day:'2026-12-02',position:1}]},
    {history:[{day:'2026-12-01',position:1},{day:'2026-11-30',position:2}]},
    {history:[{day:'2026-11-30',position:1},{day:'2026-11-30',position:2}]},
    {history:[{day:'2026-11-30',position:21}]},
    {history:Array(8).fill({day:'2026-11-30',position:1})}
  ]){
    baselineResult={info,baseline:report,organic:{...organic,rows:[{...organic.rows[0],...change}]}};
    assert.notEqual((await run()).statusCode,200,JSON.stringify(change));
  }
  const beyond={...organic.rows[0],position:8,second:12,top:['one.example','two.example','three.example','four.example','five.example']};
  baselineResult={info,baseline:report,organic:{...organic,rows:[beyond]}};
  assert.equal((await run()).statusCode,200);
  // A same-day independent cross-check remains separate from the primary rank.
  const crossCheck={source:'serpapi',day:organic.day,depth:8,position:null,
    top:['one.example','two.example','three.example','four.example','five.example']};
  baselineResult={info,baseline:report,organic:{...organic,rows:[{...organic.rows[0],crossCheck}]}};
  r=await run();assert.equal(r.statusCode,200);
  assert.deepEqual(r.value.organic.rows[0].crossCheck,crossCheck);
  const foundCheck={...crossCheck,position:2,top:['one.example','www.example.test','three.example','four.example','five.example']};
  baselineResult.organic.rows[0].crossCheck=foundCheck;
  assert.deepEqual((await run()).value.organic.rows[0].crossCheck,foundCheck);
  for(const change of [{source:'serpclean'},{day:'2026-12-01'},{day:'2026-02-29'},
    {depth:4},{depth:21},{position:9},{position:0},{position:2},
    {top:['one.example','example.test','three.example','four.example','five.example']},
    {top:['127.0.0.1','two.example','three.example','four.example','five.example']},
    {extra:'disallowed'}]){
    baselineResult.organic.rows[0].crossCheck={...crossCheck,...change};
    assert.notEqual((await run()).statusCode,200,JSON.stringify(change));
  }
  baselineResult={info,baseline:report,organic:{...organic,source:'serpapi',rows:[{...organic.rows[0],depth:20,crossCheck}]}};
  assert.notEqual((await run()).statusCode,200);
  // SerpApi snapshots state their search depth and can report no site match.
  const serpapi={...organic,source:'serpapi',update:{state:'checking',due:'2026-12-03'},rows:[{
    term:'coastal guide',position:null,title:'',second:null,depth:10,
    top:['one.example','two.example','three.example','four.example','five.example'],
    history:[{day:'2026-11-28',position:7,source:'serpclean'},
             {day:'2026-12-01',position:null,depth:10}]}]};
  baselineResult={info:{...info,status:'access-required'},baseline:null,organic:serpapi};
  r=await run();assert.equal(r.statusCode,200);
  assert.deepEqual(r.value.organic.rows[0].history,[{day:'2026-11-28',position:7,source:'serpclean'},
    {day:'2026-12-01',position:null,source:'serpapi',depth:10}]);
  assert.deepEqual(r.value.organic.update,serpapi.update);
  for(const state of ['current','checking','paused','unavailable','limited']){
    baselineResult.organic.update={state,due:'2026-12-03'};
    assert.equal((await run()).statusCode,200);
  }
  for(const change of [{depth:undefined},{depth:4},{depth:21},{position:11},
    {position:null,title:'not empty'},{position:null,second:8},
    {position:null,top:['one.example','example.test','three.example','four.example','five.example']},
    {position:9,second:11},{history:[{day:'2026-12-01',position:11,depth:10}]},
    {history:[{day:'2026-12-01',position:1,source:'manual'}]}]){
    baselineResult={info,baseline:report,organic:{...serpapi,rows:[{...serpapi.rows[0],...change}]}};
    assert.notEqual((await run()).statusCode,200,JSON.stringify(change));
  }
  for(const update of [{state:'wrong',due:'2026-12-03'},{state:'current',due:'2026-02-29'},
    {state:'current',due:'2026-12-03',extra:'no'}]){
    baselineResult={info,baseline:report,organic:{...serpapi,update}};
    assert.notEqual((await run()).statusCode,200);
  }
  baselineResult={info,baseline:report,organic:{...organic,rows:[{...organic.rows[0],position:null,title:'',second:null}]}};
  assert.notEqual((await run()).statusCode,200); // legacy source cannot invent a missing result
  baselineResult={info:null,baseline:null,organic};
  assert.notEqual((await run()).statusCode,200);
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
