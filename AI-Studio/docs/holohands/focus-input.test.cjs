'use strict';
const assert = require('node:assert/strict');
const createFocusInput = require('./focus-input.js');
const actions = [];
const input = createFocusInput(action => actions.push(action));
let time = 0, focused = null;
function frame(gap, zone = null, extra = {}, elapsed = 50) {
  time += elapsed;
  input.sample({time, hand:'left', gap, card:zone ? null : 'note', zone, focused, ...extra});
}
function pinch() {
  frame(.6);
  frame(.18);
  frame(.21, null, {}, 80);
}
function dwell(zone) {
  for (let i = 0; i < 4; i++) frame(.32, zone); // Inside the hysteresis band.
}
function release(zone = null) {
  frame(.55, zone);
  assert.deepEqual(actions, [], 'a single open frame must not commit');
  frame(.6, zone);
  frame(.6, zone);
}
for (const zone of [null, 'tv', 'tablet']) {
  focused = null;
  pinch();
  if (zone) dwell(zone);
  release(zone);
  assert.deepEqual(actions.splice(0), [{action:'focus', card:'note'}]);
  focused = 'note';
  pinch();
  if (zone) dwell(zone);
  release(zone);
  assert.deepEqual(actions.splice(0), zone ? [{action:'move', card:'note', zone}] : []);
}

// Interrupted gestures must not survive into a later release.
for (const invalid of [
  () => input.reset(), () => input.sample(null), () => frame(.2, 'tv', {hand:'right'}),
  () => frame(.2, 'tv', {hand:null}), () => frame(.2, 'tv', {hand:['left','right']}),
  () => frame(NaN, 'tv'), () => frame(.2, 'tv', {}, 151), () => frame(.2, 'tv', {}, 0),
  () => frame(.2, 'tv', {card:'note'}), () => frame(.2, null, {card:'other'}),
  () => frame(.2, 'tv', {focused:null}), () => frame(.2, 'unknown'),
  () => frame(.2, 'tablet'), () => {frame(.6, 'tv'); frame(.2, 'tv');},
  () => {frame(.6, 'tv'); input.reset();}
]) {
  input.reset();
  pinch();
  dwell('tv');
  invalid();
  release('tv');
  assert.deepEqual(actions, [], String(invalid));
}
input.reset();
pinch();
frame(.2, 'tablet');
release('tablet');
assert.deepEqual(actions, [], 'an immediate drop is not a dwell');
focused = null;
for (const weak of [
  () => {frame(.2); frame(.2, null, {}, 100);},
  () => {frame(.6); frame(.2);},
  () => {frame(.6); frame(.2); frame(.2, null, {}, 79);},
  () => {frame(.6); frame(.2); frame(.2, null, {card:null}, 100);}
]) {
  input.reset();
  weak();
  release();
  assert.deepEqual(actions, [], String(weak));
}
console.log('PASS focus, separate moves, dwell, hysteresis, jitter and reset safeguards');
