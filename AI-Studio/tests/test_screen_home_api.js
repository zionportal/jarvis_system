// Synthetic owner and two display roles. No network, real secrets or device access.
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const relay=require('../api/_lib/relay');
const display=require('../api/display');
const workspace=require('../api/workspace');
const host='jupiter-voice-studio.vercel.app',ip='192.0.2.10';
Object.assign(process.env,{AI_STUDIO_BRIDGE_KEY:randomBytes(32).toString('base64'),
  AI_STUDIO_OWNER_EMAIL:'owner@example.test',SUPABASE_URL:'https://fixture.supabase.co',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',VERCEL:'1'});
process.env.AI_STUDIO_HOME_TAG=relay.derive(relay.secret(),'screens/home/v1/'+ip).toString('hex');
global.fetch=async()=>Response.json({id:'owner',email:'owner@example.test',email_confirmed_at:'yes',
  app_metadata:{ai_studio_role:'super_admin'}});
const messages=[];
let answer;
relay.call=async ticket=>{
  const {service,query}=JSON.parse(ticket.payload),msg=JSON.parse(query);
  messages.push(msg);
  if(service!==(msg.op==='listen'?'screen-wait':'screen-pair'))throw Error('Unexpected service');
  return answer;
};
const post=async (handler,body,extra={})=>{
  const headers={host,'content-type':'application/json','x-vercel-forwarded-for':ip,
    ...handler===workspace?{origin:'https://'+host,authorization:'Bearer fixture','user-agent':'AI-BOX Electron/42'}:
      {'x-ava-home':'1'},...extra};
  const res={setHeader(k,v){if(k==='Cache-Control')this.cache=v;},status(n){this.code=n;return this;},
    json(data){this.value=data;},end(){}};
  await handler({body,headers,method:'POST'},res);
  assert.match(res.cache,/no-store/);
  return res;
};
(async()=>{
  const hello={op:'available',zone:'tv'},phrase='Maple Ocean Rose';
  const away={'x-vercel-forwarded-for':'192.0.2.31','x-forwarded-for':ip};
  const presence={action:'screen-pair',op:'presence',hosts:{}};
  const claim={action:'screen-pair',op:'remember',zone:'tv',tag:'b'.repeat(32)};
  assert.equal((await post(display,hello,away)).code,204);
  assert.equal((await post(display,hello,{host:'other.example'})).code,204);
  assert.equal((await post(display,claim)).code,400);
  assert.equal((await post(display,{...hello,temporary:'true'})).code,400);
  assert.equal((await post(display,{...hello,owner:'spoof'})).code,400);
  assert.equal((await post(workspace,claim,away)).code,403);
  assert.equal((await post(workspace,claim,{'user-agent':'browser'})).code,403);
  assert.equal((await post(workspace,claim,{authorization:''})).code,401);
  assert.equal((await post(workspace,{...claim,owner:'owner'})).code,400);
  assert.equal(messages.length,0);
  answer={state:'match',phrase,private:true};
  const first=await post(display,hello);
  assert.equal(first.code,200);
  assert.deepEqual(Object.keys(first.value).sort(),['phrase','state','ticket']);
  const {ticket}=first.value,id=messages.at(-1).device;
  assert.ok(ticket.length<=320&&ticket.length>=100&&!ticket.includes(id));
  assert.match(id,/^[0-9a-f]{64}$/);
  assert.equal(messages.at(-1).op,'hello');
  assert.ok(!JSON.stringify(messages).includes(ticket));
  const next={...hello,ticket};
  for(const bad of [{...next,zone:'tablet'},{...next,ticket:'invalid'},
                     {...next,ticket:'AA'+ticket.slice(4)}]){
    const reply=await post(display,bad);
    assert.notEqual(messages.at(-1).device,id);
    assert.equal(reply.value.state,'match');
    assert.ok(!reply.value.access);
  }
  const h={tv:{saved:false,tag:claim.tag,phrase},tablet:{saved:false}};
  answer={state:'ok',tv:'available',tablet:'offline',home:{...h,tv:{...h.tv,device:id}}};
  const offered=await post(workspace,presence);
  assert.deepEqual(offered.value.home,h);
  const owner=messages.at(-1).owner;
  assert.match(owner,/^[0-9a-f]{64}$/);
  assert.equal((await post(workspace,presence,away)).value.home,undefined);
  assert.equal(messages.at(-1).owner,undefined);
  answer={state:'ok',ticket,device:id};
  for(const op of ['remember','resume']){
    const grant=await post(workspace,{...claim,op});
    assert.deepEqual(Object.keys(grant.value),['host']);
    assert.equal(messages.at(-1).owner,owner);
    assert.equal(messages.at(-1).host,grant.value.host);
  }
  answer={state:'remembered',access:'must never pass through'};
  assert.deepEqual((await post(display,next)).value,{state:'remembered',ticket});
  assert.equal(messages.at(-1).device,id);
  answer={state:'connect'};
  const connected=await post(display,next),viewer=messages.at(-1).viewer;
  const access=connected.value.access;
  assert.ok(access&&access!==ticket&&!access.includes(viewer));
  const poll={op:'listen',access,after:0};
  assert.equal((await post(display,{...poll,access:ticket})).code,410);
  assert.equal((await post(display,poll,away)).code,410);
  answer={state:'ready',revision:2,ticket};
  assert.deepEqual((await post(display,poll)).value,{state:'ready',revision:2});
  assert.equal(messages.at(-1).viewer,viewer);
  answer={state:'ok'};
  assert.deepEqual((await post(workspace,{action:'screen-pair',op:'forget',zone:'tv'})).value,{ok:true});
  assert.equal(messages.at(-1).owner,owner);
  const count=messages.length;
  answer={state:'manual'};
  for(let n=0;n<10;n++)await post(display,next);
  assert.ok(messages.length-count<=4);
  assert.equal((await post(display,next)).code,204);
  console.log('Remembered screens require a home receiver, an owner decision and a separate viewer grant.');
})().catch(err=>{console.error('Home screen boundary failed',err.stack.split('\n').find(s=>s.includes('test_screen_home_api')));process.exitCode=1;});
