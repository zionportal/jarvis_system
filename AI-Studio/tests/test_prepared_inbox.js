// The agent credential can write only ciphertext. Reading plaintext also requires
// the confirmed Supabase owner session, regardless of who submitted the page.
const assert=require('node:assert/strict');
const {randomBytes,createHash}=require('node:crypto');
const {deflateSync}=require('node:zlib');
const handler=require('../api/workspace');
const relay=require('../api/_lib/relay');
const key=randomBytes(32);
const url='https://fixture.supabase.co';
Object.assign(process.env,{AI_STUDIO_BRIDGE_KEY:key.toString('base64'),AI_STUDIO_OWNER_EMAIL:'owner@example.test',
  SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SECRET_KEY:'sb_secret_fixture'});
const now=Date.now(), label='inbox/page/v1';
const rows=[{id:'m1',unread:true,bucket:'reply',text:'Private fixture',name:'Sender'}];
const snapshot={ids:['m1'],rows,next:'',cursor:'123'};
const seal=(page,revision=now)=>relay.seal(key,label,{revision,data:deflateSync(JSON.stringify(page)).toString('base64')});
let stored={checked:0,revision:0,box:''}, accesses=0, role='super_admin',reads=0;
const queries=[];
global.fetch=async (path,init)=>{
  const {headers}=init;
  if(path===url+'/auth/v1/user'){
    assert.equal(headers.Authorization,'Bearer test');
    return Response.json({id:'owner',email:'owner@example.test',email_confirmed_at:'yes',app_metadata:{ai_studio_role:role}});
  }
  assert(path.startsWith(url+'/rest/v1/ai_studio_inbox?'));
  const q=new URL(path).searchParams;
  assert.equal(q.get('singleton'),'eq.true');
  accesses++;
  if(init.method==='PATCH'){
    assert.equal(headers.apikey,process.env.SUPABASE_SECRET_KEY);
    const patch=JSON.parse(init.body);
    assert.deepEqual(Object.keys(patch).sort(),patch.box===undefined?['checked']:['box','checked','revision']);
    assert(!init.body.includes('Private fixture'));
    assert.equal(q.get('checked'),'lt.'+patch.checked);
    if(stored.checked>=patch.checked||q.has('revision')&&q.get('revision')!=='eq.'+stored.revision)
      return Response.json([]);
    Object.assign(stored,patch);
  }else if(headers.apikey!==process.env.SUPABASE_SECRET_KEY){
    reads++;
    assert.equal(headers.Authorization,'Bearer test');
    assert.equal(headers.apikey,process.env.SUPABASE_PUBLISHABLE_KEY);
    if(stored.checked<Number(q.get('checked').slice(4))||!stored.revision||
        q.get('revision').startsWith('eq.')&&q.get('revision')!=='eq.'+stored.revision)return Response.json([]);
  }
  return Response.json([Object.fromEntries(q.get('select').split(',').map(k=>[k,stored[k]]))]);
};
relay.call=async ({payload})=>{queries.push(JSON.parse(payload));return {ids:['live']};};
function sync(op,checked,revision=0,box=''){
  const hash=createHash('sha256').update(box).digest('hex');
  const proof=relay.derive(key,'inbox/v1/'+[op,checked,revision,hash].join('/')).toString('hex');
  return {action:'jupiter-inbox',op,revision,checked,box,proof};
}
async function post(body,authorization=''){
  const res={setHeader(k,v){if(k==='Cache-Control')assert.equal(v,'no-store');},
    status(code){this.code=code;return this;},json(value){this.value=value;}};
  await handler({method:'POST',body,headers:{host:'studio.test',origin:'https://studio.test',authorization}},res);
  assert(!JSON.stringify(res.value).includes('sb_secret_'));
  return res;
}
(async()=>{
  const list={action:'jupiter-remote',service:'unread-list',account:'workspace',query:'{}',prepared:0};
  const owner=body=>post({...list,...body},'Bearer test');
  const save=sync('save',now,now,seal(snapshot));
  for(const attempt of [{...save,box:save.box+'x'},{...save,proof:'a'.repeat(64)},sync('clear',now-91000),
      sync('drop',now),{...save,checked:now+3},{...save,op:'resume'}])
    assert.equal((await post(attempt)).code,403);
  assert.equal((await post(list)).code,401);
  role='member';
  assert.equal((await owner({})).code,401);
  role='super_admin';
  assert.equal((await owner({account:'creator'})).code,400);
  assert.equal(accesses,0);
  assert.deepEqual((await post(save)).value,{checked:now});
  assert.equal((await post(save)).code,409);
  assert.equal((await post(sync('touch',now+1,now-5))).code,409);
  assert.equal((await post(sync('touch',now+2,now))).code,200);
  assert.deepEqual((await post(sync('resume',now))).value,{checked:now+2,revision:now,box:save.box});
  assert.deepEqual((await owner({})).value,{ids:['m1'],next:'',prepared:rows,checked:now+2,revision:now});
  assert.deepEqual((await owner({prepared:now})).value,{unchanged:true,checked:now+2,revision:now});
  assert.equal(reads,2);
  assert.equal(queries.length,0);
  for(const data of [{query:'{"page":"2"}'},{query:'{"filters":{"from":"A"}}'},{prepared:undefined}])
    assert.deepEqual((await owner(data)).value.ids,['live']);
  assert.equal(reads,2);
  for(const bad of ['bad',seal(snapshot,now-1),seal({...snapshot,rows:[{...rows[0],unread:false}]}),
      seal({...snapshot,rows:[{...rows[0],text:'x'.repeat(2000000)}]})]){
    stored.box=bad;
    assert.deepEqual((await owner({})).value.ids,['live']);
  }
  stored.box=save.box;
  stored.checked=now-200000;
  assert.deepEqual((await owner({})).value.ids,['live']);
  assert.equal((await post(sync('clear',now+4))).code,200);
  assert.equal(stored.box,'');
  assert.deepEqual((await owner({})).value.ids,['live']);
  console.log('PASS encrypted publication, owner isolation, replay, heartbeats, expiry and live fallback');
})().catch(error=>{console.error(error);process.exitCode=1;});
