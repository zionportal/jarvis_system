const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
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
  assert.equal(query.get('select')?.startsWith('id,kind,title,body,url,done,revision,position,created_at'),true);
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
  console.log('PASS Cabinet owner isolation, fixed actions, idempotent create, optimistic updates and stale-write conflicts');
})().catch(error=>{console.error(error);process.exitCode=1;});
