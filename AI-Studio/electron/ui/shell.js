(() => {
'use strict';

const el = id => document.getElementById(id);
const desk = window.desk;
let state;
let monitorKey;
let noticeTimer;

function reportError(message='Couldn’t complete that action. Try again.') {
  const notice = el('notice');
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3800);
}

async function run(name, arg) {
  try {
    if (arg === undefined) await desk.action(name);
    else {
      const result = await desk.action(name, arg);
      if (name === 'screens' && !result) reportError('Finish any open review in Studio, then use Settings → Screens.');
    }
  } catch {
    reportError();
  }
}

function part(className, text, tag = 'span') {
  const item = document.createElement(tag);
  item.className = className;
  item.textContent = text;
  return item;
}

function monitors(next) {
  const key = JSON.stringify([next.displays, next.target, next.tvOpen]);
  if (monitorKey === key) return;
  monitorKey = key;
  const list = el('monitors');
  const oldFocus = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const rows = next.displays.map((display, index) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'monitor';
    row.dataset.id = display.id;
    row.setAttribute('aria-pressed', String(display.id === next.target));
    const name = display.label || 'Display ' + (index + 1);
    row.title = name;
    const info = [display.width + ' × ' + display.height];
    if (display.primary) info.push('Primary');
    if (display.host) info.push('Studio');
    const details = part('details', '');
    details.append(part('name', name), part('specs', info.join(' · '), 'small'));
    row.append(part('number', String(index + 1)), details);
    row.disabled = next.tvOpen || display.host;
    row.addEventListener('click', () => {
      if (!state.tvOpen && state.target !== display.id) run('target', display.id);
    });
    return row;
  });
  list.replaceChildren(...rows);
  if (oldFocus !== null) rows.find(row => row.dataset.id === oldFocus)?.focus();
  el('tv-controls').hidden = !next.tvOpen;
  const hint = el('hint');
  if (next.tvOpen) {
    hint.textContent = 'Check that the TV shows “TV above” by itself. Then choose “Use this TV window” in Studio.';
  } else if (!next.displays.some(display => !display.host)) {
    hint.textContent = 'Connect a second display and choose Extend in Windows. Duplicate mirrors the entire laptop.';
  } else {
    hint.replaceChildren('Select a display below. In Studio’s TV controls, choose ',
      part('', 'Open Windows TV window', 'b'), '.');
  }
}

function render(next) {
  const wasOpen = state?.open;
  state = next;
  document.body.classList.toggle('expanded', next.open);
  document.body.dataset.status = next.status;
  el('toggle').setAttribute('aria-expanded', String(next.open));
  el('panel').hidden = !next.open;
  el('dock').hidden = next.open;
  el('tv').disabled = el('tablet').disabled = next.status !== 'online';
  const mode = next.maximized ? 'Restore AI BOX' : 'Maximize AI BOX';
  el('maximize').title = mode;
  el('maximize').setAttribute('aria-label',mode);
  el('maximize').querySelector('path').setAttribute('d', next.maximized ?
    'M8 7V4H20V16H17 M4 8H16V20H4Z' : 'M5 5H19V19H5Z');
  el('availability').textContent = ({
    loading: 'Loading Studio', online: 'Studio online', error: 'Studio unavailable'
  })[next.status];
  el('backdrop').hidden = next.status === 'online';
  el('offline').hidden = next.status !== 'error';
  el('loading').hidden = next.status !== 'loading';
  el('version').textContent = 'AI BOX  ·  ' + next.version;
  monitors(next);
  if (!wasOpen && next.open) el('dismiss').focus({preventScroll:true});
  if (wasOpen && !next.open && next.status!=='online') el('toggle').focus();
}

el('toggle').onclick = () => run('panel', !state?.open);
el('dismiss').onclick = () => run('panel', false);
for (const zone of ['tablet','tv']) el(zone).onclick = () => run('screens', zone);
el('retry').onclick = () => { if (state?.status === 'error') run('retry'); };
el('settings').onclick = () => run('settings');
el('focus').onclick = () => { if (state?.tvOpen) run('focusTv'); };
el('close').onclick = () => { if (state?.tvOpen) run('closeTv'); };
for (const action of ['minimize','maximize','quit']) el(action).onclick = () => run(action);
desk.onState(render);
desk.getState().then(initial => { if (!state) render(initial); }).catch(reportError);
})();
