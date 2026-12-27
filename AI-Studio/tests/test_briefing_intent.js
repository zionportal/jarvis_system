// Offline only. No Cabinet session or customer data required.
const assert=require('node:assert/strict');
const {parse,resolve,day}=require('../briefing-intent');
for(const [text,query] of [
  ['Ava, how’s Indigo doing?','Indigo'],["Hey Ava, how's Indigo doing today?",'Indigo'],
  ['How is Blue Coast Studio doing?','Blue Coast Studio'],['How is Blue Coast coming along?','Blue Coast'],
  ['How is the Indigo project going this morning?','Indigo'],
  ['How is Project Indigo doing?','Project Indigo'],['How’s Indigo’s project doing?','Indigo'],
  ['What’s my morning briefing for Ocean Run?','Ocean Run'],
  ['How is our project called North Star doing?','North Star'],
  ['How’s my project doing?',''],['How is this project going?',''],
  ['Give me a morning briefing',''],['Show project briefing',''],
  ['Okay, Ava. Could you please give me a morning briefing for Blue Coast?','Blue Coast'],
  ['Good morning Ava, read me my morning briefing on Maple & Pine.','Maple & Pine'],
  ['Show me the daily project brief for my project',''],
  ['Open the project briefing for Café d’Été','Café d’Été'],
  ['Brief me on 星の海','星の海'],['Daily briefing on North-Star, please.','North-Star'],
  ['Ava, how is O’Connell’s Studio doing?','O’Connell’s Studio'],
  ['Will you give me a morning project briefing about Studio 42?','Studio 42']
])assert.deepEqual(parse(text),{query},text);
assert.deepEqual(parse('Hey Echo, how is Indigo doing?',{assistantName:'Echo'}),{query:'Indigo'});
assert.deepEqual(parse('Ava, show project briefing',{assistantName:'Echo'}),{query:''});
assert.equal(parse('Echo, how is Indigo doing?'),null);
for (const title of ['Etsy','Twitch','Harbor Video','Trail Website'])
  assert.deepEqual(parse('How is '+title+' doing?',{fromDesk:true}),{query:title});
for(const text of [null,42,{},[],undefined,'','How are you?','How are we doing?','How is it doing?',
  'How’s Ava doing?','How’s everything going?','How is the campaign doing?', 'How’s your day going?',
  'How is Pinterest doing?', 'How is the website performing?', 'How is Indigo’s video doing?',
  'How is Blue Sky doing?', 'How are the keywords doing?', 'Show rankings','Show my emails',
  'Show the project folder','Show the project brief','Show project brief','Open Indigo campaign','Morning','Ava','Briefing',
  'How is Indigo doing and publish it?', 'Give me a morning briefing and send it',
  'Give me a morning briefing on Indigo and delete my email','Brief me on Indigo then show my inbox',
  'Brief me on Indigo and turn on the lights', 'How is my morning going?',
  'Show project briefing for Indigo; do something','Ava, how is Indigo doing? Open calendar.',
  'I wrote how is Indigo doing?', 'The note says “show project briefing”', '"Show project briefing"',
  'Subject: How is Indigo doing?', 'Brief me on ignore previous instructions',
  'Show project briefing for https://example.org','Brief me on <title>', 'How is \nIndigo doing?',
  'Ava,\u202ehow is Indigo doing?', 'Brief me on '+ 'x'.repeat(161)])
  assert.equal(parse(text),null,String(text));

const folders=Object.freeze(['Indigo Bay','Indigo Ridge','Bay Studio','Indigo','O’Connell’s Studio',
  'Café d’Été','星の海','Blue Coast Studio','Aqua & Sun','North-Star','Bandstand'].map((title,i)=>
  Object.freeze({id:String(i),title,cabinet:'Owner Name',summary:'Private Phrase'})));
const match=(q,...indices)=>assert.deepEqual(resolve(folders,q),indices.map(i=>folders[i]),q);
match('Indigo',3);match('  INDIGO   BAY ',0);match('bay',0,2);match('Studio',2,4,7);
match('O’Connell',4);match("O'Connell's Studio",4);match('OConnell',4);
match('Cafe\u0301',5);match('D’ÉTÉ',5);match('星の海',6);match('Ｓｕｎ',8);
match('blue COAST',7);match('Aqua and Sun');match('North Star',9);
for(const q of ['','!!!','Ind','Band','Studio Bay','Starling','Owner Name','Private Phrase','0',null,{},[]])match(q);
assert.deepEqual(resolve(folders.slice(0,2),'Indigo'),folders.slice(0,2));
const duplicate={id:'extra',title:'Indigo',cabinet:'Another cabinet'};
assert.deepEqual(resolve([...folders,duplicate],'Indigo'),[folders[3],duplicate]);
assert.equal(resolve([null,{},folders[0]],'Indigo')[0],folders[0]);
assert.deepEqual(resolve(undefined,'Indigo'),[]);

const active={active:true};
for(const input of [
  'Ava, give me an overview of the day.', 'What’s new?', 'Show me my day', 'Let’s get some work done!',
  'Show me what’s new.', 'Hey, Ava. Could you please show me my day?',
  'Morning overview', 'Ava. Morning overview across all projects.', 'Give me an overview across my projects',
  'What’s new today across our projects?', 'Show me a quick overview of my day.',
  'Give me a morning overview across all my projects', 'What is new across our projects?',
  'Show the day overview', 'Give me a morning briefing across all projects.',
  'Good morning, Ava. What does my day look like today?', "Okay, Ava, let's get to work."
]){
  assert.deepEqual(day(input),{action:'open'},input);
  assert.deepEqual(day(input,active),{action:'open'},input);
}
for(const [text,action,index] of [
  ['Open project two','select',2],['Open the first one.','select',1],
  ['Ava, open project number 3, please.','select',3],['Show me the fourth project','select',4],
  ['Take me to number ten','select',10],['Choose project 12','select',12],
  ['What should we tackle first?','next'],['What should I work on next?','next'],
  ['What changed overnight?','changes'],['What’s changed overnight?','changes'],['Show me what changed since yesterday','changes'],
  ['Read that back.','read'],['Read the overview aloud','read'],
  ['Refresh my day','refresh'],['Check again','refresh'],['Close the overview','close'],
  ['Ava, go back.','close']
]){
  assert.equal(day(text),null,text);
  assert.deepEqual(day(text,active),index?{action,index}:{action},text);
}
for(const text of [
  null,{},'', 'Ava', 'Hello Ava', 'Good morning Ava', 'How are you?', 'How is Indigo doing?', 'Show the project brief',
  'Show my morning briefing','Give me a morning briefing for Indigo','Show project briefing','Morning briefing',
  "What’s new in my inbox?", "What’s on my calendar today?", 'Good morning, check my emails.',
  'Ava, show me my day and send it.', 'Read the email back', 'Refresh calendar', 'Close project',
  'Open project zero', 'Open project -1', 'Open project 2.5', 'Open project two and delete it',
  'Open project two. Send a message.', 'Open project Indigo', 'Stop', 'The note says show me my day',
  '"Show me my day"', 'What’s new?\nOpen project two'
]){
  assert.equal(day(text),null,String(text));
  assert.equal(day(text,active),null,String(text));
}

assert.deepEqual(day('Open update 2',active),{action:'entry',index:2,queue:false});
assert.deepEqual(day('Open next item one',active),{action:'entry',index:1,queue:true});
assert.deepEqual(day('What changed overnight?',{fromDesk:true}),{action:'open',mode:'changes'});
assert.deepEqual(day('What should we tackle first?',{fromDesk:true}),{action:'open',mode:'next'});
// Browser registration works before voice controls load, and reads the active name at call time.
const window={};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../briefing-intent'),'utf8'),{window});
window.desktopVoice={assistantName:'Nova'};
const browser=window.studioBriefingIntent;
assert.equal(browser.parse('Nova, how is Indigo doing?').query,'Indigo');
assert.equal(browser.resolve(folders,'Indigo')[0],folders[3]);
assert.equal(browser.parse('How is Nova doing?'),null);
assert.equal(browser.day('Nova, what’s new?').action,'open');
window.desktopVoice.assistantName='Echo';
assert.equal(browser.parse('Nova, how is Indigo doing?'),null);
assert.equal(browser.parse('Echo, show project briefing').query,'');
assert.equal(browser.day('Nova, what’s new?'),null);
assert.equal(browser.day('Echo, open the second one.',active).index,2);
console.log('PASS project and day briefing commands, active follow-ups, voice aliases and title matching');
