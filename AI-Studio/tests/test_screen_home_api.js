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

  // Optional desk status is owner-only, bound to the current display hosts,
  // and never reflected from arbitrary broker fields.
  const hosts={tv:'a'.repeat(32),tablet:'c'.repeat(32)};
  const roy='d'.repeat(32);
  const deskReady={...presence,hosts,desk:'ready'};
  const tabletHost={tablet:hosts.tablet};
  const tabletReady={...presence,hosts:tabletHost,desk:'ready'};
  const saved={tv:{saved:true},tablet:{saved:true}};
  const beforeDeskValidation=messages.length;
  for(const invalid of [
    {...presence,desk:'ready'},
    {...presence,hosts:{tv:hosts.tv},desk:'ready'},
    {...presence,hosts:{...hosts,tablet:'A'.repeat(32)},desk:'ready'},
    {...presence,hosts:{...tabletHost,project:'e'.repeat(32)},desk:'ready'},
    {...presence,hosts,desk:'open'},
    {...presence,hosts,receipt:{id:roy,state:'opened'}},
    {...presence,hosts,desk:'ready',receipt:{id:roy,state:'opened'}},
    {...presence,hosts,desk:'busy',receipt:{id:'D'.repeat(32),state:'opened'}},
    {...presence,hosts,desk:'busy',receipt:{id:roy,state:'sent'}},
    {...presence,hosts,desk:'busy',receipt:{id:roy,state:'opened',text:'launch Roy Boyd Law'}},
    {...presence,hosts,desk:'ready',command:'expand Roy Boyd Law'},
    {...presence,hosts,op:'launch',desk:'ready'},
    {...presence,hosts,op:'expand',desk:'ready'}
  ])assert.equal((await post(workspace,invalid)).code,400);
  assert.equal(messages.length,beforeDeskValidation);

  answer={state:'ok',tv:'ready',tablet:'ready',home:saved,roy,private:'never reflect'};
  const readyOffer=await post(workspace,deskReady);
  assert.deepEqual(messages.at(-1),{op:'presence',hosts,owner,desk:'ready'});
  assert.deepEqual(readyOffer.value,{tv:'ready',tablet:'ready',home:saved,roy});
  assert.equal(JSON.stringify(readyOffer.value).includes('private'),false);

  const preview={...deskReady,events:'ready'};
  const events='7'.repeat(32);
  answer={state:'ok',tv:'ready',tablet:'ready',home:saved,events};
  assert.equal((await post(workspace,preview)).value.events,events);
  answer.reviewClock=[1798489200,12100];
  assert.deepEqual((await post(workspace,preview)).value.reviewClock,answer.reviewClock);
  answer.reviewClock=[1798489200,'private'];
  assert.equal((await post(workspace,preview)).value.reviewClock,undefined);
  delete answer.reviewClock;
  assert.deepEqual(messages.at(-1),{op:'presence',hosts,owner,desk:'ready',events:'ready'});
  assert.equal((await post(workspace,deskReady)).value.events,undefined);
  assert.equal((await post(workspace,preview,away)).value.events,undefined);
  assert.equal(messages.at(-1).events,undefined);
  assert.equal((await post(workspace,{...preview,desk:'busy',events})).code,200);
  assert.deepEqual(messages.at(-1),{op:'presence',hosts,owner,desk:'busy',events});
  for(const view of ['events-focus','events-timeline','events-stack','events-columns','campaign']){
    const report={...deskReady,desk:'busy',view};
    assert.equal((await post(workspace,report)).code,200);
    assert.deepEqual(messages.at(-1),{op:'presence',hosts,owner,desk:'busy',view});
    await post(workspace,report,away);
    assert.deepEqual(messages.at(-1),{op:'presence',hosts});
    for(const extra of [{desk:'ready'},{view:'private title'},{view:['events']},{events}]){
      assert.equal((await post(workspace,{...report,...extra})).code,400);
    }
  }
  const geometry=[0,1,1280,800,21000,28,182,806,580,851,182,395,580];
  const measured={...deskReady,desk:'busy',view:'events-focus',geometry};
  assert.equal((await post(workspace,measured)).code,200);
  assert.deepEqual(messages.at(-1).geometry,geometry);
  await post(workspace,measured,away);
  assert.equal(messages.at(-1).geometry,undefined);
  for(const extra of [{view:'events-timeline'},{view:'campaign'},{geometry:[0,1]},
      {geometry:[...geometry,0]},{geometry:[...geometry.slice(0,-1),'private title']}]){
    assert.equal((await post(workspace,{...measured,...extra})).code,400);
  }
  for(const extra of [{hosts:tabletHost},{events},{events:'open'},{desk:'busy'},
    {events:{id:events}},{desk:'busy',events,receipt:{id:roy,state:'opened'}}])
    assert.equal((await post(workspace,{...preview,...extra})).code,400);
  answer.tv='quiet';
  assert.equal((await post(workspace,preview)).value.events,undefined);
  answer={...answer,tv:'ready',roy};
  assert.equal((await post(workspace,preview)).value.events,undefined);

  // A remembered tablet may pick up a separate, scoped launch while the
  // TV is absent. An unsaved or quiet tablet still cannot collect the ID.
  answer={state:'ok',tv:'available',tablet:'ready',home:{tv:{saved:false},tablet:{saved:true}},roy};
  const tabletOffer=await post(workspace,tabletReady);
  assert.deepEqual(messages.at(-1),{op:'presence',hosts:tabletHost,owner,desk:'ready'});
  assert.deepEqual(tabletOffer.value,{tv:'available',tablet:'ready',
    home:{tv:{saved:false},tablet:{saved:true}},roy});
  answer={state:'ok',tv:'offline',tablet:'ready',home:saved,roy};
  assert.equal((await post(workspace,tabletReady)).value.roy,roy);
  assert.equal((await post(workspace,tabletReady,away)).value.roy,undefined);
  answer.tablet='quiet';
  assert.equal((await post(workspace,tabletReady)).value.roy,undefined);
  answer={state:'ok',tv:'offline',tablet:'ready',home:{tablet:{saved:false}},roy};
  assert.equal((await post(workspace,tabletReady)).value.roy,undefined);

  answer={state:'ok',tv:'ready',tablet:'ready',home:saved,roy};
  assert.equal((await post(workspace,{...presence,hosts,desk:'busy'})).code,200);
  assert.deepEqual(messages.at(-1),{op:'presence',hosts,owner,desk:'busy'});

  answer={state:'ok',tv:'offline',tablet:'ready',home:{tv:{saved:false},tablet:{saved:true}},roy};
  const tabletBusy=await post(workspace,{...presence,hosts:tabletHost,desk:'busy',
    receipt:{id:roy,state:'opened'}});
  assert.equal(tabletBusy.code,200);
  assert.deepEqual(messages.at(-1),{op:'presence',hosts:tabletHost,owner,desk:'busy',
    receipt:{id:roy,state:'opened'}});
  assert.equal(tabletBusy.value.roy,undefined);

  for(const state of ['opened','declined','partial','interrupted','board-timeout','project-unavailable',
    'desk-changed','displays-changed','report-pending','board-hidden','board-unsaved','board-panels',
    'board-label','board-market','board-tracker','board-keyword','board-plan','board-frame']){
    answer={state:'ok',tv:'ready',tablet:'ready',home:saved,roy};
    const receipt={id:roy,state};
    const busyOffer=await post(workspace,{...presence,hosts,desk:'busy',receipt});
    assert.deepEqual(messages.at(-1),{op:'presence',hosts,owner,desk:'busy',receipt});
    assert.equal(busyOffer.value.roy,undefined);
  }

  // Presence extras from a browser or off-home request are stripped before
  // forwarding; these callers cannot see a desk offer ID.
  answer={state:'ok',tv:'ready',tablet:'ready',home:saved,roy};
  const browserDesk=await post(workspace,deskReady,{'user-agent':'browser'});
  assert.deepEqual(messages.at(-1),{op:'presence',hosts});
  assert.deepEqual(browserDesk.value,{tv:'ready',tablet:'ready'});
  const awayDesk=await post(workspace,deskReady,away);
  assert.deepEqual(messages.at(-1),{op:'presence',hosts});
  assert.deepEqual(awayDesk.value,{tv:'ready',tablet:'ready'});

  for(const changed of [
    {tv:'available',tablet:'ready',home:saved,roy},
    {tv:'ready',tablet:'quiet',home:saved,roy},
    {tv:'ready',tablet:'ready',home:{tv:{saved:true},tablet:{saved:false}},roy},
    {tv:'ready',tablet:'ready',home:saved,roy:'D'.repeat(32)},
    {tv:'ready',tablet:'ready',home:saved,roy:'short'}
  ]){
    answer={state:'ok',...changed};
    const result=await post(workspace,deskReady);
    assert.equal(result.value.roy,undefined);
  }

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
  assert.equal((await post(display,{...poll,geometry:[1,0]})).code,200);
  assert.deepEqual(messages.at(-1).geometry,[1,0]);
  for(const invalid of [[4,1],[1,2],[1,'0'],geometry,null])
    assert.equal((await post(display,{...poll,geometry:invalid})).code,400);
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
