// One Audio window, two independent editors, one library and one transport.
window.audioStudio = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const auth = window.studioSession, library = window.audioLibrary, engine = window.audioEngine;
  const studio = $('studio-page'), player = $('audio'), tools = $('audio-tools');
  const title = $('script-title'), script = $('script'), speed = $('speed');
  const modes = {narration:'Narration', podcast:'Podcast', library:'Library'};
  const colors = ['#4bf4ff','#ffc44d','#83e8ba','#ceacff','#ff9a8d'];
  const names = ['Host', 'Guest', 'Speaker 3', 'Speaker 4', 'Speaker 5'];
  const defaults = ['Kore','Charon','Puck','Aoede','Zephyr'];
  const speaker = i => ({name:names[i], voice:defaults[i]});
  const starters = [
    {id:'start-narration', mode:'narration', title:'The city that powers itself', voice:'Kore', speed:1,
      text:'Imagine waking up in a city where every window captures sunlight.\nBy noon, the glass towers have stored enough energy to light the streets after dark.\nWhat if the next power plant was the building you walked into this morning?'},
    {id:'start-podcast', mode:'podcast', title:'The city that powers itself', cast:[speaker(0), speaker(1)],
      turns:[{who:0,text:'What if every window could generate electricity?'}, {who:1,text:'That’s the idea behind solar glass.'},
        {who:0,text:'So my office could power the streetlights?'}, {who:1,text:'Exactly. Store it by day and use it after dark.'}]}
  ];
  const editors = {}, dirty = new Set(), recordings = new Map();
  let page = 'overview', mode = 'library', minimized = false, voices = [];
  let items = [], results = [], chosen, lookup = 0, noticeTimer, busy, returnFocus;
  const current = () => editors[mode];
  const podcast = () => mode === 'podcast';
  const plain = p => p.text ?? p.turns.map(t => p.cast[t.who].name + ': ' + t.text).join('\n');
  const voicesIn = p => p.cast ? p.cast.map(s => s.name + ' · ' + s.voice).join('   /   ') : p.voice + ' · ' + p.speed.toFixed(1) + '×';
  const time = value => Math.floor(value/60) + ':' + String(Math.floor(value%60)).padStart(2,'0');
  const date = value => new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const label = value => value.trim() || 'Untitled script';
  const element = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function button(cls, text, action) {
    const el = element('button',cls,text);
    el.type = 'button';
    el.onclick = action;
    return el;
  }
  function icon(id) {
    return document.querySelector('#'+id+' svg').cloneNode(true);
  }
  function notify(text, delay=5200) {
    clearTimeout(noticeTimer);
    $('audio-feedback').textContent = text;
    if (text && delay) noticeTimer = setTimeout(() => notify(''),delay);
  }
  function resetEditors() {
    for (const p of starters) editors[p.mode] = structuredClone(p);
    dirty.clear();
  }
  resetEditors();

  function navigate(next, target) {
    if (next === 'vibe') { window.dotShowConversation(); return; }
    if (next === 'podcast' || next === 'library' || next === 'narration') {
      target = next;
      next = 'studio';
    }
    if (!['overview','studio','account'].includes(next)) return;
    const audio = next === 'studio';
    window.dotBeforeNavigate?.(next, page);
    page = next;
    document.body.classList.toggle('overview-mode', page !== 'account');
    document.body.classList.toggle('audio-mode', audio);
    $('overview-page').hidden = page === 'account';
    $('account-page').hidden = page !== 'account';
    studio.hidden = !audio;
    $('crumb').textContent = {overview:'Overview',studio:'Audio',account:'Settings'}[page];
    document.querySelectorAll('.nav').forEach(b => {
      const active = b.dataset.page === page;
      b.classList.toggle('active', active);
      b.setAttribute('aria-current', active ? 'page' : 'false');
    });
    $('audio-help').hidden = !audio;
    $('direction').value = '';
    if (audio) {
      changeMode(target || (minimized ? mode : 'library'));
      minimized = false;
    } else {
      player.pause();
      $('sample-audio').pause();
      if (!busy) closeTool(false);
      $('voice-home').after($('voice-control'));
      if (page === 'account') window.accountOpen();
    }
    window.dispatchEvent(new CustomEvent('workspace-page',{detail:page}));
  }
  window.workspaceNavigate = navigate;
  window.workspacePage = () => page;
  document.querySelectorAll('[data-page],[data-go]').forEach(b => {
    b.onclick = () => navigate(b.dataset.page || b.dataset.go);
  });
  document.querySelectorAll('[data-request]').forEach(b => {
    b.onclick = () => { navigate('overview'); window.desktopVoice.ask(b.dataset.request); };
  });
  document.querySelectorAll('[data-mode]').forEach(b => {
    b.onclick = () => changeMode(b.dataset.mode);
  });
  function leave(minimize) {
    if (!minimize) busy?.abort();
    minimized = minimize;
    navigate('overview');
    $('desktop-voice').focus({preventScroll:true});
  }
  $('audio-minimize').onclick = () => leave(true);
  $('audio-close').onclick = () => leave(false);

  function changeMode(next) {
    if (busy) {
      if (next !== mode) notify('Finish or cancel the current request first.');
      $(mode === 'library' ? 'library-console' : 'audio-console').append($('voice-control'));
      return;
    }
    closeTool(false);
    notify('');
    player.pause();
    ++lookup;
    mode = next;
    const index = mode === 'library';
    studio.dataset.mode = mode;
    for (const el of document.querySelectorAll('button[data-mode]')) {
      el.setAttribute('aria-pressed',String(el.dataset.mode === mode));
    }
    $('library-page').hidden = $('library-foot').hidden = !index;
    $('audio-workbench').hidden = $('audio-player').hidden = index;
    $(index ? 'library-console' : 'audio-console').append($('voice-control'));
    if (index) {
      setPlayer(null);
      refreshIndex();
    } else {
      renderEditor();
      setPlayer(recordings.get(current().id));
    }
  }

  async function refreshIndex(select) {
    const id = ++lookup;
    const active = () => id === lookup && mode === 'library' && page === 'studio';
    $('library-list').setAttribute('aria-busy','true');
    try {
      const signed = await auth.ready(false);
      if (!active()) return;
      const {items:rows, warning} = signed ? await library.list() : {items:[],warning:'Sign in to see saved scripts.'};
      if (!active()) return;
      items = rows;
      $('library-location').textContent = warning || 'Saved in this browser';
      $('library-note').textContent = 'Scripts stay here. Download WAVs within 30 minutes or before leaving this tab.';
      renderIndex(select);
    } catch {
      if (active()) { items = []; renderIndex(); $('library-location').textContent = 'Sign in to see saved scripts.'; }
    } finally {
      if (active()) $('library-list').removeAttribute('aria-busy');
    }
  }

  function renderIndex(select) {
    const query = $('library-search').value.trim().toLowerCase(), kind = $('library-kind').value;
    const list = $('library-list');
    list.replaceChildren();
    results = (items.length ? items : starters).filter(p => (!kind || kind === p.mode) &&
      (!query || [p.title,plain(p),voicesIn(p)].join(' ').toLowerCase().includes(query)));
    $('library-count').textContent = items.length ? String(results.length) : '0';
    if (!items.length) {
      const first = element('div','index-empty');
      first.append(element('strong','','No saved scripts yet'),
        element('p','','Save a script or generate audio to start your library.'));
      list.append(first,element('div','index-samples','Starter scripts'));
    }
    if (!results.length) list.append(element('p','index-empty','No matches. Try another title or filter.'));
    for (const p of results) {
      const row = element('div','index-row');
      row.setAttribute('role','listitem');
      const pick = button('index-item','',() => showExcerpt(p));
      pick.dataset.id = p.id;
      const type = element('span','index-icon');
      type.append(icon(p.mode === 'podcast' ? 'podcast-generate' : 'desktop-history'));
      const info = element('span','index-text');
      info.append(element('strong','',label(p.title)),element('small','',[
        modes[p.mode],p.created ? date(p.created) : 'Example',p.duration ? time(p.duration) : ''
      ].filter(Boolean).join('  ·  ')));
      const arrow = icon('voice-picker');
      pick.append(type,info,arrow);
      row.append(pick);
      list.append(row);
    }
    showExcerpt(results.find(p => p.id === (select || chosen?.id)) || results[0]);
  }

  function showExcerpt(p) {
    chosen = p;
    for (const el of $('library-list').querySelectorAll('button')) el.setAttribute('aria-pressed',String(el.dataset.id === p?.id));
    const clip = p && recordings.get(p.id);
    $('library-detail').hidden = $('library-open').hidden = !p;
    $('library-listen').hidden = !clip;
    $('library-remove').hidden = !p?.created;
    $('library-export').hidden = !p;
    $('library-state').textContent = !p ? '' : !p.created ? 'Example' : clip ? 'WAV available' : p.duration ? 'Script only · WAV expired' : 'Script';
    const excerpt = $('library-excerpt');
    excerpt.replaceChildren();
    $('library-title').textContent = p ? label(p.title) : '';
    $('library-meta').textContent = p ? modes[p.mode] + '   /   ' + voicesIn(p) : '';
    if (!p) return;
    $('library-open').querySelector('span').textContent = p.created ? 'Open script' : 'Use example';
    if (p.turns) {
      for (const turn of p.turns) {
        const line = element('p','excerpt-turn');
        const who = element('strong','',p.cast[turn.who].name);
        who.style.color = colors[turn.who];
        line.append(who,element('span','',turn.text));
        excerpt.append(line);
      }
    } else excerpt.textContent = p.text;
    excerpt.scrollTop = 0;
  }

  $('library-search').oninput = () => renderIndex();
  $('library-kind').onchange = () => renderIndex();
  function useProject(p, listen=false) {
    if (!p) return;
    const open = () => {
      editors[p.mode] = structuredClone(p);
      dirty.delete(p.mode);
      changeMode(p.mode);
      if (listen) play();
    };
    if (dirty.has(p.mode)) review('Replace unsaved changes?', label(editors[p.mode].title),
      'Opening this script will replace your unsaved edits in '+modes[p.mode]+'.', 'Replace', open);
    else open();
  }
  function newScript(kind) {
    const p = structuredClone(starters.find(x => x.mode === kind));
    p.title = '';
    if (p.turns) p.turns = [{who:0,text:''},{who:1,text:''}];
    else p.text = '';
    useProject(p);
    if (mode === kind && tools.hidden) title.focus();
  }
  $('library-new').onchange = event => {
    newScript(event.target.value);
    event.target.value = '';
  };
  function exportText(p) {
    if (!p) return;
    const link = element('a');
    link.download = filename(p.title)+'.txt';
    link.href = URL.createObjectURL(new Blob([plain(p)],{type:'text/plain;charset=utf-8'}));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  }
  function filename(value) {
    return label(value).replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,85) || 'Audio';
  }
  $('library-export').onclick = () => exportText(chosen);
  $('library-open').onclick = () => useProject(chosen);
  $('library-listen').onclick = () => useProject(chosen,true);
  $('library-remove').onclick = () => {
    const p = chosen;
    if (!p?.created) return;
    review('Remove from Library?', label(p.title), 'Remove this saved script and its temporary audio from this browser? Downloaded files stay on your device.',
      'Remove', async () => {
        await library.remove(p.id);
        expire(p.id);
        if (editors[p.mode].id === p.id) editors[p.mode] = structuredClone(starters.find(s => s.mode === p.mode));
        chosen = null;
        await refreshIndex();
      });
  };

  function renderEditor() {
    const p = current();
    $('editor-kind').textContent = podcast() ? 'Conversation' : 'Script';
    $('narration-editor').hidden = $('narration-controls').hidden = podcast();
    $('podcast-editor').hidden = $('podcast-controls').hidden = !podcast();
    title.value = p.title;
    if (podcast()) {
      renderCast();
      renderTurns();
    } else {
      script.value = p.text;
      speed.value = String(p.speed);
      const v = voices.find(v => v.id === p.voice);
      $('voice-picker').querySelector('span').textContent = v ? v.name + ' · ' + v.description : p.voice;
    }
    count();
  }

  function count() {
    const p = current(), text = plain(p);
    const size = text.length;
    $('count').textContent = size.toLocaleString() + ' / 10,000';
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    $('estimate').textContent = '≈ ' + time(Math.ceil(words / (150 * (p.speed || 1)) * 60));
    title.style.setProperty('--title-width', Math.ceil(title.value.length * .49 + .65) + 'em');
    $('script-info').classList.toggle('near-limit',size > 9000);
    const empty = p.turns ? p.turns.every(t => !t.text.trim()) : !words;
    $('generate').disabled = $('podcast-generate').disabled = !voices.length || empty || size > 10000;
    $('audio-save').disabled = empty || size > 10000;
  }

  function edit() {
    const p = current();
    if (!dirty.has(mode)) {
      dirty.add(mode);
      p.id = crypto.randomUUID();
      delete p.created;
      delete p.duration;
      setPlayer(null);
    }
    count();
  }
  title.oninput = () => { current().title = title.value; edit(); };
  script.oninput = () => { current().text = script.value; edit(); };
  speed.onchange = () => { current().speed = Number(speed.value); edit(); };
  function validScript(p) {
    if (plain(p).length > 10000) throw Error('Use a script under 10,000 characters.');
    if (!p.turns) {
      if (!p.text.trim()) throw Error('Add a script first.');
      return;
    }
    const speakers = new Set(p.turns.map(t => t.who));
    if (p.turns.length > 40) throw Error('Use 40 speaking turns or fewer.');
    if (speakers.size < 2 || p.turns.some(t => !t.text.trim())) throw Error('Add dialogue for at least two speakers and fill every turn.');
  }

  function renderCast() {
    const p = current();
    const row = $('cast');
    row.replaceChildren();
    row.dataset.size = p.cast.length;
    p.cast.forEach((s,i) => {
      const chip = element('div','cast-chip a-outline');
      chip.style.setProperty('--speaker',colors[i]);
      const listen = button('cast-preview','',() => sample(s.voice));
      listen.append(icon('sample-selected'));
      listen.setAttribute('aria-label','Preview '+s.name+' voice');
      const pick = button('cast-pick','',() => voicePicker(i));
      pick.setAttribute('aria-label','Edit '+s.name+' voice');
      pick.title = s.name + ' · ' + s.voice;
      pick.append(element('span','',pick.title),icon('voice-picker'));
      chip.append(listen,pick);
      row.append(chip);
    });
    $('add-speaker').hidden = p.cast.length >= 5;
  }
  function addSpeaker() {
    if (!podcast()) return;
    const p = current();
    if (p.cast.length >= 5) { notify('Use up to five speakers.'); return; }
    const i = p.cast.length;
    const s = speaker(i);
    while (p.cast.some(v => v.name.toLowerCase() === s.name.toLowerCase())) s.name += 'a';
    p.cast.push(s);
    edit();
    renderCast();
    renderTurns();
    voicePicker(i);
  }
  $('add-speaker').onclick = addSpeaker;

  function renderTurns() {
    const p = current();
    $('speaking-turns').replaceChildren();
    p.turns.forEach((t,i) => {
      const line = element('div','turn-line');
      const who = element('select','turn-who');
      who.setAttribute('aria-label','Speaker for turn '+(i+1));
      p.cast.forEach((s,index) => who.add(new Option(s.name,index)));
      who.value = String(t.who);
      line.style.setProperty('--speaker',colors[t.who]);
      who.onchange = () => {
        t.who = Number(who.value);
        line.style.setProperty('--speaker',colors[t.who]);
        edit();
      };
      const text = element('textarea','turn-text');
      text.value = t.text;
      text.rows = 1;
      text.maxLength = 10000;
      text.placeholder = 'What do they say?';
      text.setAttribute('aria-label','Speaking turn '+(i+1));
      text.oninput = () => { t.text = text.value; resizeTurn(text); edit(); };
      text.onkeydown = e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          addTurn(i);
        }
      };
      text.onpaste = e => {
        const body = e.clipboardData.getData('text');
        if (!/\n/.test(body) || !/^\s*[^:\n]{1,30}:/.test(body)) return;
        e.preventDefault();
        try { replaceContent(parseDialogue(body,p.cast)); }
        catch (error) { notify(error.message); }
      };
      const remove = button('remove-turn','',() => {
        if (p.turns.length <= 2) return;
        p.turns.splice(i,1);
        edit(); renderTurns();
        focusTurn(Math.min(i,p.turns.length-1));
      });
      remove.append(icon('audio-close'));
      remove.setAttribute('aria-label','Remove turn '+(i+1));
      remove.disabled = p.turns.length <= 2;
      line.append(who,text,remove);
      $('speaking-turns').append(line);
    });
    $('add-turn').disabled = p.turns.length >= 40;
    resizeTurns();
  }
  function resizeTurn(t) {
    if (CSS.supports('field-sizing','content')) return;
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
  }
  function resizeTurns() {
    if (page === 'studio' && podcast()) document.querySelectorAll('.turn-text').forEach(resizeTurn);
  }
  function focusTurn(index) {
    document.querySelectorAll('.turn-text')[index]?.focus();
  }
  function addTurn(after, words='', who) {
    const p = current();
    if (p.turns.length >= 40) { notify('Use 40 speaking turns or fewer.'); return; }
    const i = after ?? p.turns.length - 1;
    p.turns.splice(i+1,0,{who:who ?? (p.turns[i].who+1) % p.cast.length, text:words});
    edit(); renderTurns(); focusTurn(i+1);
  }
  $('add-turn').onclick = () => addTurn();

  function parseDialogue(value, cast, useDefaultNames=false) {
    const turns = [];
    const members = structuredClone(cast);
    for (const line of value.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const match = line.match(/^\s*([^:\n]{1,30}):\s*(.*)$/);
      if (!match) {
        if (!turns.length) throw Error('Start each turn with a speaker name, like “Host: Welcome.”');
        turns.at(-1).text += '\n' + line.trim();
        continue;
      }
      const name = match[1].trim();
      if (!name) throw Error('Each turn needs a speaker name.');
      let who = members.findIndex(s => s.name.toLowerCase() === name.toLowerCase());
      if (useDefaultNames) who = names.findIndex(v => v.toLowerCase() === name.toLowerCase());
      if (who < 0 || who >= members.length) throw Error('Unknown speaker “'+name+'”. Check the speaker names.');
      turns.push({who,text:match[2]});
    }
    const data = {turns,cast:members};
    validScript(data);
    return data;
  }

  function replaceContent(data, fileTitle) {
    const p = current();
    const apply = () => {
      Object.assign(p,data);
      if (fileTitle) p.title = fileTitle.slice(0,110);
      edit(); renderEditor();
      $('podcast-editor').scrollTop = 0;
    };
    if (dirty.has(mode)) review('Replace unsaved changes?',label(p.title),'This will replace the current text. Saved scripts will stay in Library.','Replace',apply);
    else apply();
  }
  $('import-btn').onclick = () => $('file').click();
  $('file').onchange = async e => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    const p = current();
    try {
      if (!/\.txt$/i.test(file.name)) throw Error('Choose a plain text (.txt) file.');
      if (file.size > 40000) throw Error('Use a script under 10,000 characters.');
      const text = (await file.text()).replace(/\r\n?/g,'\n').trim();
      if (p !== current()) return;
      if (!text || text.length > 10000 || text.includes('\0')) throw Error('Use 1 to 10,000 characters of plain text.');
      replaceContent(podcast() ? parseDialogue(text,p.cast) : {text},file.name.replace(/\.txt$/i,''));
    } catch (error) { notify(error.message); }
  };

  // Reset the previous media resource synchronously. A delayed "emptied" event
  // can arrive after the next sample starts and revoke its still-active URL.
  function clearPreview() {
    const audio = $('sample-audio');
    const url = audio.getAttribute('src');
    audio.hidden = true;
    if (!url) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  }

  // Tools replace the editing area. The same mic stays available alongside them.
  function openTool(id, name) {
    if (busy) return false;
    if (tools.hidden) returnFocus = document.activeElement;
    notify('');
    for (const el of $('audio-tool-body').children) el.hidden = el.id !== id;
    $('audio-tool-name').textContent = name;
    $('tool-status').textContent = '';
    $('audio-tool-body').scrollTop = 0;
    $('review-extra').replaceChildren();
    $('review-cancel').hidden = false;
    clearPreview();
    player.pause();
    tools.hidden = false;
    $('audio-editor').inert = $('library-page').inert = true;
    $('audio-tools-close').focus({preventScroll:true});
    return true;
  }
  function closeTool(restore=true) {
    if (tools.hidden) return;
    if (busy) { busy.abort(); return; }
    tools.hidden = true;
    $('audio-editor').inert = $('library-page').inert = false;
    clearPreview();
    if (restore && returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
    returnFocus = null;
  }
  $('audio-tools-close').onclick = $('review-cancel').onclick = () => closeTool();
  function review(heading, name, summary, action, confirm) {
    if (!openTool('review-tool',heading)) return;
    $('review-title').textContent = name;
    $('review-text').textContent = summary;
    const yes = $('review-confirm');
    yes.className = 'a-bright';
    yes.textContent = action;
    yes.hidden = false;
    yes.onclick = () => {
      closeTool();
      Promise.resolve().then(confirm).catch(error => notify(error.message));
    };
  }

  async function run(action) {
    if (busy) return;
    const request = busy = new AbortController();
    const progress = $('audio-progress');
    const status = $('tool-status');
    const say = (message, percent) => {
      status.textContent = message;
      if (percent !== undefined) { progress.max = 100; progress.value = percent; }
    };
    progress.hidden = false;
    progress.removeAttribute('value');
    $('audio-tool-body').inert = true;
    $('audio-tools-close').setAttribute('aria-label','Cancel request');
    try {
      const finish = await action(request.signal,say);
      request.signal.throwIfAborted();
      busy = null;
      finish?.();
    } catch (error) {
      if (request.signal.aborted) {
        busy = null;
        closeTool();
        notify('Cancelled. Requests already sent may still count.');
      } else say(error.name === 'TypeError' ? 'Studio could not connect. Please try again.' : error.message);
    } finally {
      busy = null;
      progress.hidden = true;
      $('audio-tool-body').inert = false;
      $('audio-tools-close').setAttribute('aria-label','Back to Audio');
    }
  }
  async function owner() {
    if (await auth.ready()) return true;
    window.dotShowConversation();
    return false;
  }

  let editingSpeaker = -1;
  function pickVoice(v, index=editingSpeaker) {
    const p = current();
    if (!v?.ready) { notify('Choose an available voice.'); return; }
    if (podcast()) p.cast[index].voice = v.id;
    else p.voice = v.id;
    edit();
    closeTool();
    renderEditor();
  }
  function renameSpeaker() {
    const i = editingSpeaker;
    if (i < 0) return true;
    const input = $('speaker-name');
    const name = input.value.trim(), p = current();
    if (!name || name.includes(':') || p.cast.some((s,j) => i !== j && s.name.toLowerCase() === name.toLowerCase())) {
      $('tool-status').textContent = 'Choose a unique speaker name without a colon.';
      input.focus();
      return false;
    }
    if (name !== p.cast[i].name) { p.cast[i].name = name; edit(); renderEditor(); }
    return true;
  }
  $('speaker-name').onkeydown = e => {
    if (e.key === 'Enter' && renameSpeaker()) closeTool();
  };
  $('speaker-name').onchange = renameSpeaker;
  function voicePicker(index=-1) {
    if (!openTool('voice-tool',index < 0 ? 'Narrator voice' : 'Speaker voice')) return;
    editingSpeaker = index;
    $('speaker-details').hidden = index < 0;
    if (index >= 0) {
      const p = current();
      $('speaker-name').value = p.cast[index].name;
      $('remove-speaker').hidden = p.cast.length <= 2;
      $('remove-speaker').onclick = () => {
        if (p.turns.some(t => t.who === index)) {
          $('tool-status').textContent = 'Reassign this speaker’s lines before removing them.';
          return;
        }
        p.cast.splice(index,1);
        p.turns.forEach(t => { if (t.who > index) --t.who; });
        edit(); renderEditor(); closeTool();
      };
    }
    $('voice-search').value = '';
    listVoices();
    if (!matchMedia('(pointer:coarse)').matches) $('voice-search').focus();
  }
  function listVoices() {
    const box = $('voice-options');
    const search = $('voice-search').value.trim().toLowerCase();
    const p = current();
    const active = podcast() ? p.cast[editingSpeaker].voice : p.voice;
    box.replaceChildren();
    for (const v of voices) {
      if (!(v.name+' '+v.description).toLowerCase().includes(search)) continue;
      const row = element('div','a-voice');
      const pick = button('a-pick','',() => { if (renameSpeaker()) pickVoice(v); });
      pick.append(element('strong','',v.name),element('small','',v.description));
      pick.setAttribute('aria-pressed',String(active === v.id));
      const preview = button('a-quiet','',() => sample(v.id));
      preview.append(icon('sample-selected'));
      preview.setAttribute('aria-label','Preview '+v.name);
      pick.disabled = preview.disabled = !v.ready;
      row.append(preview,pick);
      box.append(row);
    }
    if (!box.children.length) box.append(element('p','','No matching voices.'));
  }
  $('voice-search').oninput = listVoices;
  $('voice-picker').onclick = () => voicePicker();
  $('sample-selected').onclick = () => sample(current().voice);
  $('audio-help').onclick = () => openTool('command-tool','Audio commands');
  fetch('/voices.json').then(r => r.json()).then(data => {
    voices = [...engine.localVoices,...data];
    $('engine-status').textContent = 'Ready to create';
    if (page === 'studio' && current()) { renderEditor(); if (!tools.hidden && !$('voice-tool').hidden) listVoices(); }
  }).catch(() => {
    voices = [...engine.localVoices];
    $('engine-status').textContent = 'Jupiter voices only';
    if (current()) count();
  });

  function drafting(topic) {
    if (!openTool('draft-tool', podcast() ? 'Draft a podcast' : 'Draft narration')) return;
    $('content-speaker-label').hidden = !podcast();
    $('content-speakers').value = String(current().cast?.length || 2);
    if (topic) $('idea').value = topic;
    if ($('draft-panel').dataset.mode !== mode) $('draft-panel').hidden = true;
    $('idea').focus({preventScroll:true});
  }
  $('draft-btn').onclick = () => drafting();
  $('content-tone').onchange = () => { $('custom-tone').hidden = $('content-tone').value !== 'Other'; };
  $('draft-tool').onsubmit = async e => {
    e.preventDefault();
    const tone = $('content-tone').value === 'Other' ? $('custom-tone').value.trim() : $('content-tone').value;
    const idea = $('idea').value.trim();
    if (!idea || !tone) { $('tool-status').textContent = 'Add an idea and a tone.'; return; }
    const speakers = Number($('content-speakers').value);
    const params = {idea,tone,speakers,format:podcast() ? 'podcast' : 'single',length:$('content-length').value};
    if (!await owner() || tools.hidden || $('draft-tool').hidden) return;
    run(async (signal,say) => {
      say('Writing your draft…');
      const result = await engine.request('write',params,signal);
      return () => {
        const panel = $('draft-panel');
        panel.hidden = false;
        panel.dataset.mode = mode;
        panel.dataset.speakers = speakers;
        $('draft').value = result.text;
        $('tool-status').textContent = 'Review and edit before using this draft.';
        $('draft').focus();
      };
    });
  };
  $('use-draft').onclick = () => {
    const text = $('draft').value.trim();
    if (!text) { $('tool-status').textContent = 'Add a script first.'; return; }
    try {
      const cast = Array.from({length:Number($('draft-panel').dataset.speakers)},(_,i) => current().cast?.[i] || speaker(i));
      const data = podcast() ? parseDialogue(text,cast,true) : {text};
      closeTool();
      replaceContent(data);
    } catch (error) { $('tool-status').textContent = error.message; }
  };

  function snapshot(p) {
    return {...structuredClone(p),title:label(p.title),id:crypto.randomUUID(),created:Date.now()};
  }
  async function save() {
    const p = current();
    try {
      validScript(p);
      if (p.created && !dirty.has(mode)) { notify('Already saved in Library.'); return; }
      if (!await owner() || current() !== p) return;
      const record = snapshot(p);
      const before = JSON.stringify(p);
      const stored = await library.save(record);
      if (p === current() && JSON.stringify(p) === before) {
        Object.assign(p,structuredClone(record));
        dirty.delete(p.mode);
      }
      chosen = record;
      notify(stored ? 'Saved in Library on this browser.' : 'Storage unavailable. Saved for this tab only.');
    } catch (error) { notify(error.message); }
  }
  $('audio-save').onclick = save;

  async function sample(voice) {
    const p = {voice,speed:1,text:'Welcome to AI Studio. Every great story begins with a voice.'};
    const bills = engine.billable(p);
    if (!await owner() || page !== 'studio') return;
    review('Voice preview',voice,bills.size ? 'A new sample uses your connected AI account and may use credits.' :
      engine.local(voice) ? 'Use Jupiter’s installed voice without AI credits.' : 'Use the cached sample without more credits.', 'Play sample');
    $('review-confirm').onclick = () => run(async (signal,say) => {
      const clip = await engine.render(p,bills,signal,say);
      return () => {
        const audio = $('sample-audio');
        $('tool-status').textContent = '';
        $('review-confirm').hidden = true;
        $('review-cancel').hidden = true;
        audio.src = clip.url;
        audio.hidden = false;
        audio.play().catch(error => {
          if (audio.getAttribute('src') !== clip.url || error.name === 'AbortError') return;
          $('tool-status').textContent = error.name === 'NotAllowedError'
            ? 'Press play to hear the sample.' : 'This sample could not play. Try another voice.';
        });
      };
    });
  }

  async function generate() {
    const source = current();
    if (!source || busy) return;
    try {
      validScript(source);
      if (!await owner() || current() !== source || page !== 'studio') return;
      const p = snapshot(source);
      const bills = engine.billable(p);
      const local = engine.localCopy(p);
      const extra = $('review-extra');
      const charge = bills.size === 1 ? '1 new voice request' : bills.size+' new voice requests';
      review('Review audio',p.title,voicesIn(p)+' · '+ (bills.size ? charge+'. This may use AI credits.' : 'No AI credits required.'),
        bills.size ? 'Use studio voices' : 'Generate WAV');
      const produce = (project,approved) => run(async (signal,say) => {
        const clip = await engine.render(project,approved,signal,say);
        // Rendering an unchanged saved script updates its entry. Edits make a new version.
        if (source.created && !dirty.has(source.mode)) project.id = source.id;
        project.duration = clip.duration;
        project.created = Date.now();
        let stored;
        try { stored = await library.save(project); signal.throwIfAborted(); }
        catch (error) { URL.revokeObjectURL(clip.url); throw error; }
        return () => {
          expire(project.id);
          recordings.set(project.id,clip);
          setTimeout(() => { if (recordings.get(project.id) === clip) expire(project.id); },engine.ttl);
          editors[project.mode] = structuredClone(project);
          chosen = project;
          dirty.delete(project.mode);
          closeTool(false);
          renderEditor();
          setPlayer(clip);
          $('player-toggle').focus({preventScroll:true});
          notify((stored ? 'Saved to Library.' : 'This tab only.')+' Download WAV within 30 minutes.');
        };
      });
      const yes = $('review-confirm');
      yes.onclick = () => produce(p,bills);
      yes.className = bills.size ? 'a-outline' : 'a-bright';
      if (bills.size) {
        const row = element('div','a-row');
        row.append(button('a-bright','Use Jupiter · Free',() => produce(local,new Set())),element('small','',voicesIn(local)));
        extra.append(row);
      }
      extra.append(element('small','review-note','Saves the script in this browser. The WAV lasts 30 minutes in this tab.'));
    } catch (error) { notify(error.message); }
  }
  $('generate').onclick = $('podcast-generate').onclick = generate;

  let active, frame;
  const canvas = $('waveform');
  function expire(id) {
    const item = recordings.get(id);
    if (!item) return;
    if (active === item) setPlayer(null);
    recordings.delete(id);
    URL.revokeObjectURL(item.url);
    if (chosen?.id === id && mode === 'library') showExcerpt(chosen);
  }
  function checkExpiry() {
    for (const [id,clip] of recordings) if (clip.expires <= Date.now()) expire(id);
  }
  document.addEventListener('visibilitychange',() => { if (!document.hidden) checkExpiry(); });

  function setPlayer(clip) {
    player.pause();
    active = clip;
    const link = $('download');
    $('player-toggle').disabled = $('scrub').disabled = !clip;
    $('timestamps').hidden = !clip;
    $('podcast-timeline').replaceChildren();
    $('podcast-timeline').hidden = !clip?.segments.length;
    $('playhead').hidden = !clip;
    link.setAttribute('aria-disabled', String(!clip));
    if (!clip) {
      player.removeAttribute('src');
      player.load();
      link.removeAttribute('href');
      link.removeAttribute('download');
    } else {
      player.src = clip.url;
      link.href = clip.url;
      link.download = filename(current().title)+'.wav';
      for (const segment of clip.segments) {
        const jump = button('',segment.speaker,() => seek(segment.start));
        jump.style.flex = String(segment.duration);
        jump.style.color = colors[segment.who];
        jump.title = segment.speaker + ' · ' + time(segment.start);
        $('podcast-timeline').append(jump);
      }
    }
    updatePlayer();
  }
  function play() {
    checkExpiry();
    if (!active) { notify('Generate audio to play this script.'); return; }
    player.play().catch(() => notify('Press play to listen.'));
  }
  function seek(start) { player.currentTime = start; play(); }
  function download() {
    checkExpiry();
    if (active) $('download').click();
    else notify('Generate audio first to download a WAV.');
  }
  $('player-toggle').onclick = () => player.paused ? play() : player.pause();
  $('scrub').oninput = () => { if (active) player.currentTime = Number($('scrub').value)*active.duration; };
  function draw(fraction) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const scale = devicePixelRatio || 1;
    if (canvas.width !== Math.round(width*scale) || canvas.height !== Math.round(height*scale)) {
      canvas.width = Math.round(width*scale);
      canvas.height = Math.round(height*scale);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,width,height);
    const n = Math.min(480,Math.ceil(width/5)), step = width/n;
    const levels = active?.levels;
    for (let i=0;i<n;i++) {
      const ratio = (i+.5)/n;
      const seg = active?.segments.find(s => (s.start+s.duration)/active.duration >= ratio);
      const level = levels ? levels[Math.floor(ratio*levels.length)] : 0;
      const size = levels ? Math.max(2.5,Math.pow(level,.68)*height*.88) : 2;
      ctx.fillStyle = seg ? colors[seg.who] : ratio < fraction ? '#26f7ff' : active ? '#41738f' : '#346077';
      ctx.beginPath();
      ctx.roundRect(i*step,(height-size)/2,Math.min(3,step*.55),size,2);
      ctx.fill();
    }
  }
  function updatePlayer() {
    cancelAnimationFrame(frame);
    const t = active ? player.currentTime || 0 : 0;
    const fraction = active ? Math.min(1,t/active.duration) : 0;
    $('scrub').value = fraction;
    $('player-toggle').setAttribute('aria-label',player.paused ? 'Play audio' : 'Pause audio');
    $('playhead').style.left = 100*fraction+'%';
    const summary = time(t)+' / '+time(active?.duration || 0);
    if ($('player-time').textContent !== summary) {
      $('player-time').textContent = summary;
      $('scrub').setAttribute('aria-valuetext',summary);
    }
    draw(fraction);
    if (active?.segments.length) {
      const selected = active.segments.findIndex(s => t >= s.start && t < s.start+s.duration);
      document.querySelectorAll('.turn-line').forEach((line,i) => line.classList.toggle('speaking',i === selected && t > 0));
    }
    if (!player.paused && !player.ended) frame = requestAnimationFrame(updatePlayer);
  }
  for (const event of ['play','pause','seeked','ended','loadedmetadata']) player.addEventListener(event,updatePlayer);
  new ResizeObserver(() => updatePlayer()).observe(canvas);
  window.addEventListener('resize',resizeTurns);

  function transcript(clip) {
    if (active !== clip) return;
    openTool('time-tool','Timestamps');
    $('transcript-info').textContent = clip.segments.length ? 'Select a turn to play from there.' : 'Automatic word timestamps are approximate.';
    const box = $('transcript-words');
    box.replaceChildren();
    for (const unit of (clip.words || clip.segments)) {
      const text = unit.speaker ? time(unit.start)+'   '+unit.speaker+' · '+unit.text : unit.text;
      const jump = button(unit.speaker ? 'time-turn' : 'time-word',text,() => { closeTool(); seek(unit.start); });
      jump.title = time(unit.start);
      box.append(jump);
    }
  }
  $('timestamps').onclick = () => {
    const clip = active;
    if (!clip) return;
    if (clip.segments.length || clip.words) { transcript(clip); return; }
    if (clip.blob.size > 2900000) { notify('Use a shorter recording for word timestamps.'); return; }
    review('Word timestamps','Transcribe this recording?','This sends the WAV to your connected AI account and may use credits.','Transcribe');
    $('review-confirm').onclick = () => run(async (signal,say) => {
      say('Preparing timestamps…');
      clip.words = await engine.timestamps(clip.blob,signal);
      return () => transcript(clip);
    });
  };

  // Every short direction, whether spoken or typed, takes this exact path.
  // Confirmation buttons are intentionally separate from conversational input.
  function command(text) {
    if (typeof text !== 'string' || !text.trim()) return false;
    const raw = text.trim().replace(/^(?:(?:hey|okay|ok)[, ]+)?(?:ava|jupiter)[, ]+/i,'')
      .replace(/^(?:can|would|could|will) you /i,'').replace(/^please /i,'');
    const words = raw.toLowerCase().replace(/[.?!,]+$/,'').replace(/\s+/g,' ').trim()
      .replace(/ (?:please|thanks|thank you|for me)$/,'');
    const fresh = /^(?:(?:create|start|write|make|open) )?(?:a )?new (podcast|narration)(?: script)?$/.exec(words);
    if (fresh) {
      if (page !== 'studio') navigate('studio','library');
      if (!busy) newScript(fresh[1]);
      return true;
    }
    const dest = /^(?:(?:show(?: me)?|open|switch to|go to|bring up|pull up|launch|start|create|make) )?(?:(?:my|a|the|new) )?(audio(?: studio)?|(?:audio )?library|narration|podcast)(?: mode| editor| view)?$/.exec(words);
    if (dest) {
      const target = ['podcast','narration'].includes(dest[1]) ? dest[1] : 'library';
      if (page !== 'studio') navigate('studio',target);
      else changeMode(target);
      return true;
    }
    if (page !== 'studio') return false;
    if (/^(?:close|minimize|hide) (?:the )?(?:audio|audio studio|studio|library)$/.test(words)) {
      leave(!words.startsWith('close'));
      return true;
    }
    if (!tools.hidden) {
      if (/^(?:go back|back|cancel|close|dismiss)$/.test(words)) closeTool();
      else if (!busy && !$('voice-tool').hidden && /^use /.test(words)) {
        pickVoice(voices.find(v => v.name.toLowerCase() === words.slice(4)));
      } else $('tool-status').textContent = 'Review the open panel or say “Go back.”';
      return true;
    }
    if (/^(?:help|audio commands|show commands)$/.test(words)) { $('audio-help').click(); return true; }
    if (/^(?:download|export) (?:the |this |my )?(?:script|text)$/.test(words)) {
      exportText(current() || chosen);
      return true;
    }
    const find = /^(?:find|search(?: for)?|show(?: me)?) (?:my )?(scripts|podcasts|narrations|creations)(?: (?:about|for|with|called) (.+))?$/.exec(words);
    if (find) {
      $('library-search').value = find[2] || '';
      $('library-kind').value = ['podcasts','narrations'].includes(find[1]) ? find[1].slice(0,-1) : '';
      changeMode('library');
      return true;
    }
    if (mode === 'library') {
      if (/^(next|previous|first|last)(?: (?:script|creation|item|one))?$/.test(words)) {
        const i = results.indexOf(chosen);
        const next = words.startsWith('first') ? 0 : words.startsWith('last') ? results.length-1 : i+(words.startsWith('next') ? 1 : -1);
        if (results[next]) {
          showExcerpt(results[next]);
          $('library-list').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
        }
      } else if (/^(open|edit|use|load)( this| that| the| selected)?(?: script| one| item| example| creation| it)?$/.test(words)) useProject(chosen);
      else if (/^(play|listen)( to)?(?: this| that| the| selected)?(?: recording| audio| one| it)?$/.test(words) && chosen) {
        if (recordings.has(chosen.id)) useProject(chosen,true);
        else notify('Open the script and generate a WAV to listen.');
      } else if (/^(clear|reset) (?:search|filters|library filters)$/.test(words)) {
        $('library-search').value = $('library-kind').value = '';
        renderIndex();
      } else return false;
      return true;
    }
    const p = current();
    const pace = /^(?:set |change )?(?:the |my )?(?:speaking )?speed(?: to)? (0?\.[6-9]|1(?:\.[0-5])?|one point [a-z]+)(?:x| times)?$/.exec(words);
    const voice = /^(?:(?:set|change|use|choose|select) )?(?:the )?(?:(.+?)(?:'s|’s)? )?voice(?: to)? (.+)$/.exec(words);
    const use = /^use (.+?)(?: for (.+))?$/.exec(words);
    const write = /^(?:write|draft)(?: me)?(?: (?:a|an))?(?: script| narration| podcast)? (?:on|about|for) (.+)$/i.exec(raw);
    const rename = /^(?:title it|title this|set (?:the )?title to|call it|rename (?:it|this) to) (.+)$/i.exec(raw);
    const append = /^(?:append|add (?:a )?(?:line|turn)(?: saying)?|add to (?:the )?script) (.+)$/i.exec(raw);
    if (pace && !podcast()) {
      const n = pace[1].startsWith('one') ? 1 + ['zero','one','two','three','four','five'].indexOf(pace[1].split(' ').at(-1))/10 : Number(pace[1]);
      if (pace[1].startsWith('one') && n < 1) return false;
      speed.value = String(n); speed.onchange();
    } else if (voice || use) {
      const name = (voice?.[2] || use?.[1]).replace(/^core$/,'kore');
      const person = voice?.[1] || use?.[2];
      const i = podcast() ? p.cast.findIndex(s => s.name.toLowerCase() === (person || 'host')) : -1;
      const v = voices.find(v => v.name.toLowerCase() === name);
      if (!v || (podcast() && i === -1) || (!podcast() && person && person !== 'narrator')) return false;
      pickVoice(v,i);
    } else if (rename) {
      title.value = rename[1].slice(0,110); title.oninput();
    } else if (append) {
      if (podcast()) addTurn(undefined,append[1]);
      else if (p.text.length + append[1].length + 2 <= 10000) {
        script.value += (script.value ? '\n\n' : '')+append[1];
        script.oninput();
        script.scrollTop = script.scrollHeight;
      } else notify('That line would exceed 10,000 characters.');
    } else if (write || /^(?:draft with ava|write (?:a |my )?script|draft(?: a script)?)$/.test(words)) drafting(write?.[1]);
    else if (/^add (?:a |another )?speaker$/.test(words) && podcast()) addSpeaker();
    else if (/^add (?:a |another )?(turn|line)$/.test(words) && podcast()) addTurn();
    else if (/^save(?: (?:my|this|the))?(?: script| podcast| narration)?(?: to (?:the )?library)?$/.test(words)) save();
    else if (/^(?:generate|render|create|make)(?: (?:my|this|the))?(?: audio| narration| podcast| wav)?$/.test(words)) generate();
    else if (/^(?:play|resume)(?: (?:the |my )?(?:recording|audio|podcast|narration|it))?$/.test(words)) play();
    else if (/^(?:pause|stop)(?: (?:the )?(?:recording|audio|podcast|narration|it|playback))?$/.test(words)) player.pause();
    else if (/^(?:restart|play from the beginning)$/.test(words)) seek(0);
    else if (/^download(?: (?:the |my )?(?:wav|recording|audio|podcast|narration|it))?$/.test(words)) download();
    else if (/^(?:open|show|choose|change) (?:the )?(?:voices?|voice picker)$/.test(words)) voicePicker(podcast()?0:-1);
    else if (/^preview (?:the |my )?(?:voice|host|guest)$/.test(words)) sample(podcast()?p.cast[words.endsWith('guest') ? 1 : 0].voice:p.voice);
    else if (/^(?:show|open) (?:the )?(?:timestamps|transcript)$/.test(words) && active) $('timestamps').click();
    else return false;
    return true;
  }

  document.addEventListener('keydown',event => {
    if (event.key !== 'Escape' || page !== 'studio' || !$('desktop-voice-menu').hidden ||
        !$('vibe-page').hidden || document.querySelector('dialog[open]') || window.desktopVoice?.isAsking()) return;
    if (!tools.hidden) closeTool();
    else if (document.activeElement === $('library-search') && $('library-search').value) return;
    else leave(true);
  });
  window.addEventListener('studio-session',({detail}) => {
    if (detail.signedIn) {
      if (page === 'studio' && mode === 'library') refreshIndex();
      return;
    }
    if (!detail.wasSignedIn) return;
    ++lookup;
    busy?.abort();
    for (const id of recordings.keys()) expire(id);
    items = []; results = []; chosen = null;
    $('library-kind').value = '';
    $('draft-panel').hidden = true;
    $('audio-feedback').textContent = '';
    $('review-extra').replaceChildren();
    $('library-count').textContent = '';
    $('library-state').textContent = '';
    for (const field of ['idea','draft','custom-tone','direction','script','script-title','library-search','speaker-name']) $(field).value = '';
    for (const area of ['speaking-turns','library-list','library-excerpt','transcript-words','review-title','review-text','library-title','library-meta']) $(area).replaceChildren();
    resetEditors();
    mode = 'library';
    minimized = false;
    if (page === 'studio') navigate('overview');
  });
  return {command, pause:() => { player.pause(); $('sample-audio').pause(); }};
})();
