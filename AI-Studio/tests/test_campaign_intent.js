const assert=require('node:assert/strict');
const parse=require('../campaign-intent');
const base={active:true,project:true,editor:'',folderName:'Blue Coast Studio',assistantName:'Ava',inquiry:true,topic:'coastal guides'};
const expected=(focus,topic='',channel)=>({action:'investigate',value:{topic,focus,...(channel?{channel}:{})}});
for(const [text,answer] of [
 ["Okay, Ava, let's go down that coastal guides rabbit hole. Find out where Blue is actually ranking, who's beating him and what they're doing that we're not.",expected('overview','coastal guides')],
 ["Hey Ava, let's go down the trail photography rabbit hole",expected('overview','trail photography')],
 ['Who is beating him?',expected('competitors')],['Who is outranking us?',expected('competitors')],
 ['What are we missing?',expected('gaps')],['What should we do next?',expected('actions')],
 ['What are we already doing?',expected('proof')], ["What’s working?",expected('performance')],
 ['Show your sources',expected('proof')],['What changed since last time?',expected('changes')],
 ['Where is Blue actually ranking?',expected('ranks')],
 ['How are his videos doing?',expected('performance','','video')],
 ['What does his video metrics look like?',expected('performance','','video')],
 ['How is Pinterest doing?',expected('performance','','pinterest')],
 ['How is YouTube performing?',expected('performance','','youtube')],
 ['How is Bluesky doing?',expected('performance','','bluesky')],
 ['How is Reddit doing?',expected('performance','','reddit')],
 ['How is Twitch doing?',expected('performance','','twitch')],
 ['How is Etsy doing?',expected('performance','','etsy')],
 ['How is the website doing?',expected('performance','','website')],
 ["Let's go down the rabbit hole",expected('overview')]
])assert.deepEqual(parse(text,base),answer,text);
for(const editor of ['','research','inquiry','performance'])assert.deepEqual(parse('Who is beating him?',{...base,editor}),expected('competitors'));
for(const editor of ['draft','new','save','sources','seo','keywords'])assert.equal(parse('Who is beating him?',{...base,editor}),null,editor);
for(const text of ['Show rankings','Show opportunities','Show sources','Show links','open my email',
 'Who is beating him and publish the result', 'How is Pinterest doing and post it',
 'Where is Other actually ranking?',"How is Other's video doing?",'Go down the inbox rabbit hole',
 'What is the weather?', 'Send the sources', ''])assert.equal(parse(text,base),null,text);
assert.equal(parse('Who is beating him?',{...base,inquiry:false}),null);
assert.equal(parse('Show your sources',{...base,inquiry:false}),null);
assert.equal(parse('How is Pinterest doing?',{...base,active:false}),null);
assert.deepEqual(parse('How is Pinterest doing?',{...base,inquiry:false}),expected('performance','','pinterest'));
assert.equal(parse('Where is Other ranking?',{...base,folderName:''}),null);
assert.equal(parse(null,base),null);
const plan={action:'buildRankPlan'};
const command='Ava, build me a plan to get Blue into the top 3.';
for(const state of [{inquiry:false},{board:true},{editor:'research'},{editor:'inquiry'}]){
  const ctx={...base,...state};
  assert.deepEqual(parse(command,ctx),plan);
  assert.deepEqual(parse('Okay Ava, could you please make a plan to get Blue Coast in to the top three?',ctx),plan);
  assert.deepEqual(parse('Build us a plan to move Blue Coast Studio into the top-three',ctx),plan);
  assert.deepEqual(parse('Create a plan to get into the top 3',ctx),plan);
  assert.deepEqual(parse('Build a top three plan',ctx),plan);
  assert.deepEqual(parse('Hey Ava, build me a plan to get him into the top three for 18 mile trail guides River City.',ctx),
    {...plan,value:'18 mile trail guides River City'});
}
for(const state of [{active:false},{folderName:''},{editor:'draft'},{editor:'performance'},{editor:'seo'}])
  assert.equal(parse(command,{...base,...state}),null);
for(const text of ['Build me a plan to get Red into the top 3','Build a plan to get Blue Ridge into the top three',
  'Build a plan to get him into the top 30','Build a plan to get us into the top three and publish it',
  'Build a plan to get Blue into the top 3 for trail guides and show sources',
  'Build a plan to get him into the top three for guides then send it','Build a top three plan for ' + 'x'.repeat(161)])
  assert.equal(parse(text,{...base,editor:'inquiry'}),null,text);
console.log('PASS inquiry grammar, context, channels and isolation');
