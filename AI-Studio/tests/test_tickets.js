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
  const req={action:'jupiter-read',service:'inbox',account:'workspace'};
  assert.equal((await call(req,'')).code,401);
  assert.equal((await call({...req,service:'send'})).code,400);
  assert.equal((await call({...req,account:'creator'})).code,400);
  const oauth={action:'jupiter-oauth',service:'oauth-start',account:'workspace',query:'inbox',mode:'local'};
  assert.equal((await call(oauth,'')).code,401);
  assert.equal((await call({...oauth,account:'creator'})).code,400);
  assert.equal((await call({...oauth,query:'images'})).code,400);
  assert.equal((await call({...oauth,action:'jupiter-read'})).code,400);
  assert.equal((await call({...oauth,service:'oauth-status',query:'invalid'})).code,400);
  assert.equal((await call(oauth)).code,200);
  const {payload,signature}=(await call(req)).data;
  assert.equal(createHmac('sha256',key).update(payload).digest('hex'),signature);
  assert.ok(JSON.parse(payload).expires>Date.now()/1000);
  assert.notEqual((await call(req)).data.signature,signature);
  assert.equal((await call({action:'live-token'})).data.extras.tools,undefined);
  assert.equal((await call({action:'live-token',jupiter:true})).data.extras.tools[0].functionDeclarations[0].name,'read_jupiter');
  console.log('PASS: owner tickets, account restrictions, write rejection and optional Live tools');
})();
