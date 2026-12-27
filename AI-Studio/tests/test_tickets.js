const assert=require('node:assert/strict');
const handler=require('../api/workspace');
const {randomBytes,createHmac}=require('node:crypto');
const key=randomBytes(32);
process.env.AI_STUDIO_BRIDGE_KEY=key.toString('base64');
process.env.AI_STUDIO_OWNER_EMAIL='owner@example.test';
process.env.SUPABASE_URL='https://example.test';
process.env.SUPABASE_ANON_KEY='test';
process.env.GEMINI_API_KEY='test';
global.fetch=async url=>Response.json(url.includes('auth_tokens')?{name:'fixture'}:{
  id:'1',email:'owner@example.test',email_confirmed_at:'test',app_metadata:{ai_studio_role:'super_admin'}
});
async function call(body,authorization='Bearer test'){
  const res={setHeader(){},status(code){this.code=code;return this},json(data){this.data=data}};
  await handler({headers:{origin:'https://studio.test',host:'studio.test',authorization},method:'POST',body},res);
  return res;
}
(async()=>{
  const library = {action:'audio-library'};
  assert.equal((await call(library,'')).code,401);
  const access = (await call(library)).data.material;
  assert.ok(Buffer.from(access,'base64').length===32 && access!==key.toString('base64'));
  assert.ok(access===(await call({...library,id:'different'})).data.material);
  const req={action:'jupiter-read',service:'inbox',account:'workspace'};
  for(const action of ['jupiter-read','jupiter-remote']){
    assert.equal((await call({action,service:'market-radar',account:'local',query:'{}'})).code,400);
    assert.equal((await call({action,service:'campaign-seo',account:'local',query:'fixture_root_123'})).code,400);
    assert.equal((await call({action,service:'campaign-briefing',account:'local',query:'fixture_root_123'})).code,400);
    assert.equal((await call({action,service:'campaign-videos',account:'workspace',query:'abcdefghijk'})).code,400);
  }
  assert.equal((await call(req,'')).code,401);
  const radar={action:'market-radar',request:{op:'read'}};
  assert.equal((await call(radar,'')).code,401);
  assert.equal((await call({...radar,extra:true})).code,400);
  assert.equal((await call({...radar,request:{op:'refresh',id:'x'}})).code,400);
  assert.equal((await call({...radar,request:{op:'read',url:'https://example.test/'}})).code,400);
  assert.equal((await call({...req,service:'send'})).code,400);
  assert.equal((await call({...req,account:'creator'})).code,400);
  const bubbles={...req,service:'mail-bubbles'};
  assert.equal((await call(bubbles,'')).code,401);
  assert.equal((await call(bubbles)).code,200);
  assert.equal((await call({...bubbles,account:'creator'})).code,400);
  assert.equal((await call({...bubbles,query:'is:unread'})).code,400);
  assert.equal((await call({...bubbles,query:'a'.repeat(64)})).code,200);
  const field={...req,service:'unread-list',query:JSON.stringify({filters:{from:'Nina',hide:['promotions']},page:''})};
  assert.equal((await call(field,'')).code,401);
  assert.equal((await call(field)).code,200);
  assert.equal((await call({...field,account:'creator'})).code,400);
  for(const query of ['', '[]','{"q":"all"}','{"filters":null}', '{"page":3}',
      JSON.stringify({page:'a'.repeat(513)}),JSON.stringify({filters:{from:'x'.repeat(1400)}})]){
    assert.equal((await call({...field,query})).code,400);
  }
  const contacts={...req,service:'contacts',query:''};
  assert.equal((await call(contacts,'')).code,401);
  assert.equal((await call(contacts)).code,200);
  assert.equal((await call({...contacts,query:'22:more.12+-='})).code,200);
  for(const account of ['stacks','creator','vault']){
    assert.equal((await call({...contacts,account})).code,400);
  }
  for(const query of ['0:?', '100:a', 'update', '0:'+'a'.repeat(1025)]){
    assert.equal((await call({...contacts,query})).code,400);
  }
  const header={...req,service:'unread-header',query:'m_123'};
  assert.equal((await call(header,'')).code,401);
  assert.equal((await call(header)).code,200);
  assert.equal((await call({...header,account:'creator'})).code,400);
  for(const query of ['','../send','a'.repeat(97)]){
    assert.equal((await call({...header,query})).code,400);
  }
  const selection={id:'first',ahead:['second','third','fourth'],unread:true};
  const focus={...req,service:'mail-focus',query:JSON.stringify(selection)};
  assert.equal((await call(focus,'')).code,401);
  assert.equal((await call(focus)).code,200);
  assert.equal((await call({...focus,account:'creator'})).code,400);
  for(const invalid of [{id:'../sent'},{id:null},{ahead:['first']},{ahead:['second','second']},{ahead:'third'},
    {ahead:['one','two','three','four']},{ahead:['%2F']},{unread:1},{write:true}]){
    assert.equal((await call({...focus,query:JSON.stringify({...selection,...invalid})})).code,400);
  }
  const oauth={action:'jupiter-oauth',service:'oauth-start',account:'workspace',query:'inbox',mode:'local'};
  assert.equal((await call(oauth,'')).code,401);
  assert.equal((await call({...oauth,account:'creator'})).code,400);
  assert.equal((await call({...oauth,query:'images'})).code,400);
  assert.equal((await call({...oauth,action:'jupiter-read'})).code,400);
  assert.equal((await call({...oauth,service:'oauth-status',query:'invalid'})).code,400);
  assert.equal((await call(oauth)).code,200);
  assert.equal((await call({...oauth,query:'contacts'})).code,200);
  assert.equal((await call({...oauth,query:'contacts',account:'stacks'})).code,400);
  const question={action:'jupiter-dictate',service:'dictate',account:'local',query:'A'.repeat(6400),mode:'local'};
  assert.equal((await call(question,'')).code,401);
  for(const invalid of [{service:'inbox'},{account:'workspace'},{action:'jupiter-read'},{action:'jupiter-oauth'},
    {query:123},{query:'A'.repeat(6396)},{query:'A'.repeat(128004)},{query:'#'.repeat(6400)}]){
    assert.equal((await call({...question,...invalid})).code,400);
  }
  assert.equal((await call(question)).code,200);
  assert.equal((await call({...question,query:'A'.repeat(128000)})).code,200);
  assert.equal((await call({...req,query:question.query})).code,400);
  const {payload,signature}=(await call(req)).data;
  assert.equal(createHmac('sha256',key).update(payload).digest('hex'),signature);
  assert.ok(JSON.parse(payload).expires>Date.now()/1000);
  assert.notEqual((await call(req)).data.signature,signature);
  assert.equal((await call({action:'live-token'})).data.extras.tools,undefined);
  const declaration=(await call({action:'live-token',jupiter:true})).data.extras.tools[0].functionDeclarations[0];
  assert.equal(declaration.name,'read_jupiter');
  assert.deepEqual(declaration.parameters.properties.service.enum,['calendar','drive','inbox','youtube','images']);
  console.log('PASS: owner tickets, account restrictions, write rejection and optional Live tools');
})();
