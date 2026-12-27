// Local prototype. The caller supplies hit tests and calls reset() on visibility loss.
'use strict';
function createFocusInput(onAction) {
  const CLOSE = .25, OPEN = .45; // Fingertip separation in palm widths.
  const HOLD = 80, DWELL = 200, MAX_GAP = 150; // Milliseconds.
  const id = value => typeof value === 'string' && value.trim().length > 0;
  let last, owner, armed, grip;
  function reset() {
    last = owner = grip = null;
    armed = false;
  }
  function sample(point) {
    const {time, hand, gap, card, zone, focused} = point || {};
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(gap) || gap < 0 ||
        !id(hand) || (card !== null && !id(card)) || (focused !== null && !id(focused)) ||
        ![null, 'tv', 'tablet'].includes(zone) || (card && zone)) return reset();
    if (last !== null && (time <= last || time - last > MAX_GAP || hand !== owner)) reset();
    last = time;
    owner = hand;
    if (!grip) {
      if (gap >= OPEN) armed = true;
      if (!armed || gap > CLOSE) return;
      armed = false;
      if (card) grip = {card, focused, start: time, zone: null};
      return;
    }
    if (focused !== grip.focused || (card && card !== grip.card)) return reset();
    if (!grip.held) {
      if (gap > CLOSE || card !== grip.card) return reset();
      grip.held = time - grip.start >= HOLD;
      return;
    }
    // A single open frame might be jitter. Confirm the same release on the next frame.
    if (grip.release) {
      if (gap < OPEN || zone !== grip.zone) return reset();
      const action = grip.release;
      reset();
      onAction(action);
      return;
    }
    if (gap < OPEN) {
      if (zone !== grip.zone) {
        grip.zone = zone;
        grip.entered = time;
      }
      return;
    }
    // Choose by focus at pinch start. One gesture can never both focus and move.
    if (grip.focused !== grip.card) grip.release = {action:'focus', card:grip.card};
    else if (zone && zone === grip.zone && time - grip.entered >= DWELL)
      grip.release = {action:'move', card:grip.card, zone};
    else return reset();
    grip.zone = zone;
  }
  reset();
  return {sample, reset};
}
if (typeof module !== 'undefined') module.exports = createFocusInput;
