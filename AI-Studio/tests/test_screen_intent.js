// Offline parity checks for the text box and local speech transcript.
const assert=require('node:assert/strict');
global.window={};
const {parse}=require('../screen-intent');
assert.equal(window.StudioScreenIntent.parse,parse);

for(const text of [
  "What's connected?",'What’s connected?','Whats connected','What is connected right now?',
  'Which displays are online?','Which screens are connected?', 'What displays are currently connected?',
  'Which of my screens are online?','Show me my connected displays','Tell me what’s connected',
  'What screens are available?', 'Switch displays are online.', 'Show my available screens'
]){
  for(const prefix of ['', 'Ava, ', 'Okay Ava, '])
    assert.deepEqual(parse(prefix+text),{action:'status'},prefix+text);
}

for(const [text,expected] of [
  ['Show screen settings',{action:'settings'}],
  ['Open my screens',{action:'settings'}],
  ['Connect a screen',{action:'settings'}],
  ['Pair a new screen',{action:'settings'}],
  ['Manage displays',{action:'settings'}],
  ['Ava, expand.',{action:'spread',name:''}],
  ['Ava, expand Blue Coast Report',{action:'spread',name:'Blue Coast Report'}],
  ['Expand Blue Coast Report.',{action:'spread',name:'Blue Coast Report'}],
  ["Okay, Ava. Please expand O'Connell & Day.",{action:'spread',name:"O'Connell & Day"}],
  ['Expand Project Atlas',{action:'spread',name:'Project Atlas'}],
  ['Expand Blue Coast Project',{action:'spread',name:'Blue Coast Project'}],
  ['Expand Blue Coast Project across all screens',{action:'spread',name:'Blue Coast Project'}],
  ['Expand across all screens',{action:'spread',name:''}],
  ['Show me the full board',{action:'layout',focus:false}],
  ['Focus the editor',{action:'layout',focus:true}],
  ['Ava, expand Blue Coast Report across all of the screens',{action:'spread',name:'Blue Coast Report'}],
  ["Now, let's expand Blue Coast Report across all of the screens.",{action:'spread',name:'Blue Coast Report'}],
  ['Explode Blue Coast Report on all screens.',{action:'spread',name:'Blue Coast Report'}],
  ['Hey Ava, could you spread Blue Coast Report across both of my displays, please?',{action:'spread',name:'Blue Coast Report'}],
  ['Spread this project across all screens',{action:'spread',name:''}],
  ['Expand the active campaign on both screens',{action:'spread',name:''}],
  ['Could you please expand Blue Coast Report on both displays?',{action:'spread',name:'Blue Coast Report'}],
  ['Gather from all screens',{action:'gather'}],
  ['Ava, stop syncing.',{action:'gather'}],
  ['Stop sharing this campaign',{action:'gather'}],
  ['Ava, gather this project back from all of the screens.',{action:'gather'}],
  ['Connect my Samsung tablet',{action:'settings',target:'tablet'}],
  ['Pair my Roku TV',{action:'settings',target:'tv'}],
  ['Bring back from the TV',{action:'back',from:'tv',target:'laptop',kind:'current'}],
  ['Okay Ava, move this to my TV',{action:'move',target:'tv',kind:'current'}],
  ['Move that up',{action:'move',target:'tv',kind:'current'}],
  ['Send this to the right',{action:'move',target:'tablet',kind:'current'}],
  ['Move this one east',{action:'move',target:'tablet',kind:'current'}],
  ['Move this window north',{action:'move',target:'tv',kind:'current'}],
  ['Move it to the screen above',{action:'move',target:'tv',kind:'current'}],
  ['Move the current view to the screen on my right',{action:'move',target:'tablet',kind:'current'}],
  ['Put Market Radar on the Roku',{action:'copy',target:'tv',kind:'radar'}],
  ['Open my calendar on the Samsung Galaxy tablet',{action:'copy',target:'tablet',kind:'calendar'}],
  ['Hey, Ava. Could you please show me my day on the T.V.?',{action:'copy',target:'tv',kind:'day'}],
  ['Display my contacts on the right screen',{action:'copy',target:'tablet',kind:'contacts'}],
  ['Copy this e-mail to my Samsung tablet',{action:'copy',target:'tablet',kind:'email'}],
  ['Move the email from the TV to the tablet',{action:'move',from:'tv',target:'tablet',kind:'email'}],
  ['Move my inbox from my laptop to the TV',{action:'move',from:'laptop',target:'tv',kind:'mail'}],
  ['Move the TV back to my laptop',{action:'back',from:'tv',target:'laptop',kind:'current'}],
  ['Bring this back',{action:'back',target:'laptop',kind:'current'}],
  ['Bring the calendar back',{action:'back',target:'laptop',kind:'calendar'}],
  ['Bring back the cabinet',{action:'back',target:'laptop',kind:'cabinet'}],
  ['Bring it back from the tablet',{action:'back',from:'tablet',target:'laptop',kind:'current'}],
  ['Move the campaign from the Roku TV to the laptop',{action:'back',from:'tv',target:'laptop',kind:'campaign'}],
  ['Clear both screens',{action:'clear',target:'all'}],
  ['Blank the TV',{action:'clear',target:'tv'}],
  ['Disconnect my tablet',{action:'disconnect',target:'tablet'}],
  ['Disconnect all screens',{action:'disconnect',target:'all'}],
  ['Disconnect my displays',{action:'disconnect',target:'all'}],
  ['Scroll down on my tablet',{action:'page',target:'tablet',delta:1}],
  ['Scroll the TV up',{action:'page',target:'tv',delta:-1}],
  ['Page down on the Roku',{action:'page',target:'tv',delta:1}],
  ['Previous page on the Samsung tablet',{action:'page',target:'tablet',delta:-1}],
  ['Confirm sharing',{action:'approve'}],
  ['Ava, confirm sharing.',{action:'approve'}],
  ['Cancel sharing',{action:'cancel'}],
  ['Ava, remember the Roku TV',{action:'remember',target:'tv'}],
  ['Remember my Samsung tablet',{action:'remember',target:'tablet'}],
  ['The words match.',{action:'match'}],
  ['Reconnect the TV',{action:'reconnect',target:'tv'}],
  ['Forget the tablet',{action:'forget',target:'tablet'}],
  ['Confirm forget',{action:'revoke'}],
  ['Cancel connection',{action:'cancel'}]
])assert.deepEqual(parse(text),expected,text);

for(const [label,kind] of [
  ['this','current'],['my inbox','mail'],['my emails','mail'],['this email','email'],
  ['the focused message','email'],['contacts','contacts'],['calendar','calendar'],
  ['my day overview','day'],['Market Radar','radar'],['the Cabinet','cabinet'],
  ['campaign tracker','campaign'],['Bible Study','study'],['Research Desk','research'],
  ['income ideas','income'],['Audio Studio','audio']
]){
  const expected={action:'copy',target:'tv',kind};
  assert.deepEqual(parse('show '+label+' on tv'),expected,label);
  assert.deepEqual(parse('Okay, Ava. Show '+label+' on my Roku TV, please.'),expected,label);
  assert.equal(parse('Expand '+label),null,label);
}

for(const input of [
  null,undefined,{},[],true,42,'','   ','move this to the TV'+' '.repeat(240),
  'Ava,\nmove this to the TV','Move this to the \u202eTV','"Move this to the TV"',
  'Explode','Gather','Gather the board','Expand this project','Spread my inbox on all screens',
  'Expand?', 'Expand Blue Coast Report?', 'Can you expand Blue Coast Report?',
  'Ava, could you expand Blue Coast Report', 'What if we expand Blue Coast Report?',
  'Expand Blue Coast Report across all screens?', 'Expand on that', 'Expand this folder',
  'Expand it','Expand the campaign','Expand the current project','Expand the editor',
  'Expand two','Expand idea number two','Expand the subject 3','Expand the notebook',
  'Expand my tablet','Expand TV','Expand Blue Coast Report on TV','Expand Blue Coast Report to the right',
  'Expand Blue Coast Report and send email','Expand Blue Coast Report and open calendar',
  'Expand Blue Coast Report then gather','Expand Blue Coast Report and disconnect the tablet',
  'Expand the message from Ava','Expand blue@example.test','Expand https://example.test',
  'Explode Blue Coast Report','Spread Blue Coast Report',
  'Expand this email across all displays','Explode my day on both screens','Spread it across one screen',
  'Ask Ava to expand Blue Coast Report across all screens','Spread the draft on both screens',
  'Spread this project across all screens and confirm sharing','Spread this then delete it across all screens',
  'Gather mail from all screens','Gather the contacts','Gather from one display',
  'Stop syncing my email','Stop sharing this campaign and send that document',
  'Yes','Okay','Approve','Confirm','Confirm sharing?','Cancel','Please confirm sharing',
  'Do not confirm sharing','She said confirm sharing','Confirm sharing and clear the TV',
  'Do the words match?','Words match?','Do not confirm forget','Confirm forget?', 'Forget all my contacts',
  'Remember the TV and send my inbox','Forget the laptop','Reconnect all screens',
  'Open Connections','Show my connections','What services are connected?','Which accounts are online?',
  'Ava, what’s connected to Google?','Which devices are connected?','Is Gmail connected?',
  'What’s online?','Show my connected apps','What’s connected and open my inbox',
  'Which displays are online? Confirm sharing','Set title to what’s connected',
  'Show me my day','Show my inbox','Show market radar','Open settings','Open the Cabinet',
  'Show the next email on the right','Scroll up','Scroll this email down','Page down',
  'Move up','Move to the right','Move that','Move the meeting up','Move my file to the TV',
  'Move the mouse right','Move that to the left','Move that to the TV and tablet',
  'Move this from the Roku to the TV','Move the email from Sam to the tablet',
  'Move this to the TV and open my calendar','Give me instructions to show mail on TV',
  'Write an email to Sam','Send this email to Sam','Send that to Kyle','Send email to TV',
  'Send my draft to the TV','Show this draft on my tablet','Set script to move that up',
  'Send this to the TV@example.org','Show the entire screen on the TV','Clear up',
  'Clear all','Clear laptop','Disconnect','Disconnect my laptop','Disconnect my account',
  'Blank my screen','Scroll the laptop down','Scroll down on both screens','Bring the draft back'
])assert.equal(parse(input),null,String(input));

window.studioCabinet={studyActive:true};
assert.equal(parse('Expand Kings'),null);
assert.deepEqual(parse('Expand Blue Coast Report on both displays'),{action:'spread',name:'Blue Coast Report'});
console.log('Screen routing and confirmation checks passed.');
