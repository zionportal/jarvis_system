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
  'Check my calendar on Saturday', 'What is a meeting?', '/inbox is:unread', 'Start OAuth', 'Check my files'
]) assert.equal(parse(unsupported),null,unsupported);
console.log('PASS: calendar and inbox questions, combined reads, ambiguous and unsupported requests');
