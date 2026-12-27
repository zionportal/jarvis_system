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

// Match the Cabinet routing order for both typed questions and local dictation.
const commandParser=require('../campaign-commands');
const route=(text,ctx)=>parse(text,ctx)||commandParser(text,ctx);
const discover={action:'discoverKeywords'};
for(const ctx of [{active:true},{...base,board:true},{...base,editor:'research'},
  {...base,editor:'seo'},{...base,editor:'inquiry'},{...base,editor:'discovery',discovery:true}]){
  for(const [text,value] of [
    ['Ava, what keywords are we missing in River City, Georgia?', 'River City, Georgia'],
    ['Show keyword demand and rankings in River City, Georgia.', 'River City, Georgia'],
    ['Okay Ava. Show me key word demand and rankings. In River City? Georgia.', 'River City, Georgia'],
    ['Prioritize our keyword opportunities near Blue Sky.', 'Blue Sky'],
    ['Ava. What keywords are we missing in River City? Georgia.', 'River City, Georgia'],
    ['Okay. Ava. What key words are we missing? In River City Georgia.', 'River City Georgia'],
    ['which search terms are we missing near St. Cloud, OR?', 'St. Cloud, OR'],
    ['Could you please tell me what local keywords we’re missing for Blue Sky?', 'Blue Sky'],
    ["Which keywords aren't we tracking in O’Dell, WA, please?", "O'Dell, WA"],
    ['Ava, find keyword gaps around São Vale.', 'São Vale']
  ])assert.deepEqual(route(text,ctx),{...discover,value},text);
  for(const text of ['What keywords are we missing?', 'Which keywords are we not tracking?',
    'Ava, which keyword opportunities should we go after first?', 'Prioritize our keyword opportunities',
    'Show keyword priorities', 'Compare the ten keyword opportunities', 'Compare the 10 keyword opportunities',
    'Show keyword demand and rankings', 'Ava, let’s compare those ten opportunities.',
    'Show me our keyword gaps', 'Discover untracked keywords'])
    assert.deepEqual(route(text,ctx),discover,text);
}
for(const ctx of [{active:false,project:true},...['draft','new','keywords','measurement','note','rankEdit'].map(editor=>({...base,editor}))])
  assert.equal(route('What keywords are we missing in River City?',ctx),null,ctx.editor);
for(const text of ['What keywords are we missing in River City and show sources?',
  'Show keyword demand and rankings in River City and track this keyword',
  'Show keyword priorities then open the inbox', 'Compare the ten keyword opportunities and publish them',
  'Prioritize our keyword opportunities in River City; show sources',
  'What keywords are we missing and track this keyword?', 'What keywords are we missing in River City, then email it?',
  'What keywords are we missing in River City? Open the inbox', 'What keywords are we missing in',
  'What keywords are we missing in River City; add an angle', 'What keywords are we missing in '+'a'.repeat(161),
  'What keywords are we missing in River City\nSave changes', 'What keywords is Other Project missing?'])
  assert.equal(route(text,{...base,editor:'inquiry'}),null,text);
assert.deepEqual(route('Show opportunities',base),{action:'researchGaps'});
assert.deepEqual(route('Show missing keywords',{...base,editor:'seo'}),{action:'seoMissing'});
assert.deepEqual(route('What do you recommend?',base),expected('actions'));
assert.deepEqual(route('Where do we rank?',base),expected('ranks'));
assert.deepEqual(route('Where do we rank for this keyword?',{...base,editor:'inquiry'}),expected('ranks','this keyword'));
for(const text of ['Show priorities', 'Show demand and rankings', 'Which opportunities should we go after first?',
  'Which ones should we go after first?', 'What is the search volume?', 'How many people are searching for this?'])
  assert.equal(route(text,base),null,text);
const discovery={...base,editor:'discovery',discovery:true};
for(const [text,answer] of [
  ['Show opportunity two', {action:'discoveryPick',value:2}],
  ['Tell me about number two.', {action:'discoveryPick',value:2}],
  ['Ava, show me opportunity number 12.', {action:'discoveryPick',value:12}],
  ['What do you recommend?', {action:'discoveryRecommend'}],
  ['Which ones should we go after first?', {action:'discoveryRecommend'}],
  ['Where do we rank?', {action:'discoveryRead'}],
  ['Ava, where do we rank for this keyword?', {action:'discoveryRead'}],
  ['How many people are searching for this?', {action:'discoveryRead'}],
  ['What is the search volume?', {action:'discoveryRead'}],
  ['What’s the search volume for this key word?', {action:'discoveryRead'}],
  ['Why this one?', {action:'discoveryWhy'}],
  ['Next opportunity', {action:'discoveryNext'}],
  ['Previous opportunity', {action:'discoveryPrevious'}],
  ['Track this keyword.', {action:'discoveryTrack'}],
  ['Track opportunity two.', {action:'discoveryTrack',value:2}],
  ['Ava, read that back.', {action:'discoveryRead'}],
  ['Stop.', {action:'discoveryStop'}],
  ['Back to campaign.', {action:'discoveryClose'}]
]){
  for(const editor of ['','research','inquiry','discovery'])
    assert.deepEqual(route(text,{...discovery,editor}),answer,text);
  for(const ctx of [base,{...discovery,active:false},{...discovery,discovery:'true'},{...discovery,editor:'draft'}])
    assert.notEqual(route(text,ctx)?.action,answer.action,text);
}
for(const text of ['Show opportunity zero', 'Tell me about number 1001', 'Track opportunity -2',
  'Where do we rank for another keyword?', 'What is the search volume for another project?',
  'How many people are searching for this and add an angle?', 'Which ones should we go after first and save?',
  'Track opportunity 2.5', 'Track this keyword and save changes', 'Track opportunity two and send it',
  'Track opportunity two. Track opportunity two.', 'Track this\nkeyword', 'Stop and publish', 'Save changes'])
  assert.equal(route(text,discovery),null,text);
console.log('PASS keyword discovery, one-based follow-ups, panel scope and compound guards');

const movement={...base,editor:'movement',movement:true};
const edits=['draft','keywords','new','rankEdit','performance','note','measurement','sources'];
for(const [text,action] of [
  ['Show keyword movement','movementAll'],
  ['Ava, which keywords moved up or down?', 'movementAll'],
  ['Which keywords moved up or down and what should we tackle next?', 'movementAll'],
  ['Tell me which keywords moved up or down and what we should tackle next.', 'movementAll'],
  ['Okay. Ava. Could you please show me which key words moved up or down? And what should we tackle next?', 'movementAll'],
  ['Show ranking changes', 'movementAll'],
  ['Show our keyword ranking changes', 'movementAll'],
  ['Which keywords moved up?', 'movementUp'],
  ['What search terms have moved up?', 'movementUp'],
  ['Which keywords moved down?', 'movementDown'],
  ['Which of our keywords went down?', 'movementDown'],
  ['What keywords should we tackle next?', 'movementNext'],
  ['Which keyword should I work on next?', 'movementNext']
]){
  for(const ctx of [{active:true},base,{...base,editor:'inquiry'},{...base,editor:'research'},
    {...base,editor:'seo'},discovery,movement])assert.deepEqual(route(text,ctx),{action},text);
  for(const ctx of [{active:false,project:true},{editor:'movement',active:true},
    ...edits.map(editor=>({...movement,editor}))])assert.equal(route(text,ctx),null,text);
}
for(const [text,action] of [
  ['What should we tackle next?', 'movementNext'],['Show gains', 'movementUp'],
  ['Show drops', 'movementDown'],['Show all', 'movementAll'],
  ['Ava, read that back.', 'movementRead'],['Back to campaign', 'movementClose'],['Stop', 'movementStop']
]){
  for(const editor of ['', 'movement','discovery','inquiry','research','seo'])
    assert.deepEqual(route(text,{...movement,editor,discovery:true}),{action},text);
  for(const ctx of [base,discovery,{...movement,active:false},{...movement,movement:'true'},
    ...edits.map(editor=>({...movement,editor}))])assert.notEqual(route(text,ctx)?.action,action,text);
}
for(const text of ['Show keyword movement in Lake Town', 'Show ranking changes for Red',
  'Which keywords moved up or down for another project?', 'Which of Red’s keywords moved up?',
  'What keywords should we tackle next for another account?', 'Show gains and save changes',
  'Which keywords moved up and send a message?', 'Show keyword movement and open email',
  'Show drops for another campaign', 'Show ranking changes\nSave changes', 'Show\ngains',
  'Read that back and publish it', 'Stop and delete it', 'Track this keyword', 'Save changes'])
  assert.equal(route(text,movement),null,text);
for(const text of ['Show keyword movement for Red', 'Which keywords moved up in Lake Town?',
  'What keywords should we tackle next for another account?', 'Which keywords moved down and open email?'])
  for(const ctx of [base,discovery,{...base,editor:'inquiry'}])assert.equal(route(text,ctx),null,text);
assert.deepEqual(route('Show keyword priorities',movement),discover);
assert.deepEqual(route('Read that back',discovery),{action:'discoveryRead'});
assert.deepEqual(route('What changed?',{...base,editor:'inquiry'}),expected('changes'));
assert.deepEqual(route('Save changes',{...movement,editor:'keywords'}),{action:'saveChanges'});
console.log('PASS ranking movement, read-only commands, panel ownership and explicit scope');
