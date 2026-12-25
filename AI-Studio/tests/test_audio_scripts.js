// Keep script structure and casting testable without a browser or a provider.
const assert = require('node:assert/strict');
global.window = {addEventListener(){}};
require('../audio-scripts.js');
require('../audio-engine.js');
const {blank,plain,parseDialogue,validScript,starters} = window.audioScripts;
const {localCopy,billable} = window.audioEngine;

for (const p of starters) {
  validScript(p);
  if (p.turns) assert.deepEqual(parseDialogue(plain(p),p.cast,p.mode),
    {mode:p.mode,cast:p.cast,turns:p.turns});
}
assert.equal(blank('narration').voice,'Zira');
assert.deepEqual(blank('podcast').cast.map(s=>s.voice),['Zira','David']);
const solo = blank('story');
assert.equal(solo.cast.length,1);
assert.throws(()=>validScript(solo),/empty story lines/);
solo.turns[0].text = 'That night, rain began to fall.';
validScript(solo);
const cast = [{name:'Narrator',voice:'David'},{name:'Jo',voice:'Zira'}];
const parse = text=>parseDialogue(text,cast,'story');
const text = "# Dawn\nNarrator: It was time.\nJo: Try this.\n  Even here: this is the same turn.\n# Night\nAna: Home!";
const story = parse(text.replace(/\n/g,'\r\n'));
assert.equal(plain(story),text);
assert.deepEqual(story.turns.map(t=>t.who),[0,1,2]);
assert.deepEqual(story.cast.map(s=>s.voice),['David','Zira','Zira']);
assert.equal(parse("A note flew through the door.\nIt was a letter.").cast.length,1);
assert.equal(parse("https://example.test/").turns[0].text,'https://example.test/');
assert.equal(parse("Émile: Test.").cast[1].name,'Émile');
assert.equal(cast.length,2);
const draft = parseDialogue('# Dock\nNarrator: Dawn.\nCharacter 1: Hi.',cast,'story',true);
assert.equal(plain(draft),'# Dock\nNarrator: Dawn.\nJo: Hi.');
assert.throws(()=>parse('# Empty\n# Next\nBye.'),/each scene/);
assert.throws(()=>parse('# First\nHi.\n# Last'),/last scene/);
assert.throws(()=>parse('# '+ 'a'.repeat(81)+'\nHello.'),/80/);
assert.throws(()=>parse('A: a\nB: b\nC: c\nD: d\nE: e'),/four characters/);
assert.throws(()=>parse('Line\n'.repeat(41)),/40/);
assert.throws(()=>parse('L'.repeat(10000)),/10,000/);
assert.throws(()=>parseDialogue('Jo: Hello.',cast,'podcast'),/two speakers/);
assert.throws(()=>parseDialogue('Host: Hey.\nEli: Hi.',blank('podcast').cast,'podcast'),/Unknown speaker/);
const multi = parse('A: a\nB: b\nC: c\nD: d\nNarrator: End.');
multi.cast.forEach((s,i)=>s.voice=['David','Kore','Zira','Charon','Puck'][i]);
const free = localCopy(multi);
assert.deepEqual(free.cast.map(s=>s.voice),['David','Zira','Zira','David','Zira']);
assert.equal(billable(multi).size,3);
assert.equal(billable(free).size,0);
assert.deepEqual(free.turns,multi.turns);
assert.deepEqual(localCopy(free),free);
console.log('PASS story scenes, text round trip, custom casting, free voice preservation and script limits');
