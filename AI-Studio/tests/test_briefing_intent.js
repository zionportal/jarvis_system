// Offline only. No Cabinet session or customer data required.
const assert=require('node:assert/strict');
const {parse,resolve}=require('../briefing-intent');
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

// Browser registration works before voice controls load, and reads the active name at call time.
const window={};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../briefing-intent'),'utf8'),{window});
window.desktopVoice={assistantName:'Nova'};
const browser=window.studioBriefingIntent;
assert.equal(browser.parse('Nova, how is Indigo doing?').query,'Indigo');
assert.equal(browser.resolve(folders,'Indigo')[0],folders[3]);
assert.equal(browser.parse('How is Nova doing?'),null);
window.desktopVoice.assistantName='Echo';
assert.equal(browser.parse('Nova, how is Indigo doing?'),null);
assert.equal(browser.parse('Echo, show project briefing').query,'');
console.log('PASS project briefing commands, voice alias, title matching and ambiguity');
