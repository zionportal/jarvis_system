const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const handler=require('../api/workspace');
const root='https://fixture.supabase.co', owner='11111111-1111-4111-8111-111111111111';
const folder='33333333-3333-4333-8333-333333333333', wrong='44444444-4444-4444-8444-444444444444';
Object.assign(process.env,{AI_STUDIO_OWNER_EMAIL:'owner@example.test',SUPABASE_URL:root,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'});
let identity={id:owner,email:'owner@example.test',email_confirmed_at:'verified',app_metadata:{ai_studio_role:'super_admin'}};
const rows=[], calls=[];
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
global.fetch=async(url,init={})=>{
 calls.push({url,init});
 if(url===root+'/auth/v1/user')return response(identity);
 assert(url.startsWith(root+'/rest/v1/'));
 assert.equal(init.headers.Authorization,'Bearer fixture-session');
 assert.equal(init.headers.apikey,'sb_publishable_fixture');
 assert.equal(init.redirect,'error');
 const u=new URL(url),p=u.searchParams,table=u.pathname.split('/').at(-1);
 if(table==='ai_studio_cabinet_folders')return response(p.get('id')==='eq.'+folder&&p.get('owner_id')==='eq.'+owner?[{id:folder}]:[]);
 assert.equal(table,'ai_studio_campaigns');
 const projection=row=>Object.fromEntries(p.get('select').split(',').map(k=>[k,row[k]]));
 if(init.method==='POST'){
   const row=JSON.parse(init.body);
   if(rows.some(x=>x.id===row.id||x.folder_id===row.folder_id&&x.title===row.title))return response({},409);
   rows.push(row);return response([projection(row)]);
 }
 if(init.method==='PATCH'){
   const row=rows.find(x=>['id','folder_id','owner_id','title','revision'].every(k=>p.get(k)==='eq.'+x[k]));
   if(!row)return response([]);
   Object.assign(row,JSON.parse(init.body));return response([projection(row)]);
 }
 return response(rows.filter(x=>x.owner_id===owner&&(!p.has('id')||p.get('id')==='eq.'+x.id)&&
   (!p.has('folder_id')||p.get('folder_id')==='eq.'+x.folder_id)).map(projection));
};
function res(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(v){this.value=v;return this}};}
async function post(body,auth='Bearer fixture-session'){
 const r=res();await handler({method:'POST',headers:{host:'studio.test',origin:'https://studio.test',authorization:auth},body},r);
 assert.equal(r.headers['Cache-Control'],'no-store');return r;
}
const data=()=>({market:'River City',keywords:[{term:'Example',ranks:[{day:'2026-02-28',position:12}],angles:[{question:'What next?',note:'',assets:{video:{title:'Example',body:'Copy',status:'draft',day:'',refs:['file_1234567'],style:0}}}]}]});
(async()=>{
 const id=randomUUID(), request={action:'campaign-save',folderId:folder,id,title:'Example',revision:0,data:data()};
 assert.equal((await post({action:'campaign-list',folderId:folder},'')).statusCode,401);
 identity={...identity,id:wrong,email:'other@example.test'};
 assert.equal((await post({action:'campaign-list',folderId:folder})).statusCode,401);
 identity={...identity,id:owner,email:'owner@example.test'};
 identity={...identity,app_metadata:{ai_studio_role:'member'}};
 assert.equal((await post({action:'campaign-list',folderId:folder})).statusCode,401);
 identity={...identity,app_metadata:{ai_studio_role:'super_admin'}};
 assert.equal((await post({...request,folderId:wrong})).statusCode,404);
 let r=await post(request);assert.equal(r.statusCode,200);assert.equal(r.value.campaign.revision,1);
 assert.equal((await post(request)).statusCode,200);assert.equal(rows.length,1);
 assert.equal((await post({...request,data:{...data(),market:'Changed'}})).statusCode,409);
 assert.equal((await post({...request,id:randomUUID()})).statusCode,409);
 r=await post({action:'campaign-list',folderId:folder});assert.equal(r.statusCode,200);assert.equal(r.value.campaigns.length,1);
  const day={action:'campaign-list',folderId:folder,overview:true};
  assert.equal((await post(day,'')).statusCode,401);
  assert.equal((await post({...day,folderId:wrong})).statusCode,404);
  assert.equal((await post({...day,overview:'true'})).statusCode,400);
  assert.equal((await post({...request,overview:true})).statusCode,400);
  rows[0].saved_at='2026-12-27T04:30:00Z';
  const daySnapshot=await post(day);
  assert.equal(daySnapshot.statusCode,200);
  const saved=daySnapshot.value.campaigns[0];
  assert.equal(saved.saved_at,rows[0].saved_at);
  assert.equal(saved.id,id);
  assert.equal(saved.data.keywords[0].angles[0].assets.video.status,'draft');
  assert(!/"(?:note|body|refs|url|question|ranks|detail)":/.test(JSON.stringify(saved)));
 r=await post({...request,revision:1,data:{...data(),market:'Updated'}});assert.equal(r.statusCode,200);assert.equal(r.value.campaign.revision,2);
 assert.equal((await post({...request,revision:1,data:{...data(),market:'Updated'}})).statusCode,200); // retry after lost response
 assert.equal(rows[0].revision,2);
 assert.equal((await post({...request,revision:1})).statusCode,409);
 assert.equal((await post({...request,revision:2,title:'Different'})).statusCode,409);
 assert.equal((await post({...request,revision:2,folderId:wrong})).statusCode,404);
 const bad=[];
 const add=fn=>{const d=data();fn(d);bad.push(d)};
 add(d=>d.market='x'.repeat(81));
 add(d=>d.keywords=Array.from({length:51},(_,i)=>({...structuredClone(d.keywords[0]),term:'term '+i})));
 add(d=>d.keywords[0].ranks=Array.from({length:91},()=>({day:'2026-01-01',position:1})));
 add(d=>d.keywords[0].angles=Array.from({length:13},(_,i)=>({question:'question '+i,note:'',assets:{}})));
 add(d=>d.keywords[0].angles[0].assets.video.refs=Array(21).fill('file_1234567'));
 add(d=>d.keywords=[]);add(d=>d.keywords.push(structuredClone(d.keywords[0])));
 add(d=>d.keywords[0].angles.push(structuredClone(d.keywords[0].angles[0])));
 add(d=>d.keywords[0].ranks.push({...d.keywords[0].ranks[0]}));
 add(d=>d.keywords[0].ranks[0].day='2026-02-30');add(d=>d.keywords[0].ranks[0].position=0);
 add(d=>d.keywords[0].angles[0].assets.video.refs=['../bad']);
 add(d=>d.keywords[0].angles[0].assets.video.refs=['file_1234567','file_1234567']);
 add(d=>d.keywords=Array.from({length:40},(_,i)=>({term:'term '+i,ranks:[],angles:[{question:'Question',note:'',assets:{video:{title:'t',body:'x'.repeat(9000),status:'draft',day:'',refs:[],style:0}}}]})));
 add(d=>d.keywords[0].angles[0].assets.video.status='published');
 add(d=>d.keywords[0].angles[0].assets.video.body='x'.repeat(10001));
 add(d=>d.keywords[0].angles[0].assets.video.style=3);
 add(d=>d.keywords[0].angles[0].assets.extra={});add(d=>d.extra='no');
 for(const d of bad)assert.equal((await post({...request,id:randomUUID(),data:d})).statusCode,400);
 assert.equal((await post({...request,owner_id:owner})).statusCode,400);
 assert.equal(rows.length,1);
 const snapshot=rows[0].data;
 rows[0].data={market:'bad',keywords:[]};
 r=await post({action:'campaign-list',folderId:folder});
 assert.equal(r.statusCode,503);assert.equal(r.value.campaigns,undefined);
 rows[0].data=snapshot;
 assert.equal((await post({action:'campaign-list',folderId:folder})).statusCode,200);
 const metrics=require('../campaign-metrics');
 const tracked={...data(),tracking:metrics.record(data(),{term:'Example',channel:'youtube',title:'Synthetic',
   url:'https://youtu.be/abcdefghijk',day:'2026-12-25',views:'0',clicks:'',responses:'3'})};
 tracked.tracking=metrics.record(tracked,{term:'Example',channel:'video',title:'Episode two',
   url:'https://www.youtube.com/shorts/ZYXWVUTSRQP',day:'2026-12-25',views:'',clicks:'',responses:''},true);
 r=await post({...request,revision:2,data:tracked});assert.equal(r.statusCode,200);
 assert.deepEqual(r.value.campaign.data.tracking,tracked.tracking);
 r=await post({action:'campaign-list',folderId:folder});assert.deepEqual(r.value.campaigns[0].data.tracking,tracked.tracking);
 const invalid=structuredClone(tracked);invalid.tracking[0].term='Untracked';
 assert.equal((await post({...request,revision:3,data:invalid})).statusCode,400);
 assert.equal((await post({...request,revision:2,data:tracked})).statusCode,200); // retry only
 assert.equal((await post({...request,revision:2,data:data()})).statusCode,409);
 const relay=require('../api/_lib/relay'), previousRelay=relay.call;
 process.env.AI_STUDIO_BRIDGE_KEY=Buffer.alloc(32,7).toString('base64');
 const videosRequest={action:'campaign-videos',folderId:folder,id,revision:3,ids:['abcdefghijk','ZYXWVUTSRQP']};
 let seenTicket;
 relay.call=async ticket=>{seenTicket=ticket;return {videos:[{id:'abcdefghijk',title:'Public video',views:0,responses:null}]};};
 try{
   assert.equal((await post(videosRequest,'')).statusCode,401);
   for(const invalid of [{...videosRequest,ids:[]},{...videosRequest,ids:['short']},
     {...videosRequest,ids:['abcdefghijk','abcdefghijk']},{...videosRequest,ids:Array(25).fill('abcdefghijk')},
     {...videosRequest,ids:['abcdefghijk'],url:'https://example.com/'},
     {...videosRequest,folderId:'invalid'}])assert.equal((await post(invalid)).statusCode,400);
   assert.equal((await post({...videosRequest,revision:2})).statusCode,409);
   assert.equal((await post({...videosRequest,folderId:wrong})).statusCode,404);
   assert.equal((await post({...videosRequest,ids:['unlinkedABC']})).statusCode,400);
   assert.equal((await post({...videosRequest,ids:['abcdefghijk','unlinkedABC']})).statusCode,400);
   assert.equal((await post({...videosRequest,preview:true})).statusCode,400);
   assert.equal((await post({...videosRequest,preview:'true'})).statusCode,400);
   assert.equal(seenTicket,undefined);
   assert.equal((await post({...videosRequest,ids:['abcdefghijk'],preview:true})).statusCode,200);
   r=await post(videosRequest);assert.equal(r.statusCode,200);
   assert.deepEqual(r.value,{videos:[{id:'abcdefghijk',title:'Public video',views:0,responses:null}]});
   const payload=JSON.parse(seenTicket.payload);
   assert.equal(payload.service,'campaign-videos');assert.equal(payload.account,'workspace');
   assert.equal(payload.query,'abcdefghijk,ZYXWVUTSRQP');
   assert.equal(seenTicket.signature,require('node:crypto').createHmac('sha256',Buffer.alloc(32,7)).update(seenTicket.payload).digest('hex'));
   for(const bad of [{videos:[{id:'otherABC123',title:'Other',views:1,responses:0}]},
     {videos:[{id:'abcdefghijk',title:'Public',views:-1,responses:null}]},
     {videos:[{id:'abcdefghijk',title:'Public',views:'3',responses:null}]},
     {videos:[{id:'abcdefghijk',title:'Public',views:1,responses:null,private:true}]},
     {videos:[{id:'abcdefghijk',title:'Public',views:1,responses:0},{id:'abcdefghijk',title:'Public',views:1,responses:0}]}]){
     relay.call=async()=>bad;assert.notEqual((await post(videosRequest)).statusCode,200);
   }
   relay.call=async()=>{throw Error('offline')};assert.notEqual((await post(videosRequest)).statusCode,200);
 }finally{relay.call=previousRelay;delete process.env.AI_STUDIO_BRIDGE_KEY;}
 const plan={source:'serpclean',observed:'2026-12-26',position:4,
   steps:Array.from({length:6},(_,i)=>({title:'Step '+i,detail:'Review the landing page',day:'2027-01-02',done:false}))};
 const planned=structuredClone(tracked);
 for(const bad of [null,{...plan,position:2},{...plan,source:'guess'},{...plan,observed:'2026-02-29'},
     {...plan,steps:plan.steps.slice(1)},...['done','detail','day','external'].map(k=>
       ({...plan,steps:[{...plan.steps[0],[k]:k==='detail'?'x'.repeat(1201):'invalid'},...plan.steps.slice(1)]}))]){
   planned.keywords[0].rankPlan=bad;
   assert.equal((await post({...request,revision:3,data:planned})).statusCode,400);
 }
 planned.keywords[0].rankPlan=plan;
 assert.equal((await post({...request,revision:3,data:planned})).statusCode,200);
 assert.equal((await post({...request,revision:3,data:planned})).statusCode,200);
 assert.equal((await post({...request,revision:3,data:tracked})).statusCode,409);
 r=await post({action:'campaign-list',folderId:folder});
 assert.deepEqual(r.value.campaigns[0].data,planned);
 console.log('PASS campaign videos owner and signed read');
 console.log('PASS campaign validation, owner access, creation retry, folder isolation and revision conflicts');
})().catch(e=>{console.error(e);process.exitCode=1});
