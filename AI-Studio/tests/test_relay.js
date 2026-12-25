const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const relay=require('../api/_lib/relay');
const handler=require('../api/workspace');
const key=randomBytes(32);
process.env.AI_STUDIO_BRIDGE_KEY=key.toString('base64');
process.env.AI_STUDIO_OWNER_EMAIL='owner@example.test';
process.env.SUPABASE_URL='https://fixture.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture';
let role='super_admin';
global.fetch=async()=>Response.json({id:'1',email:'owner@example.test',email_confirmed_at:'yes',app_metadata:{ai_studio_role:role}});
async function post(body,authorization='Bearer test'){
  const res={setHeader(){},status(code){this.code=code;return this;},json(value){this.value=value;}};
  await handler({method:'POST',body,headers:{host:'studio.test',origin:'https://studio.test',authorization}},res);
  return res;
}
(async()=>{
  const req={action:'jupiter-remote',service:'calendar',account:'creator',query:'tomorrow'};
  assert.equal((await post(req,'')).code,401);
  role='viewer';
  assert.equal((await post(req)).code,401);
  role='super_admin';
  assert.equal((await post({...req,service:'send'})).code,400);
  assert.equal((await post({...req,service:'inbox'})).code,400);
  const time=Math.floor(Date.now()/1000),nonce=randomBytes(16).toString('hex');
  const proof=relay.derive(key,'bootstrap/'+time+'/'+nonce).toString('hex');
  const setup={action:'jupiter-config',nonce,time,proof};
  assert.equal((await post({...setup,time:time-200})).code,403);
  assert.equal((await post({...setup,proof:'0'.repeat(64)})).code,403);
  const config=(await post(setup,'')).value;
  assert(!JSON.stringify(config).includes('publishable'));
  assert.equal(relay.open(key,'config',config.box).nonce,nonce);
  assert.throws(()=>relay.open(key,'request',config.box));
  assert.throws(()=>relay.open(key,'config',config.box.slice(4)));
  const clip=randomBytes(480044).toString('base64');
  let multipart=false;
  global.WebSocket=class {
    constructor(){setImmediate(()=>this.onopen());}
    close(){}
    send(data){
      const {topic,event,payload}=JSON.parse(data);
      const receive=(event,payload)=>this.onmessage({data:JSON.stringify({event,payload,ref:'1',topic})});
      if(event==='phx_join')return receive('phx_reply',{status:'ok'});
      assert(!data.includes('tomorrow'));
      const ticket=relay.open(key,'request',payload.payload.box);
      const read=JSON.parse(ticket.payload);
      assert.ok(['speech','calendar'].includes(read.service));
      const send=answer=>receive('broadcast',{event:'reply',payload:{box:relay.seal(key,'reply',answer)}});
      send({id:'unrelated',result:{source:'wrong'}});
      send({id:read.nonce,pending:true});
      const id=read.nonce;
      if(read.service==='speech'&&!multipart) return send({id,result:{audio:clip.slice(0,120000)}});
      // Wrong IDs, invalid lengths, duplicates and ordinary reads cannot complete the request.
      const frames=[];
      for(let i=0;i<clip.length;i+=120000)
        frames.push({id,offset:i,length:clip.length,audioPart:clip.slice(i,i+120000)});
      send({...frames[0],offset:-1});
      send({...frames[0],length:640064});
      send({...frames[0],audioPart:'oops'});
      send({...frames[0],id:'unrelated',audioPart:'a'.repeat(120000)});
      for(const frame of frames.slice(1).reverse()){ send(frame); send(frame); }
      if(read.service==='speech')return send(frames[0]);
      send(frames[0]);
      send({id:read.nonce,result:{source:'fixture',items:['one']}});
    }
  };
  assert.deepEqual((await post(req)).value,{source:'fixture',items:['one']});
  const local={voice:'David',text:'Test passage',speed:1};
  const speech={action:'jupiter-speech',service:'speech',account:'local',query:JSON.stringify(local)};
  assert.equal((await post(speech,'')).code,401);
  assert.equal((await post({...speech,account:'workspace'})).code,400);
  assert.equal((await post({...speech,action:'jupiter-read'})).code,400);
  for(const edit of [{speed:2},{voice:'Kore'},{text:' '},{text:'a'.repeat(156)},{unknown:1}])
    assert.equal((await post({...speech,query:JSON.stringify({...local,...edit})})).code,400);
  assert.ok((await post(speech)).value.audio===clip.slice(0,120000));
  multipart=true;
  assert.ok((await post(speech)).value.audio===clip);
  console.log('PASS: connector bootstrap, owner and profile gates, encrypted messages, reply correlation');
})().catch(e=>{console.error(e.name);process.exitCode=1;});
