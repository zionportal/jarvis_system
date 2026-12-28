// Intercept transport only. Exercise workspace auth, screen checks and the signed ticket.
'use strict';
const {createInterface}=require('node:readline');
const {strict:assert}=require('node:assert');
const relay=require('../api/_lib/relay');
const workspace=require('../api/workspace');
const host='jupiter-voice-studio.vercel.app', ip='192.0.2.10';
Object.assign(process.env,{AI_STUDIO_BRIDGE_KEY:Buffer.alloc(32,37).toString('base64'),
  AI_STUDIO_OWNER_EMAIL:'owner@example.test', SUPABASE_URL:'https://fixture.supabase.co',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture', VERCEL:'1', VERCEL_DEPLOYMENT_ID:'fixture'});
process.env.AI_STUDIO_HOME_TAG=relay.derive(relay.secret(),'screens/home/v1/'+ip).toString('hex');
global.fetch=async (url,init)=>{
  assert.equal(url,'https://fixture.supabase.co/auth/v1/user');
  assert.equal(init.headers.Authorization,'Bearer local-fixture');
  return Response.json({id:'owner',email:'owner@example.test',email_confirmed_at:'yes',
    app_metadata:{ai_studio_role:'super_admin'}});
};
const lines=createInterface({input:process.stdin})[Symbol.asyncIterator]();
const write=data=>process.stdout.write(JSON.stringify(data)+'\n');
global.WebSocket=class {
  constructor(){queueMicrotask(()=>this.onopen());}
  close(){}
  async send(raw){
    const {topic,event,ref,payload}=JSON.parse(raw);
    const emit=(event,payload)=>this.onmessage({data:JSON.stringify({topic,event,ref,payload})});
    if(event==='phx_join')return emit('phx_reply',{status:'ok'});
    assert.equal(event,'broadcast');
    const ticket=relay.open(relay.secret(),'request',payload.payload.box);
    write({ticket});
    const response=JSON.parse((await lines.next()).value);
    const id=JSON.parse(ticket.payload).nonce;
    const box=relay.seal(relay.secret(),'reply',{id,result:response});
    emit('broadcast',{event:'reply',payload:{box}});
  }
};
(async()=>{
  for(;;){
    const {done,value}=await lines.next();
    if(done)break;
    const {body,agent,away}=JSON.parse(value);
    assert.ok(['restore','screen-pair','session'].includes(body.action));
    const headers={host,'content-type':'application/json','x-vercel-forwarded-for':away?'192.0.2.11':ip,
      origin:'https://'+host,cookie:'__Host-studio-access=local-fixture','user-agent':agent};
    const res={setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;}};
    await workspace({body,headers,method:'POST'},res);
    write({code:res.code,value:res.data});
  }
})().catch(()=>{console.error('Unexpected local fixture request');process.exitCode=1;});
