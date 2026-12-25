// No provider traffic. Even a valid generation body must be owner-gated.
const assert = require('node:assert/strict');
const endpoints = ['generate','write','transcribe'].map(name => require('../api/'+name));
const requests = [{text:'Test.',speed:1,voice:'Kore'}, {idea:'Test',tone:'Clear',speakers:2,length:'short',format:'single'}, {audio:'AAAA'}];
process.env.AI_STUDIO_OWNER_EMAIL = 'owner@example.test';
process.env.SUPABASE_URL = 'https://example.test';
process.env.SUPABASE_ANON_KEY = 'fixture';
process.env.GEMINI_API_KEY = 'fixture';
let role, dispatched = 0, draft;
global.fetch = async (url,options) => {
  if (url.endsWith('/auth/v1/user')) {
    if (role === 'offline') throw Error();
    return Response.json({id:'1', email:'owner@example.test', email_confirmed_at:'yes', app_metadata:{ai_studio_role:role}});
  }
  dispatched++;
  if (url.includes('generateContent')) draft=JSON.parse(options.body).contents[0].parts[0].text;
  return Response.json({}, {status:503});
};
async function status(i, headers) {
  const res = {setHeader(){},status(code){this.code=code;return this;},json(){}};
  await endpoints[i]({method:'POST',body:requests[i],headers:{host:'studio.test',origin:'https://studio.test',...headers}},res);
  return res.code;
}
(async () => {
  for (let i=0;i<endpoints.length;i++){
    const before=dispatched, cookie={cookie:'__Host-studio-access=fixture'};
    assert.equal(await status(i,{}),401);
    role='viewer';
    assert.equal(await status(i,cookie),401);
    role='offline';
    assert.equal(await status(i,cookie),503);
    role='super_admin';
    assert.equal(await status(i,{...cookie,origin:'https://elsewhere.test'}),403);
    assert.equal(dispatched,before);
    assert.equal(await status(i,cookie),502);
    assert.equal(dispatched,before+1);
  }
  const auth = {cookie:'__Host-studio-access=fixture'}, before=dispatched;
  Object.assign(requests[1],{format:'story',speakers:1});
  assert.equal(await status(1,{}),401);
  role='viewer';
  assert.equal(await status(1,auth),401);
  role='super_admin';
  for (const [format,speakers] of [['story',0],['story',6],['story',1.2],['podcast',1],['video',2]]) {
    Object.assign(requests[1],{format,speakers});
    assert.equal(await status(1,auth),400);
  }
  assert.equal(dispatched,before);
  for (const speakers of [1,5]) {
    Object.assign(requests[1],{format:'story',speakers});
    assert.equal(await status(1,auth),502); // provider fixture always refuses
    assert.match(draft,/scene title/);
    assert.match(draft,/Narrator/);
    assert.equal(draft.includes('Character 4'),speakers===5);
    assert.equal(draft.includes('Character 1'),speakers===5);
    assert.ok(!draft.includes('Host'));
  }
  assert.equal(dispatched,before+2);
  console.log('PASS authenticated story drafting with one to five roles');
  console.log('PASS: only the authenticated owner can reach speech, draft and transcript providers');
})();
