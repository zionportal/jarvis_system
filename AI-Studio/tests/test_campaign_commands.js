const assert=require('node:assert/strict');
const parse=require('../campaign-commands');
const active={active:true,project:true,editor:'',board:false};
const project={...active,active:false};
const outside={...project,project:false};
const editor={...active,editor:'draft'};
for(const [input,expected] of [
 ['Open Blue Coast Report campaign tracker',{action:'openProject',value:'Blue Coast Report'}],
 ['Open Blue Coast Report campaign',{action:'openProject',value:'Blue Coast Report'}]
])assert.deepEqual(parse(input,outside),expected,input);
for(const [input,expected] of [
 ['open campaign tracker',{action:'openTracker'}],['show campaigns',{action:'showCampaigns'}],
 ['close campaign',{action:'closeCampaign'}],['show project notebook',{action:'closeCampaign'}],
 ['open notebook',{action:'closeCampaign'}],['pick campaign',{action:'showCampaigns'}],
 ['explode',{action:'explode'}],['gather',{action:'gather'}],
 ['create an article',{action:'format',value:'article'}],['open audio',{action:'format',value:'audio'}],
 ['create a video',{action:'format',value:'video'}],['open thumbnail',{action:'format',value:'thumb'}],
 ['make a blog image',{action:'format',value:'blog'}],['make a Pinterest pin',{action:'format',value:'pin'}],
 ['play preview',{action:'playPreview'}],['pause preview',{action:'pausePreview'}],
 ['edit script',{action:'editScript'}],['save video draft',{action:'saveDraft',value:'video'}],
 ['save draft',{action:'saveDraft'}],['mark ready for review',{action:'markReady'}],
 ['show campaign plan',{action:'showPlan'}],['research keywords',{action:'researchKeywords'}],
 ['add keyword',{action:'researchKeywords'}],['track keyword Car Crash',{action:'trackKeyword',value:'Car Crash'}],
 ['select keyword two',{action:'selectKeyword',value:1}],['show angles',{action:'showAngles'}],
 ['select angle 1',{action:'selectAngle',value:0}],['add angle What happens next?',{action:'addAngle',value:'What happens next?'}],
 ['show sources',{action:'showSources'}],['link source 1',{action:'linkSource',value:0}],
 ['link file one',{action:'linkSource',value:0}],['open source 1',{action:'openSource',value:0}],
 ['choose campaign two',{action:'chooseCampaign',value:1}],['add campaign',{action:'addCampaign'}],
 ['record rank eight',{action:'recordRank',value:8}],['record rank',{action:'recordRank'}],
 ['campaign note',{action:'openNote'}],['change crop',{action:'changeCrop'}],
 ['open in audio studio',{action:'openAudioStudio'}]
])assert.deepEqual(parse(input,active),expected,input);
for(const [input,expected] of [
 ['set the headline to A Better Day.',{action:'setHeadline',value:'A Better Day.'}],
 ['set headline to Please save changes',{action:'setHeadline',value:'Please save changes'}],
 ['set the script to A Sample Script',{action:'setScript',value:'A Sample Script'}],
 ['set campaign name to New Name',{action:'setName',value:'New Name'}],
 ['set market to River City, GA',{action:'setMarket',value:'River City, GA'}],
 ['set keyword to car accident lawyer',{action:'setKeyword',value:'car accident lawyer'}],
 ['set angle to What next?',{action:'setAngle',value:'What next?'}],
 ['set note to Draft note',{action:'setNote',value:'Draft note'}],
 ['set date to 2027-01-02',{action:'setDate',value:'2027-01-02'}],
 ['save changes',{action:'saveChanges'}],['save plan',{action:'saveChanges'}],
 ['save edits',{action:'saveChanges'}],['cancel',{action:'cancel'}]
])assert.deepEqual(parse(input,editor),expected,input);
assert.deepEqual(parse('Hey Ava, could you please show campaigns?',project),{action:'showCampaigns'});
for(const input of ['open my email','open Audio Studio','publish video','send email','delete campaign',
 'save draft and then publish','open video and then send email','open source 0','select angle 0',
 'select keyword -1','record rank zero','select source one','open campaign tracker and send email',
 'track keyword','set the headline to hello','cancel'])assert.equal(parse(input,active),null,input);
assert.equal(parse('set date to tomorrow',editor),null);
assert.equal(parse('save changes and then publish',editor),null);
assert.equal(parse('Set date to 2028-02-29 and then publish',editor),null);
assert.deepEqual(parse('Set date to January 5th, 2027.',editor),{action:'setDate',value:'2027-01-05'});
assert.deepEqual(parse('Set date to 2027-01-05.',editor),{action:'setDate',value:'2027-01-05'});
assert.deepEqual(parse('Set date to February 28, 2021',editor),{action:'setDate',value:'2021-02-28'});
// A century year has a leap day only when it is divisible by 400.
assert.deepEqual(parse('Set date to 2000-02-29',editor),{action:'setDate',value:'2000-02-29'});
assert.equal(parse('Set date to 1900-02-29',editor),null);
for(const input of ['Set date to 2028-02-29','Set date to February 29th, 2028.']){
  assert.deepEqual(parse(input,editor),{action:'setDate',value:'2028-02-29'},input);
}
assert.equal(parse('Set date to February 29th, 2027.',editor),null);
assert.equal(parse('Set date to 2027-02-29',editor),null);
assert.equal(parse('Set date to April 31st, 2028.',editor),null);
assert.equal(parse('Set date to March 32nd, 2027',editor),null);
assert.equal(parse('open campaign tracker',outside),null);
assert.equal(parse('show sources',project),null);
assert.equal(parse('show campaign plan',editor),null);
console.log('PASS campaign command routing and isolation');
for(const [input,expected] of [
 ['download',{action:'download'}],['download video',{action:'download'}],['export image',{action:'download'}],
 ['edit draft',{action:'editScript'}],['edit headline',{action:'editScript'}],['edit article',{action:'editScript'}],
 ['add an angle',{action:'addAngle'}],['unlink source 2',{action:'unlinkSource',value:1}],
 ['search sources for Lighthouse',{action:'filterSources',value:'Lighthouse'}],
 ['select keyword 20',{action:'selectKeyword',value:19}]
])assert.deepEqual(parse(input,active),expected,input);
assert.equal(parse('add angle '+('x'.repeat(230)),active).value.length,200);
for(const [input,expected] of [
 ['set rank to eight',{action:'setRank',value:8}],['set status to ready',{action:'setStatus',value:'ready'}],
 ['set status to planned',{action:'setStatus',value:'planned'}],['set status to draft',{action:'setStatus',value:'draft'}],
 ['clear date',{action:'setDate',value:''}]
])assert.deepEqual(parse(input,editor),expected,input);
assert.deepEqual(parse('set campaign name to Demo',{...project,editor:'new'}),{action:'setName',value:'Demo'});
for(const [picker,input,expected] of [
 ['sources','search sources for One',{action:'filterSources',value:'One'}],
 ['sources','link source 1',{action:'linkSource',value:0}],
 ['sources','unlink source 1',{action:'unlinkSource',value:0}],
 ['sources','open source 1',{action:'openSource',value:0}],
 ['sources','open video',{action:'format',value:'video'}],
 ['campaigns','choose campaign two',{action:'chooseCampaign',value:1}],
 ['angles','select angle 1',{action:'selectAngle',value:0}],
 ['keywords','select keyword 20',{action:'selectKeyword',value:19}],
 ['plan','cancel',{action:'cancel'}]
])assert.deepEqual(parse(input,{...active,editor:picker}),expected,input);
assert.equal(parse('show my email',{...active,editor:'sources'}),null);
assert.equal(parse('link source 1 and send email',{...active,editor:'sources'}),null);
assert.equal(parse('set rank to zero',editor),null);
assert.equal(parse('set status to published',editor),null);
console.log('PASS expanded campaign voice commands and picker contexts');
assert.deepEqual(parse('Open campaign tracker',{...outside,home:true}),{action:'openTracker'});
assert.deepEqual(parse('Gather the board.',active),{action:'gather'});
assert.deepEqual(parse('Fold the board up',active),{action:'gather'});
assert.equal(parse('review draft',editor),null);
assert.deepEqual(parse('review draft',active),{action:'markReady'});
for(const type of ['sources','keywords','draft','note','rank','new']){
  assert.deepEqual(parse('Save changes.',{...active,editor:type}),{action:'saveChanges'});
}

// The reviewed examples double as regression cases. No model supplies the expected action.
const examples=require('./local_models/command_cases.json');
for(const split of Object.values(examples)){
  for(const [action,phrases] of Object.entries(split)){
    const context=['cancel','saveChanges','null'].includes(action)?editor:{...active,board:true};
    for(const phrase of phrases){
      assert.deepEqual(parse(phrase,context),action==='null'?null:{action},phrase);
    }
  }
}
console.log('PASS reviewed campaign command examples');
const seo={...active,editor:'seo'};
for(const phrase of ['Show SEO baseline','Check my S.E.O. baseline.', 'Open SEO intelligence','Show me Google Search Console performance']){
  assert.deepEqual(parse(phrase,active),{action:'showSeoBaseline'});
  assert.equal(parse(phrase,editor),null);
  assert.equal(parse(phrase,outside),null);
}
for(const [phrase,action] of [['Show reported keywords','seoReported'],['Show pending keywords','seoMissing'],
  ['Show all keywords','seoAll'],['Review H1','seoReview'],['Show heading issues','seoReview'],
  ['Refresh SEO baseline','seoRefresh'],['Close baseline','cancel']]){
  assert.deepEqual(parse(phrase,seo),{action});
}
assert.deepEqual(parse('Select keyword twenty',seo),{action:'selectKeyword',value:19});
for(const phrase of ['Save changes','Select keyword 0','Show missing keywords and publish','Set rank to five']){
  assert.equal(parse(phrase,seo),null);
}
console.log('PASS read-only search report commands');

const research={...active,editor:'research'};
for(const [phrase,expected] of [
  ['Ava, show me the rankings.',{action:'researchKeywords'}],
  ['Show rankings. Show rankings.',{action:'researchKeywords'}],
  ['Show opportunities',{action:'researchGaps'}],
  ['Show conflicts',{action:'researchReview'}],
  ['Inspect keyword fourteen',{action:'inspectKeyword',value:13}],
  ['Where do we rank for river tours?',{action:'researchFilter',value:'river tours'}],
  ['Research coastal walks',{action:'researchFilter',value:'coastal walks'}],
  ['Refresh rankings',{action:'refreshResearch'}]
]){
  for(const context of [active,research])assert.deepEqual(parse(phrase,context),expected,phrase);
  for(const context of [editor,outside])assert.equal(parse(phrase,context),null,phrase);
}
for(const [phrase,expected] of [
  ['Compare site one',{action:'compareSite',value:0}],
  ['Open related keyword two',{action:'relatedTerm',value:1}],
  ['Go back',{action:'researchBack'}],
  ['Show Drive ideas',{action:'driveIdeas'}],
  ['Open suggested page',{action:'openResearchPage'}],
  ['Show sources',{action:'researchFiles'}],
  ['Work on this keyword',{action:'workKeyword'}],
  ['Add a note',{action:'researchNote'}],
  ['Add an angle',{action:'researchAngle'}],
  ['Show Search Console',{action:'showSeoBaseline'}]
])assert.deepEqual(parse(phrase,research),expected,phrase);
for(const phrase of ['Compare site zero','Inspect keyword zero','Work on this keyword and publish','Save changes','Record rank four',
  'Save changes. Save changes.', 'Show rankings. Add a note.', 'Show rankings. Show conflicts.'])
  assert.equal(parse(phrase,research),null,phrase);
console.log('PASS scoped keyword research commands');
