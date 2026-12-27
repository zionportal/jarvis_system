const assert=require('node:assert/strict');
const {randomUUID,createHmac}=require('node:crypto');
const relay=require('../api/_lib/relay');
const handler=require('../api/workspace');

const root='https://fixture.supabase.co';
const ownerId='11111111-1111-4111-8111-111111111111';
const otherId='22222222-2222-4222-8222-222222222222';
const folderId='33333333-3333-4333-8333-333333333333';
const foreignFolder='44444444-4444-4444-8444-444444444444';
Object.assign(process.env,{AI_STUDIO_OWNER_EMAIL:'owner@example.test',SUPABASE_URL:root,
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SECRET_KEY:'sb_secret_fixture'});

let identity={id:ownerId,email:'owner@example.test',email_confirmed_at:'verified',app_metadata:{ai_studio_role:'super_admin'}};
const folders=[{id:folderId,owner_id:ownerId,cabinet:'client-fixture',title:'Campaign',summary:'Synthetic fixture'}];
const items=[{id:'55555555-5555-4555-8555-555555555555',owner_id:ownerId,folder_id:folderId,
  kind:'task',title:'Review draft',body:'Check the fixture draft.',url:'',done:false,revision:1,position:20,
  created_at:'2026-01-01T00:00:00.000Z'}];
const calls=[];
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
global.fetch=async(url,init={})=>{
  calls.push({url,init});
  if(url===root+'/auth/v1/user'){
    assert.equal(init.headers.Authorization,'Bearer fixture-session');
    return response(identity);
  }
  assert(url.startsWith(root+'/rest/v1/'));
  assert.equal(init.headers.apikey,'sb_publishable_fixture');
  assert.equal(init.headers.Authorization,'Bearer fixture-session');
  assert.notEqual(init.headers.apikey,process.env.SUPABASE_SECRET_KEY);
  const parsed=new URL(url),table=parsed.pathname.split('/').at(-1),query=parsed.searchParams;
  assert.equal(init.redirect,'error');
  if(table==='ai_studio_cabinet_folders'){
    assert.equal(init.method||'GET','GET');
    if(query.has('id')){
      assert.equal(query.get('select'),'id');
      assert.equal(query.get('limit'),'1');
      const folder=folders.find(row=>row.id===query.get('id').slice(3)&&row.owner_id===identity.id);
      return response(folder?[{id:folder.id}]:[]);
    }
    assert.equal(query.get('select'),'id,cabinet,title,summary');
    assert.equal(query.get('order'),'cabinet.asc,title.asc');
    return response(folders.filter(row=>row.owner_id===identity.id)
      .map(({id,cabinet,title,summary})=>({id,cabinet,title,summary})));
  }
  assert.equal(table,'ai_studio_cabinet_items');
  if(init.method==='POST'){
    const row=JSON.parse(init.body);
    // The link URL is database-managed. The runtime has no INSERT privilege on it.
    assert.deepEqual(Object.keys(row).sort(),['body','done','folder_id','id','kind','owner_id','position','revision','title']);
    assert.equal(row.owner_id,identity.id);
    if(row.owner_id!==ownerId||row.folder_id!==folderId)return response({message:'policy or FK'},403);
    if(items.some(item=>item.id===row.id))return response({message:'duplicate id'},409);
    const created={...row,url:'',created_at:'2026-01-01T00:00:01.000Z'};
    items.push(created);
    return response([project(created,query.get('select'))]);
  }
  if(init.method==='PATCH'){
    const row=items.find(item=>item.owner_id===identity.id&&item.id===query.get('id').slice(3)&&
      item.folder_id===query.get('folder_id').slice(3)&&item.kind===query.get('kind').slice(3)&&
      item.revision===Number(query.get('revision').slice(3)));
    if(!row)return response([]);
    const patch=JSON.parse(init.body);
    assert.equal(patch.revision,row.revision+1);
    if(row.kind==='task')assert.deepEqual(Object.keys(patch).sort(),['done','revision']);
    if(row.kind==='note')assert.deepEqual(Object.keys(patch).sort(),['body','revision','title']);
    Object.assign(row,patch);
    return response([project(row,query.get('select'))]);
  }
  assert.equal(init.method||'GET','GET');
  if(query.get('select')?.includes('saved_at')){
    assert.equal(query.get('select'),'kind,title,url,done,position,revision,created_at,saved_at');
    assert(!query.has('id')&&query.has('folder_id'));
  }else assert.equal(query.get('select')?.startsWith('id,kind,title,body,url,done,revision,position,created_at'),true);
  const own=items.filter(row=>row.owner_id===identity.id);
  if(query.has('id')){
    const row=own.find(item=>item.id===query.get('id').slice(3));
    return response(row?[project(row,query.get('select'))]:[]);
  }
  assert.equal(query.get('order'),'position.asc,created_at.asc,id.asc');
  return response(own.filter(item=>item.folder_id===query.get('folder_id').slice(3))
    .sort((a,b)=>a.position-b.position||a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id))
    .map(item=>project(item,query.get('select'))));
};
function project(row,select){return Object.fromEntries(select.split(',').map(key=>[key,row[key]]));}
function makeResponse(){return {headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.statusCode=code;return this;},json(value){this.value=value;return this;}};}
async function post(body,authorization='Bearer fixture-session',origin='https://studio.test'){
  const res=makeResponse();
  await handler({method:'POST',headers:{host:'studio.test',origin,authorization},body},res);
  assert.equal(res.headers['Cache-Control'],'no-store');
  assert(!JSON.stringify(res.value).includes('sb_secret_fixture'));
  return res;
}
function dbCalls(){return calls.filter(call=>call.url.includes('/rest/v1/'));}

async function testCabinetFiles(){
  const priorKey=process.env.AI_STUDIO_BRIDGE_KEY, priorCall=relay.call;
  const snapshot=items.slice(), priorIdentity=identity;
  const key=Buffer.alloc(32,42), rootId='synthetic_ROOT-123';
  const files={folders:[[rootId,'Demo',-1]],types:[],files:[],partial:false,checkedAt:1761234567};
  const tickets=[];
  let relayResult=files, shouldThrow=false;
  const approved={id:randomUUID(),owner_id:ownerId,folder_id:folderId,kind:'link',title:'Project folder',body:'',
    url:'https://drive.google.com/drive/folders/'+rootId,done:false,revision:1,position:10,
    created_at:'2026-01-01T00:00:00.000Z'};
  try {
    process.env.AI_STUDIO_BRIDGE_KEY=key.toString('base64');
    relay.call=async ticket=>{tickets.push(ticket);if(shouldThrow)throw Error('synthetic offline');return relayResult;};
    const action={action:'cabinet-files',folderId};
    assert.equal((await post(action,'')).statusCode,401);
    identity={...priorIdentity,app_metadata:{ai_studio_role:'member'}};
    assert.equal((await post(action)).statusCode,401);
    identity=priorIdentity;
    for(const extra of [{url:approved.url},{root:rootId},{profile:'local'},{account:'local'},{query:rootId}])
      assert.equal((await post({...action,...extra})).statusCode,400);
    assert.equal((await post({...action,folderId:'not-a-uuid'})).statusCode,400);
    assert.equal((await post({...action,folderId:foreignFolder})).statusCode,404);
    assert.equal((await post(action)).statusCode,404); // no approved root
    assert.equal(tickets.length,0);

    items.push(approved);
    const before=Math.floor(Date.now()/1000);
    const result=await post(action);
    const after=Math.floor(Date.now()/1000);
    assert.equal(result.statusCode,200);
    assert.deepEqual(result.value,files);
    assert.equal(tickets.length,1);
    const ticket=tickets[0], payload=JSON.parse(ticket.payload);
    assert.equal(ticket.signature,createHmac('sha256',key).update(ticket.payload).digest('hex'));
    assert.equal(payload.service,'cabinet-index');
    assert.equal(payload.account,'local');
    assert.equal(payload.query,rootId);
    assert(payload.expires>=before+45 && payload.expires<=after+45);
    assert.match(payload.nonce,/^[0-9a-f-]{36}$/i);

    for(const branch of [rootId,approved.id,randomUUID(),null,{}])
      assert.equal((await post({...action,branch})).statusCode,400);
    assert.equal(tickets.length,1);
    const child='synthetic_CHILD-123',branch=randomUUID();
    items.push({...approved,id:branch,title:'Office',url:'https://drive.google.com/drive/folders/'+child});
    assert.equal((await post({...action,branch})).statusCode,503); // parent result cannot pass as the branch
    relayResult={...files,folders:[[child,'Office',-1]]};
    assert.equal((await post({...action,branch})).statusCode,200);
    assert.equal(JSON.parse(tickets.at(-1).payload).query,rootId+'/'+child);
    items.pop();
    relayResult=files;

    const leads={action:'opportunity-leads'},checked=Math.floor(Date.now()/1000);
    assert.equal((await post(leads,'')).statusCode,401);
    assert.equal((await post({...leads,query:'other'})).statusCode,400);
    const listing={title:'Research brief',at:checked,url:'https://www.upwork.com/freelance-jobs/apply/Demo_~123456789123/'};
    relayResult={checked,internal:true,rows:[{...listing,private:'hidden'},{...listing,at:checked-172800},
      {...listing,url:'https://www.upwork.com.example.org/path'},{...listing,title:'<tag>'}]};
    assert.deepEqual((await post(leads)).value,{checked,rows:[listing]});
    const scout=JSON.parse(tickets.at(-1).payload);
    assert.equal(scout.service,'opportunity-leads');
    assert.equal(scout.query,'upwork');
    relayResult={checked:checked-86400,rows:[]};
    assert.equal((await post(leads)).statusCode,503);
    relayResult=files;
    const count=tickets.length;
    for(const api of ['jupiter-read','jupiter-remote']) {
      const denied=await post({action:api,service:'cabinet-index',account:'local',query:rootId});
      assert.equal(denied.statusCode,400);
      assert.equal(tickets.length,count);
      assert.equal(denied.value.payload,undefined);
    }
    for(const url of [
      'http://drive.google.com/drive/folders/'+rootId,
      'https://drive.google.com.example.org/drive/folders/'+rootId,
      'https://user@drive.google.com/drive/folders/'+rootId,
      'https://drive.google.com/drive/folders/short',
      'https://drive.google.com/drive/folders/'+('x'.repeat(129)),
      'https://drive.google.com/drive/folders/'+rootId+'/extra',
      'https://drive.google.com/drive/folders/'+rootId+'?redirect=other',
      'https://drive.google.com/drive/folders/'+rootId+'#fragment'
    ]) {
      approved.url=url;
      assert.equal((await post(action)).statusCode,404,url);
    }
    approved.url='https://drive.google.com/drive/folders/'+rootId;
    items.push({...approved,id:randomUUID()});
    assert.equal((await post(action)).statusCode,404); // ambiguous root
    items.pop();
    assert.equal(tickets.length,count);

    relayResult={error:'synthetic failure'};
    const failed=await post(action);
    assert.notEqual(failed.statusCode,200);
    assert(!('files' in failed.value));
    shouldThrow=true;
    const offline=await post(action);
    assert.notEqual(offline.statusCode,200);
    assert(!('files' in offline.value));
  } finally {
    items.splice(0,items.length,...snapshot);
    identity=priorIdentity;
    relay.call=priorCall;
    if(priorKey===undefined)delete process.env.AI_STUDIO_BRIDGE_KEY;
    else process.env.AI_STUDIO_BRIDGE_KEY=priorKey;
  }
}

(async()=>{
  let res=await post({action:'cabinet-list'},'');
  assert.equal(res.statusCode,401);assert.equal(dbCalls().length,0);
  identity={id:otherId,email:'other@example.test',email_confirmed_at:'verified',app_metadata:{ai_studio_role:'super_admin'}};
  assert.equal((await post({action:'cabinet-list'})).statusCode,401);assert.equal(dbCalls().length,0);
  identity={id:ownerId,email:'owner@example.test',email_confirmed_at:'verified',app_metadata:{ai_studio_role:'member'}};
  assert.equal((await post({action:'cabinet-list'})).statusCode,401);assert.equal(dbCalls().length,0);
  identity={id:ownerId,email:'owner@example.test',email_confirmed_at:'verified',app_metadata:{ai_studio_role:'super_admin'}};

  res=await post({action:'cabinet-list'});
  assert.equal(res.statusCode,200);assert.deepEqual(res.value,{folders:[{id:folderId,cabinet:'client-fixture',title:'Campaign',summary:'Synthetic fixture'}]});
  res=await post({action:'cabinet-open',folderId});
  assert.equal(res.statusCode,200);assert.deepEqual(res.value.items.map(item=>item.title),['Review draft']);
  const openCall=dbCalls().at(-1).url;
  assert(openCall.includes('folder_id=eq.'+folderId));
  assert.equal(new URL(openCall).searchParams.get('order'),'position.asc,created_at.asc,id.asc');
  const day={action:'cabinet-open',folderId,overview:true};
  assert.equal((await post(day,'')).statusCode,401);
  assert.equal((await post({...day,folderId:foreignFolder})).statusCode,404);
  assert.equal((await post({...day,owner_id:otherId})).statusCode,400);
  assert.equal((await post({...day,action:'cabinet-files'})).statusCode,400);
  const overview=await post(day);
  assert.equal(overview.statusCode,200);
  assert.equal(overview.value.linked,false);
  assert.equal(overview.value.items[0].title,'Review draft');
  assert(!('body' in overview.value.items[0])&&!('url' in overview.value.items[0]));
  assert(!new URL(dbCalls().at(-1).url).searchParams.get('select').includes('body'));

  // Missing and unowned folders have the same response and never reach item reads.
  const missing=await post({action:'cabinet-open',folderId:foreignFolder});
  const unknown=await post({action:'cabinet-open',folderId:'66666666-6666-4666-8666-666666666666'});
  assert.equal(missing.statusCode,404);assert.deepEqual(missing.value,unknown.value);
  assert.equal(dbCalls().at(-1).url.includes('/ai_studio_cabinet_items?'),false);

  // A malformed row from storage never turns into a non-HTTPS browser link.
  items.push({id:'77777777-7777-4777-8777-777777777777',owner_id:ownerId,folder_id:folderId,
    kind:'link',title:'Unsafe legacy reference',body:'',url:'https://user:secret@example.test/x',
    done:false,revision:1,position:30,created_at:'2026-01-01T00:00:02.000Z'});
  res=await post({action:'cabinet-open',folderId});
  assert.equal(res.value.items.find(item=>item.kind==='link').url,'');
  const noteId=randomUUID();
  const note={action:'cabinet-add',folderId,id:noteId,kind:'note',title:'  Call notes  ',body:'Keep this in the private folder.'};
  res=await post(note);
  assert.equal(res.statusCode,200);assert.equal(res.value.item.title,'Call notes');
  assert.equal(res.value.item.owner_id,undefined);
  assert.equal(res.value.item.revision,1);
  const firstPost=dbCalls().at(-1);
  assert.equal(firstPost.init.headers.Prefer,'return=representation');
  assert.equal(JSON.parse(firstPost.init.body).owner_id,ownerId);
  res=await post(note);
  assert.equal(res.statusCode,200);assert.equal(res.value.item.id,noteId);
  assert.equal(items.filter(item=>item.id===noteId).length,1);
  assert.equal((await post({...note,title:'Different payload'})).statusCode,409);

  const taskId=randomUUID();
  res=await post({action:'cabinet-add',folderId,id:taskId,kind:'task',title:'Confirm edit',body:''});
  assert.equal(res.statusCode,200);assert.equal(res.value.item.done,false);
  const writeCount=dbCalls().filter(call=>call.init.method==='POST').length;
  for(const bad of [
    {...note,kind:'link'}, {...note,owner_id:ownerId},
    {...note,title:' '.repeat(161)}, {...note,body:'x'.repeat(10001)}, {...note,body:'bad\0text'},
    {action:'cabinet-add',folderId,id:'bad-id',kind:'task',title:'No',body:''}
  ]) assert.equal((await post(bad)).statusCode,400);
  assert.equal(dbCalls().filter(call=>call.init.method==='POST').length,writeCount);
  assert.equal((await post({...note,folderId:foreignFolder})).statusCode,409);

  const updatedNote=await post({action:'cabinet-update',folderId,id:noteId,revision:1,title:'Call notes updated',body:'Edited text.'});
  assert.equal(updatedNote.statusCode,200);assert.equal(updatedNote.value.item.revision,2);
  assert.equal(updatedNote.value.item.title,'Call notes updated');
  const updatedTask=await post({action:'cabinet-update',folderId,id:taskId,revision:1,done:true});
  assert.equal(updatedTask.statusCode,200);assert.equal(updatedTask.value.item.done,true);
  assert.equal(updatedTask.value.item.revision,2);
  assert.equal((await post({action:'cabinet-update',folderId,id:taskId,revision:1,done:false})).statusCode,409);
  assert.equal((await post({action:'cabinet-update',folderId,id:taskId,revision:2,done:true,title:'Forbidden'})).statusCode,400);
  assert.equal((await post({action:'cabinet-update',folderId:foreignFolder,id:taskId,revision:2,done:false})).statusCode,409);
  assert.equal((await post({action:'cabinet-open',folderId,extra:'reject'})).statusCode,400);
  assert.equal((await post({action:'cabinet-delete',id:taskId})).statusCode,400);

  const updateCalls=dbCalls().filter(call=>call.init.method==='PATCH');
  assert(updateCalls.every(call=>call.url.includes('owner_id=eq.'+ownerId)));
  assert(updateCalls.every(call=>call.url.includes('revision=eq.')));
  assert(updateCalls.every(call=>call.init.headers.Prefer==='return=representation'));
  await testCabinetFiles();
  console.log('PASS Cabinet owner isolation, fixed actions, idempotent create, optimistic updates and stale-write conflicts');
})().catch(error=>{console.error(error);process.exitCode=1;});
