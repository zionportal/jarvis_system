// Server policy with synthetic credentials. No network or user accounts.
const assert=require('node:assert/strict');
const handler=require('../api/workspace');
const owner={id:'u-1',email:'owner@example.test',email_confirmed_at:'yes',app_metadata:{ai_studio_role:'super_admin'}};
process.env.AI_STUDIO_OWNER_EMAIL=owner.email;
process.env.SUPABASE_URL='https://unit.example.test';
process.env.SUPABASE_PUBLISHABLE_KEY='test-anon';

async function call(action,cookie='',fields={},opts={}){
  const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(data){this.body=data;}};
  await handler({method:'POST',body:{action,...fields},headers:{host:'studio.test',origin:'https://studio.test',cookie,...opts}},res);
  assert.equal(res.headers['Cache-Control'],'no-store');
  assert.doesNotMatch(JSON.stringify(res.body),/fixture-|access_token|refresh_token|current-password/);
  return res;
}
function jar(r){
  const values=r.headers['Set-Cookie'];
  assert.equal(values.length,2);
  for(const value of values){
    assert.match(value,/^__Host-studio-(access|renew)=/);
    for(const flag of ['Path=/','HttpOnly','Secure','SameSite=Strict','Max-Age='])assert.ok(value.includes(flag));
    assert.doesNotMatch(value,/domain=/i);
  }
  return values.map(s=>s.split(';')[0]).join('; ');
}
(async()=>{
  const calls=[];
  let expired=false,role=owner,down=false;
  global.fetch=async(url,init)=>{
    calls.push(url);
    assert(url.startsWith(process.env.SUPABASE_URL+'/auth/v1/'));
    if(down)return Response.json({},{status:503});
    if(url.endsWith('/user')){
      if(expired || init.headers.Authorization!=='Bearer fixture-at')return Response.json({},{status:401});
      return Response.json(role);
    }
    if(url.endsWith('/logout?scope=local'))return new Response(null,{status:204});
    assert.equal(init.method,'POST');
    if(url.includes('grant_type=refresh_token')){
      if(JSON.parse(init.body).refresh_token!=='fixture-rt')return Response.json({},{status:400});
      expired=false;
    }else assert(url.endsWith('grant_type=password'));
    return Response.json({access_token:'fixture-at',refresh_token:'fixture-rt',user:role,expires_in:1800});
  };
  const password={email:owner.email,password:'current-password'};
  const nope=await call('restore');
  assert.equal(nope.body.signedIn,false);
  for(const action of ['restore','password-login','link-session','logout']){
    assert.equal((await call(action,'',password,{origin:'https://outside.test'})).code,403);
  }
  assert.equal(calls.length,0);
  const logged=await call('password-login','',password);
  const cookies=jar(logged);
  assert.equal(logged.body.signedIn,true);
  assert.match(logged.headers['Set-Cookie'][0],/Max-Age=1800$/);
  assert.match(logged.headers['Set-Cookie'][1],/Max-Age=2592000$/);
  assert.equal((await call('account',cookies)).body.email,owner.email);
  let r=await call('restore',cookies);
  assert.equal(r.headers['Set-Cookie'],undefined);
  assert.equal(r.body.signedIn,true);
  assert.equal(r.body.renewable,true);
  const count=()=>calls.filter(url=>url.endsWith('grant_type=refresh_token')).length;
  assert.equal(count(),0);
  expired=true;
  assert.equal((await call('account',cookies)).code,401);
  r=await call('restore',cookies);
  assert.equal(r.body.signedIn,true);
  assert.equal(count(),1);
  assert.equal((await call('account',jar(r))).body.role,'super_admin');
  const linked=await call('link-session','',{renewal:'fixture-rt'});
  assert.equal(linked.body.signedIn,true);
  assert.equal(jar(linked),cookies);
  assert.equal((await call('link-session','',{renewal:'bad'})).code,401);
  const migrated=await call('restore','',{},{authorization:'Bearer fixture-at'});
  assert.equal(migrated.body.signedIn,true);
  assert.equal(migrated.body.renewable,false);
  assert.match(migrated.headers['Set-Cookie'][1],/Max-Age=0$/);
  down=true;
  for(const current of [cookies,'__Host-studio-renew=fixture-rt']){
    r=await call('restore',current);
    assert.equal(r.code,503);
    assert.equal(r.headers['Set-Cookie'],undefined);
  }
  down=false;
  for(role of [{...owner,app_metadata:{}},{...owner,email_confirmed_at:null},{...owner,email:'other@example.test'}]){
    assert.equal((await call('password-login','',password)).code,401);
    assert.equal((await call('link-session','',{renewal:'fixture-rt'})).code,401);
    assert.equal((await call('account',cookies)).code,401);
    const denied=await call('restore',cookies);
    assert.equal(denied.body.signedIn,false);
    assert.ok(denied.headers['Set-Cookie'].every(s=>s.endsWith('Max-Age=0')));
  }
  role=owner;
  r=await call('logout',cookies);
  assert.equal(r.body.signedIn,false);
  assert.ok(r.headers['Set-Cookie'].every(s=>s.endsWith('Max-Age=0')));
  assert.ok(calls.at(-1).endsWith('/logout?scope=local'));
  console.log('PASS owner cookies, email callback, renewal, offline retry, sign-out scope and origin/role gates');
})().catch(error=>{console.error(error);process.exitCode=1;});
