const assert=require('node:assert/strict');
global.window={};
require('../quick-voice.js');
const parse=window.quickVoice.parse;
const calendar=query=>({service:'calendar',query});
const inbox={service:'inbox',query:''};
const unread={service:'inbox',query:'is:unread'};
for(const [question,expected] of [
  ['What’s on my calendar?', [calendar('today')]],
  ['What is on my calendar today?', [calendar('today')]],
  ['Ava, what do I have on my calendar tomorrow?', [calendar('tomorrow')]],
  ['What do I have scheduled for tomorrow?', [calendar('tomorrow')]],
  ['Can you check my calendar for the next seven days?', [calendar('week')]],
  ['Show me my schedule this week.', [calendar('week')]],
  ['Check my emails', [inbox]],
  ['Now, let see what the top 5 emails from my inbox look like.', [{...inbox,limit:5}]],
  ["Let's see what the top five emails from my inbox look like.", [{...inbox,limit:5}]],
  ['Show me the five most recent emails in my inbox', [{...inbox,limit:5}]],
  ['What do my top five emails look like?', [{...inbox,limit:5}]],
  ['What are the top five emails in my inbox?', [{...inbox,limit:5}]],
  ['Show my top 5 emails', [{...inbox,limit:5}]],
  ['Show my latest three unread emails', [{...unread,limit:3}]],
  ['Check my calendar and my last two emails', [calendar('today'),{...inbox,limit:2}]],
  ['Ava, go ahead and check on my emails for me.', [inbox]],
  ['Can you pull up my calendar and my emails?', [calendar('today'),inbox]],
  ['Check my calendar and emails.', [calendar('today'),inbox]],
  ['My email.', [inbox]],
  ['Hey Ava, could you please check my e-mail?', [inbox]],
  ['Do I have any unread emails?', [unread]],
  ['Any new emails in my inbox?', [unread]],
  ['What’s on my calendar and check my emails.', [calendar('today'),inbox]],
  ['Check my inbox and then my calendar for tomorrow.', [inbox,calendar('tomorrow')]]
]) assert.deepEqual(parse(question),expected,question);
for(const unsupported of [
  '', 'Today', 'What do I have?', 'What do I have for dinner?', 'Email him now',
  'Remove the next event on my calendar', 'Delete emails', 'Read my calendar and email it to me',
  'Check Gmail and delete the oldest email', 'Check my emails and publish a video', 'Check my email from Tom',
  'Delete my top 5 emails', 'Show my top 5 emails and reply', 'Show me my top 10 emails',
  'Show the last 0 emails', 'Show my latest 5 emails from Sam', 'Send my top 5 emails to Fred',
  'Check my calendar on Saturday', 'What is a meeting?', '/inbox is:unread', 'Start OAuth', 'Check my files'
]) assert.equal(parse(unsupported),null,unsupported);
const field=window.quickVoice.field;
for(const question of ['Show my contacts','Ava, can you open my address book?', 'Bring up my contact list']){
  for(const active of [true,false])assert.deepEqual(field(question,active),{kind:'contacts'});
}
for(const question of ['Remove my contacts','Show my contacts and reply','Email my contacts','Forward to contacts'])
  assert.equal(field(question,true),null);
const view=(key,value)=>({kind:'filter',key,value});
for(const text of ['Show me all my unread emails','All unread','Show me all of my unread','Check my inbox','Show all unread emails','Show me my unread emails','Any new mail?']){
  assert.deepEqual(field(text),{kind:'all'},text);
}
for(const [text,expected] of [
  ['Pin it',{kind:'navigate',value:'pin'}],
  ['Show the next email beside this one',{kind:'navigate',value:'forward',beside:true}],
  ['Bring up the previous email next to it',{kind:'navigate',value:'back',beside:true}],
  ['Pin this email and bring up the next one beside it.',{kind:'navigate',value:'pin-next'}],
  ['Pin one and bring up the next one beside it',{kind:'navigate',value:'pin-next'}],
  ['Hey Ava, pin this one and then show me the next email.',{kind:'navigate',value:'pin-next'}],
  ['Pin this. Bring up the next one.',{kind:'navigate',value:'pin-next'}],
  ['Next one',{kind:'navigate',value:'forward'}],['Previous email',{kind:'navigate',value:'back'}],
  ['Unpin this message',{kind:'navigate',value:'single'}],['Unpin',{kind:'navigate',value:'single'}],
  ['Split view',{kind:'navigate',value:'split'}],['Single view',{kind:'navigate',value:'single'}],
  ['Scroll down',{kind:'navigate',value:'down'}],['Close my inbox',{kind:'dismiss'}],
  ['Only from Nina',view('from','nina')],
  ['Dwindle it down to important emails',view('important',true)],
  ['Narrow them down to the last ten days',view('during','10d')],
  ['Only show me the ones from Nina',view('from','nina')],
  ['Light up this sender',{kind:'sender',exclude:false,highlight:true}],
  ['Highlight promotions',{...view('category','promotions'),highlight:true}],
  ['Light up the ones from Nina',{...view('from','nina'),highlight:true}],
  ['Keep those',{kind:'keep'}],['Clear lights',{kind:'unlight'}],
 ['Just the ones from Ada Lovelace',view('from','ada lovelace')],
  ['Show only emails from nina@example.test',view('from','nina@example.test')],
  ['Just today',view('during','today')],['from yesterday',view('during','yesterday')],
  ['Show the last ten days',view('during','10d')],['Hide promotions',view('hide','promotions')],
  ['Hide the emails from Luis',view('exclude','luis')],['Only important ones',view('important',true)],
  ['Only with attachments',view('attachments',true)],['Subject invoice',view('subject','invoice')],
  ['Show me unread mail about winter',view('subject','winter')],['Only this sender',{kind:'sender',exclude:false}],
  ['Undo that',{kind:'undo'}],['show all unread',{kind:'all'}],['Next page',{kind:'next'}],['Gather',{kind:'gather'}]
]) assert.deepEqual(field(text,true),expected,text);
for(const text of ['Just today','Only from Nina','Undo','Keep those','Light up this sender','Pin it','Pin this email','Split view','Next email','Unpin','Scroll down'])assert.equal(field(text),null,text);
for(const text of ['Mark everything read','delete emails','email Fred','archive mail','show emails and delete them',
  'Pin this and send the next message','Pin this and delete it','Next email and mark it read',
  'reply to all','from a OR in:trash','Show my top five emails','Check my calendar'])assert.equal(field(text,true),null,text);
for(const [text,bucket] of [
  ['Which emails need a reply?','reply'],['Show me emails that need my attention','attention'],
  ['What needs my attention?','attention'],['Show me routine emails','routine'],
  ['Which emails need to reply?', 'reply'],['Which messages need to respond?', 'reply'],
  ['Do I have any emails that need a reply?', 'reply'],['Do any of my emails need attention?', 'attention'],
  ['Check my emails for review','review'],['Show emails I need to reply to','reply']
]) assert.deepEqual(field(text),{kind:'filter',key:'bucket',value:bucket},text);
for(const text of ['Reply to my emails','Send a reply','Show routine emails then delete them',
  'Which emails need to reply and send them','Reply to emails that need to reply',
  'Reply to all emails that need a reply'])assert.equal(field(text,true),null,text);
console.log('PASS: calendar and inbox questions, combined reads, ambiguous and unsupported requests');
