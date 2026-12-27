// Release checks never request a display, user, credentials or provider data.
'use strict';
const assert=require('node:assert/strict');
const display=require('../api/display');
const workspace=require('../api/workspace');
const relay=require('../api/_lib/relay');
let calls=0;
relay.call=global.fetch=async()=>{calls++;throw Error('No updates through account data');};

async function run(handler,method){
  const res={headers:{},
    setHeader(k,v){this.headers[k.toLowerCase()]=v;},
    status(code){this.code=code;return this;},
    json(data){this.body=data;},
    end(){this.ended=true;}
  };
  await handler({method,headers:{host:'studio.test'}},res);
  assert.match(res.headers['cache-control'],/no-store/);
  return res;
}
(async()=>{
  delete process.env.VERCEL_DEPLOYMENT_ID;
  delete process.env.VERCEL_URL;
  const local=await run(display,'HEAD');
  assert.equal(local.code,204);
  assert.ok(local.ended);
  assert.equal(local.body,undefined);
  assert.equal(local.headers['x-ava-release'],undefined);
  process.env.VERCEL_URL='first.fixture.test';
  const fallback=(await run(display,'HEAD')).headers['x-ava-release'];
  assert.match(fallback,/^[a-f0-9]{24}$/);
  process.env.VERCEL_DEPLOYMENT_ID='release-A';
  const stamp=(await run(display,'HEAD')).headers['x-ava-release'];
  assert.match(stamp,/^[a-f0-9]{24}$/);
  assert.notEqual(fallback,stamp);
  process.env.VERCEL_URL='different.fixture.test';
  for(const handler of [display,workspace]){
    const response=await run(handler,'GET');
    assert.equal(response.code,403);
    assert.equal(response.headers['x-ava-release'],stamp);
    assert.equal(response.headers['set-cookie'],undefined);
  }
  process.env.VERCEL_DEPLOYMENT_ID='release-B';
  assert.notEqual((await run(display,'HEAD')).headers['x-ava-release'],stamp);
  assert.equal(calls,0);
  console.log('PASS deployment stamps, isolation and read-only release check');
})().catch(error=>{console.error(error);process.exitCode=1;});
