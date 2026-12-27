// Signed laptop -> encrypted connector -> display-only reader bounds and separation.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const workspace=require('../api/workspace');
const display=require('../api/display');
const relay=require('../api/_lib/relay');
process.env.AI_STUDIO_BRIDGE_KEY=crypto.randomBytes(32).toString('base64');
process.env.AI_STUDIO_OWNER_EMAIL='owner@example.test';
process.env.SUPABASE_URL='https://fixture.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';
global.fetch=async()=>Response.json({email:'owner@example.test',id:'owner',email_confirmed_at:'yes',app_metadata:{ai_studio_role:'super_admin'}});
let calls=0,expected,host,viewer,signals=0,seen={tv:'available',tablet:'offline'};
const frame={kind:'calendar',title:'Calendar',subtitle:'Today',sections:[{title:'Test only',lines:['Example']}]};
relay.call=async ({payload,signature})=>{
  calls++;
  const data=JSON.parse(payload),m=JSON.parse(data.query);
  assert.equal(signature,crypto.createHmac('sha256',relay.secret()).update(payload).digest('hex'));
  assert.equal(data.account,'local');
  assert.equal(data.service,m.op==='listen'?'screen-wait':'screen-pair');
  if(m.op==='available'){
    signals++;
    assert.deepEqual(m,{op:'available',zone:'tv'});
    return {state:'ok'};
  }
  if(m.op==='presence')return {state:'ok',...seen,verify:'private',frame,host};
  if(m.op==='start'){expected=m.code;host=m.host;return {state:'ok',qr:null};}
  if(m.op==='join'){
    if(m.code!==expected||viewer)return {state:'expired'};
    viewer=m.viewer;return {state:'ok',verify:'0123',host:'secret'};
  }
  if(m.op==='listen'){
    assert.equal(m.viewer,viewer);
    return {state:'show',revision:5,frame,page:1,host:'secret',code:'secret'};
  }
  if(m.op==='show'){assert.deepEqual(m.frame,frame);assert.equal(m.host,host);return {state:m.reviewed===false?'reset':'ok'};}
  if(m.op==='leave')return {state:'closed'};
  return {state:'expired'};
};
const post=async(handler,body,auth=false,origin='https://studio.test',extra={})=>{
  const headers={host:'studio.test',origin,'content-type':'application/json',authorization:auth?'Bearer owner':'',...extra};
  const res={setHeader(k,v){if(k==='Cache-Control')this.cache=v;},status(code){this.code=code;return this;},json(value){this.value=value;},end(){}};
  await handler({body,headers,method:'POST'},res);
  assert.match(res.cache,/no-store/);
  return res;
};
(async()=>{
  const start={action:'screen-pair',op:'start',zone:'tv'};
  assert.equal((await post(workspace,start)).code,401);
  assert.equal((await post(workspace,start,true,'https://unrelated.invalid')).code,403);
  assert.equal((await post(workspace,{action:'jupiter-read',service:'screen-pair',account:'local'},true)).code,400);
  assert.equal((await post(display,start)).code,400);
  assert.equal(calls,0);
  const grant=await post(workspace,start,true);
  assert.equal(grant.code,200);
  const code=grant.value.code;
  assert.match(code,/^\d{8}$/);
  const join={op:'join',code,zone:'tv'};
  assert.equal((await post(display,{...join,code:'invalid'})).code,410);
  assert.equal((await post(display,join,false,'https://unrelated.invalid')).code,403);
  assert.equal((await post(display,{...join,host})).code,400);
  assert.equal(calls,1);
  const reader=await post(display,join,false,null);
  assert.equal(reader.code,200);
  assert.deepEqual(Object.keys(reader.value).sort(),['access','verify']);
  assert.equal((await post(display,join)).code,410);
  const listen={op:'listen',after:0,access:reader.value.access};
  assert.equal((await post(display,{...listen,op:'approve'})).code,400);
  assert.equal((await post(display,{...listen,action:'show'})).code,400);
  assert.equal((await post(display,{...listen,access:relay.seal(relay.secret(),'config',{zone:'tv'})})).code,410);
  assert.equal((await post(display,{...listen,after:-1})).code,400);
  assert.deepEqual((await post(display,listen)).value,{state:'show',revision:5,frame,page:1});
  const show={...start,host,op:'show',frame};
  assert.equal((await post(workspace,show,true)).code,200);
  assert.equal((await post(workspace,{...show,reviewed:true},true)).code,200);
  assert.deepEqual((await post(workspace,{...show,reviewed:false},true)).value,{ok:false,reset:true});
  assert.equal((await post(workspace,{...show,reviewed:'yes'},true)).code,400);
  for(const bad of [{...frame,kind:'password'},{...frame,href:'secret'},{...frame,title:'x'.repeat(121)},
    {...frame,sections:[{title:'x',lines:['x'.repeat(601)]}]}]){
    assert.equal((await post(workspace,{...show,frame:bad},true)).code,400);
  }
  assert.equal((await post(display,{op:'leave',access:listen.access})).value.state,'closed');
  const query={action:'screen-pair',op:'presence',hosts:{}};
  const count=calls;
  assert.equal((await post(workspace,query)).code,401);
  assert.equal((await post(display,query)).code,400);
  assert.equal((await post(workspace,{...query,zone:'tv'},true)).code,400);
  for(const hosts of [[],null,42,{tv:42},{tablet:'x'},{phone:host}]){
    assert.equal((await post(workspace,{...query,hosts},true)).code,400);
  }
  assert.equal(calls,count);
  assert.deepEqual((await post(workspace,query,true)).value,seen);
  seen={tv:'ready',tablet:'elsewhere'};
  assert.equal((await post(workspace,query,true)).code,503);
  assert.deepEqual((await post(workspace,{...query,hosts:{tv:host}},true)).value,seen);
  seen.tv='invalid';
  assert.equal((await post(workspace,query,true)).code,503);
  const hint={op:'available',zone:'tv'},home='192.0.2.10';
  const emit=(headers={})=>post(display,hint,false,null,headers);
  const header={'x-vercel-forwarded-for':home};
  process.env.VERCEL='1';
  delete process.env.AI_STUDIO_HOME_TAG;
  assert.equal((await emit(header)).code,204);
  process.env.AI_STUDIO_HOME_TAG=relay.derive(relay.secret(),'screens/home/v1/'+home).toString('hex');
  assert.equal((await post(display,{...hint,access:'unexpected'})).code,400);
  assert.equal((await post(display,{...hint,zone:'phone'})).code,400);
  assert.equal((await post(workspace,{action:'screen-pair',...hint},true)).code,400);
  for(const h of [{},{'x-forwarded-for':home},{'x-real-ip':home},
    {'x-vercel-forwarded-for':home+', 192.0.2.20'},{'x-vercel-forwarded-for':'192.0.2.20'}]){
    assert.equal((await emit(h)).code,204);
  }
  assert.equal(signals,0);
  assert.equal((await emit(header)).code,204);
  assert.equal((await emit(header)).value,undefined);
  assert.equal(signals,1);
  console.log('Display owner and read-only boundaries passed');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
