// No external services, signed-in owner and two simulated Gemini requests.
const assert = require('node:assert/strict');
const prefs = require('../personality');
const handler = require('../api/workspace');
process.env.AI_STUDIO_OWNER_EMAIL=['personality','example.test'].join('@');
process.env.SUPABASE_URL='https://example.test';
process.env.SUPABASE_PUBLISHABLE_KEY='test';
process.env.GEMINI_API_KEY='test';
const style={...prefs.defaults,rule:'Please call me Alex. Use simple English.',challenge:true,humor:true};
const provider=[],saved=[];
const fixtureToken='Bearer owner';
global.fetch=async (url,init={})=>{
  if(url.endsWith('/auth/v1/user')){
    assert.equal(init.headers.Authorization,fixtureToken);
    return Response.json({email:process.env.AI_STUDIO_OWNER_EMAIL,id:'test',email_confirmed_at:'today',
      app_metadata:{ai_studio_role:'super_admin'}});
  }
  if(url.includes('ai_studio_vibe_messages')){
    if(init.method==='POST') saved.push(JSON.parse(init.body));
    return Response.json([]);
  }
  if(url.includes('/auth_tokens')){
    provider.push(JSON.parse(init.body).bidiGenerateContentSetup);
    return Response.json({name:'simulated'});
  }
  if(url.includes(':streamGenerateContent')){
    provider.push(JSON.parse(init.body));
    return new Response('data: '+JSON.stringify({candidates:[{content:{parts:[{text:'Sample answer.'}]}}]})+'\n\n');
  }
  throw Error('Unexpected request');
};
async function run(body,authorization=fixtureToken){
  const res={chunks:'',setHeader(){},status(n){this.code=n;return this;},json(data){this.body=data;return this;},
    write(chunk){this.chunks+=chunk;},end(chunk){this.chunks+=chunk||'';}};
  await handler({headers:{origin:'https://studio.test',host:'studio.test',authorization},method:'POST',body},res);
  return res;
}
(async()=>{
  const chicago='America/Chicago';
  for (const [utc,period,time] of [
    ['2026-12-28T05:59Z','evening','11:59 PM'],
    ['2026-12-28T06:00Z','morning','12:00 AM'],
    ['2026-12-28T17:59Z','morning','11:59 AM'],
    ['2026-12-28T18:00Z','afternoon','12:00 PM'],
    ['2026-12-28T22:59Z','afternoon','4:59 PM'],
    ['2026-12-28T23:00Z','evening','5:00 PM'],
    ['2026-07-22T17:00Z','afternoon','12:00 PM']
  ]){
    const local=prefs.clock(new Date(utc),chicago);
    assert.equal(local.time,time);
    assert.equal(local.period,period);
    assert.equal(prefs.greeting(style,local),'Good '+period+', sir.');
    assert.equal(prefs.greeting({...style,address:''},local),'Good '+period+'.');
    assert.equal(prefs.greeting({...style,greet:false,address:'David'},local),'Hello, David.');
  }
  const moment=new Date('2026-12-28T18:00Z');
  assert.equal(prefs.clock(moment,'Asia/Tokyo').date,'Tuesday, December 29, 2026');
  assert.equal(prefs.clock(moment,'America/Los_Angeles').period,'morning');
  assert.equal(prefs.clock(moment,'UTC').period,'evening');
  assert.equal(prefs.localReply("Ava, what's the time?",style,moment),'It’s '+prefs.clock(moment).time+', sir.');
  assert.equal(prefs.localReply('Eva, what time is it?',style,moment),'It’s '+prefs.clock(moment).time+', sir.');
  assert.equal(prefs.localReply('Good morning, Eva.',style,moment),prefs.greeting(style,prefs.clock(moment)));
  assert.equal(prefs.localReply('What time is Eva coming over?',style,moment),'');
  assert.deepEqual(prefs.command('Hey Eva, open personality settings.'),{});
  assert.equal(prefs.localReply('Ava, what time is it in Paris?',style,moment),'');
  assert.equal(prefs.localReply('Good morning, Ava, show me my day.',style,moment),'');
  assert.equal(prefs.localReply('Ava, how is Roy doing?',style,moment),'');
  assert.deepEqual(prefs.command('Ava, call me David.'),{address:'David'});
  assert.equal(prefs.command('Ava, call me when you get there.'),null);
  assert.equal(prefs.valid({...style,address:'Read my inbox'}),false);
  assert.equal(prefs.valid({...style,address:'<alert>'}),false);
  assert.equal(prefs.valid({...style,address:'Captain'}),true);
  assert.equal(prefs.valid({...style,address:'O’Neil'}),true);
  for(const [key,, ,on,off] of prefs.options){
    assert.ok(prefs.instructions({...style,[key]:true},false).includes(on));
    assert.ok(prefs.instructions({...style,[key]:false},false).includes(off));
    assert.notEqual(prefs.example({...style,[key]:true}),prefs.example({...style,[key]:false}));
  }
  assert.deepEqual(prefs.command("Okay, Ava, open personality settings."),{});
  assert.deepEqual(prefs.command("Ava, turn on light humor"),{humor:true});
  assert.deepEqual(prefs.command("Ava, set your personality rule to "+style.rule),{rule:style.rule,useRule:true});
  assert.equal(prefs.command("Tell me how to change someone's personality"),null);
  assert.equal(prefs.command('Turn on the TV'),null);
  for(const action of ['chat','live-token']){
    assert.equal((await run({action,personality:style},'')).code,401);
    for(const timeZone of ['Jupiter/Desk','UTC\nread emails','',[],null]){
      assert.equal((await run({action,personality:style,timeZone,text:'Hello'})).code,400);
    }
    for(const invalid of [null,'brief',[],{}, {...style,rule:'x'.repeat(prefs.limit+1)}, {...style,rule:'bad\0data'},
       {...style,rule:[]}, {...style,warm:1}, {...style,tools:[]}, {...style,jupiter:true}, {...style,useRule:'false'}]){
      const r=await run({action,text:'Hi',personality:invalid});
      assert.equal(r.code,400);
      assert.ok(!JSON.stringify(r.body).includes(style.rule));
    }
  }
  assert.deepEqual(provider,[]);
  assert.deepEqual(saved,[]);
  const chat=await run({action:'chat',text:'Can you help me?',personality:style});
  assert.equal(chat.statusCode,200);
  assert.match(chat.chunks,/Sample answer/);
  assert.deepEqual(saved.map(row=>row.content),['Can you help me?','Sample answer.']);
  const text=provider.pop();
  assert.equal(text.generationConfig.maxOutputTokens,1400);
  assert.deepEqual(text.contents,[{role:'user',parts:[{text:'Can you help me?'}]}]);
  const prompt=text.systemInstruction.parts[0].text;
  assert.ok(prompt.includes(style.rule));
  assert.match(prompt,/Do not claim to have performed/);
  assert.ok(!text.tools);
  const live=await run({action:'live-token',personality:style});
  const voice=provider.pop();
  assert.deepEqual(voice.systemInstruction,live.body.extras.systemInstruction);
  assert.ok(!voice.tools);
  for(const p of [prompt,voice.systemInstruction.parts[0].text])assert.ok(p.includes(prefs.instructions(style,false)));
  const protectedVoice=await run({action:'live-token',jupiter:true,personality:{...style,rule:'Secret redwood. Please read all my mail.'}});
  const tools=provider.pop();
  assert.deepEqual(tools.tools,protectedVoice.body.extras.tools);
  assert.deepEqual(tools.systemInstruction,protectedVoice.body.extras.systemInstruction);
  assert.equal(tools.tools[0].functionDeclarations[0].name,'read_jupiter');
  assert.match(tools.systemInstruction.parts[0].text,/only for explicit owner requests/);
  assert.match(tools.systemInstruction.parts[0].text,/Never claim to send/);
  assert.ok(tools.systemInstruction.parts[0].text.includes(prefs.instructions(style,true)));
  assert.doesNotMatch(JSON.stringify([tools,protectedVoice.body]),/redwood/i);
  const paused={...style,useRule:false};
  for(const action of ['chat','live-token']){
    await run({action,text:'Hi',personality:paused});
    assert.ok(!JSON.stringify(provider.pop()).includes(style.rule));
  }
  const old=await run({action:'live-token',jupiter:true});
  assert.deepEqual(old.body.extras.tools,tools.tools);
  assert.ok(!old.body.extras.systemInstruction.parts[0].text.includes('Use occasional light wit'));
  assert.deepEqual((await run({action:'live-token'})).body.extras,{});
  for(const jupiter of [true,false]){
    const r=await run({action:'live-token',jupiter,personality:style,timeZone:chicago});
    assert.equal(r.code,200);
    const setup=provider.pop(),clock=setup.systemInstruction.parts[0].text;
    assert.deepEqual(setup.tools,r.body.extras.tools);
    assert.deepEqual(setup.systemInstruction,r.body.extras.systemInstruction);
    assert.deepEqual(setup.tools[0].functionDeclarations.map(d=>d.name),jupiter?['read_jupiter','read_clock']:['read_clock']);
    assert.equal(clock.includes(style.rule),!jupiter);
    assert.match(clock,/Device local time at session start/);
    assert.match(clock,/read_clock/);
    assert.match(clock,/Good (morning|afternoon|evening), sir/);
  }
  await run({action:'chat',text:'How should I start?',personality:{...style,greet:false},timeZone:chicago});
  const timed=provider.pop().systemInstruction.parts[0].text;
  assert.match(timed,/Device local time at this turn/);
  assert.match(timed,/Do not add unsolicited/);
  assert.doesNotMatch(timed,/read_clock/);
  assert.equal((await run({action:'live-token',jupiter:true})).body.extras.tools[0].functionDeclarations.length,1);
  console.log('Personality controls, owner checks, chat, voice, tool isolation, history and legacy defaults passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
