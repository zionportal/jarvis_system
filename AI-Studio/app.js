// One Audio window, three independent editors, one library and one transport.
window.audioStudio = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const auth = window.studioSession, library = window.audioLibrary, engine = window.audioEngine;
  const studio = $('studio-page'), player = $('audio'), tools = $('audio-tools');
  const title = $('script-title'), script = $('script'), speed = $('speed');
  const {modes,starters,blank,speaker,plain,validScript,parseDialogue} = window.audioScripts;
  const colors = ['#4bf4ff','#ffc44d','#83e8ba','#ceacff','#ff9a8d'];
  const editors = {}, dirty = new Set(), recordings = new Map();
  let page = 'overview', mode = 'library', minimized = false, voices = [];
  let items = [], results = [], chosen, lookup = 0, noticeTimer, busy, returnFocus;
  let localWork = 0;
  async function trackLocal(task) {
    ++localWork;
    try { return await task; }
    finally { --localWork; }
  }
  const current = () => editors[mode];
  const story = () => mode === 'story';
  const dialogue = () => mode === 'podcast' || story();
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

  let returnToCabinet = false;
  function navigate(next, target) {
    if (next === 'vibe') { window.dotShowConversation(); return; }
    if (Object.hasOwn(modes,next)) {
      target = next;
      next = 'studio';
    }
    if (!['overview','studio','account','cabinet'].includes(next)) return;
    if (page==='cabinet'&&window.studioCabinet?.preventLeave?.(target)) return;
    const audio = next === 'studio';
    if (audio && page !== 'studio') returnToCabinet = page === 'cabinet';
    window.dotBeforeNavigate?.(next, page);
    page = next;
    document.body.classList.toggle('overview-mode', page !== 'account');
    document.body.classList.toggle('audio-mode', audio);
    document.body.classList.toggle('cabinet-mode', page === 'cabinet');
    $('cabinet-page').hidden = page !== 'cabinet';
    $('overview-page').hidden = page === 'account';
    $('account-page').hidden = page !== 'account';
    studio.hidden = !audio;
    $('crumb').textContent = {overview:'Overview',studio:'Audio',account:'Settings',cabinet:'Cabinet'}[page];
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
    if (page === 'cabinet') window.studioCabinet?.open(target);
  }
  window.workspaceNavigate = navigate;
  window.workspacePage = () => page;
  document.querySelector('[data-study]').onclick=()=>navigate('cabinet',{name:'Bible Study'});
  document.querySelector('[data-radar]').onclick=()=>navigate('cabinet',{radar:{}});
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
    if (returnToCabinet && auth.signedIn) navigate('cabinet',{resume:true});
    else navigate('overview');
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
      type.append(icon(p.mode === 'story' ? 'story-tab' : p.mode === 'podcast' ? 'podcast-generate' : 'desktop-history'));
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
    $('library-meta').textContent = $('library-meta').title = p ? modes[p.mode] + '   /   ' + voicesIn(p) : '';
    if (!p) return;
    $('library-open').querySelector('span').textContent = p.created ? 'Open script' : 'Use example';
    if (p.turns) {
      let sceneNumber = 0;
      for (const turn of p.turns) {
        if (turn.scene !== undefined) excerpt.append(element('div','excerpt-scene',
          'Scene ' + (++sceneNumber) + (turn.scene ? '  ·  ' + turn.scene : '')));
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
    useProject(blank(kind));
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
        await trackLocal(library.remove(p.id));
        expire(p.id);
        if (editors[p.mode].id === p.id) editors[p.mode] = structuredClone(starters.find(s => s.mode === p.mode));
        chosen = null;
        await refreshIndex();
      });
  };

  function renderEditor() {
    const p = current();
    $('editor-kind').textContent = story() ? 'Scenes' : dialogue() ? 'Conversation' : 'Script';
    $('add-turn').querySelector('span').textContent = story() ? 'Add line' : 'Add turn';
    $('turn-actions').hidden = !dialogue();
    $('add-scene').hidden = !story();
    $('add-speaker').title = story() ? 'Add character' : 'Add speaker';
    $('add-speaker').setAttribute('aria-label',$('add-speaker').title);
    $('podcast-generate').querySelector('span').textContent = story() ? 'Generate story' : 'Generate podcast';
    $('narration-editor').hidden = $('narration-controls').hidden = dialogue();
    $('podcast-editor').hidden = $('podcast-controls').hidden = !dialogue();
    title.value = p.title;
    if (dialogue()) {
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
    const speech = p.turns ? p.turns.map(t => t.text).join(' ') : text;
    const words = speech.trim() ? speech.trim().split(/\s+/).length : 0;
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

  function renderCast() {
    const row = $('cast'), p = current();
    row.replaceChildren();
    row.dataset.size = p.cast.length;
    p.cast.forEach((s,i) => {
      const chip = element('div','cast-chip a-outline');
      chip.style.setProperty('--speaker',colors[i]);
      const listen = button('cast-preview','',() => sample(s.voice));
      listen.append(icon('sample-selected'));
      listen.setAttribute('aria-label','Preview '+s.name+' voice');
      listen.title = 'Preview '+s.name+' voice';
      const editName = button('cast-pick','',() => voicePicker(i));
      editName.setAttribute('aria-label','Edit '+s.name+' voice');
      editName.title = s.name+' · Search voices'+(story() && !i ? '' : ' or rename');
      editName.append(element('span','',s.name));
      if (!story() || i) editName.append(document.querySelector('.audio-title svg').cloneNode(true));
      const choice = element('label','cast-choice');
      const select = element('select','cast-voice');
      select.setAttribute('aria-label','Voice for '+s.name);
      for (const [isLocal,caption] of [[true,'Jupiter · Free'],[false,'Studio · May use credits']]) {
        const group = element('optgroup','');
        group.label = caption;
        for (const v of voices) {
          if (engine.local(v.id) !== isLocal) continue;
          const opt = new Option(v.name,v.id);
          opt.title = v.description;
          opt.disabled = !v.ready;
          group.append(opt);
        }
        if (group.children.length) select.append(group);
      }
      if (!voices.some(v => v.id === s.voice)) {
        const missing = new Option(s.voice+' · Unavailable',s.voice);
        missing.disabled = true;
        select.add(missing);
      }
      select.value = s.voice;
      select.title = 'Voice for '+s.name+' · '+s.voice;
      select.onchange = () => {
        if (!voices.some(v => v.id === select.value && v.ready)) return;
        s.voice = select.value;
        select.title = 'Voice for '+s.name+' · '+s.voice;
        edit();
      };
      choice.append(select,icon('voice-picker'));
      chip.append(listen,editName,choice);
      row.append(chip);
    });
    $('add-speaker').hidden = p.cast.length >= 5;
    castEdges();
  }
  function castEdges() {
    const row = $('cast');
    const overflow = row.scrollWidth > row.clientWidth + 2;
    // Reserve both arrow slots together. Re-evaluate with all available space on resize.
    $('cast-prev').hidden = $('cast-next').hidden = !overflow;
    $('cast-prev').disabled = row.scrollLeft < 2;
    $('cast-next').disabled = row.scrollWidth-row.clientWidth-row.scrollLeft < 2;
  }
  function revealVoice(i) {
    $('cast').children[i]?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function scrollCast(direction) {
    const row = $('cast');
    const distance = row.children[1]?.offsetLeft - row.firstElementChild.offsetLeft;
    row.scrollBy({left:direction*(distance || row.clientWidth),behavior:'instant'});
    castEdges();
  }
  $('cast-prev').onclick = () => scrollCast(-1);
  $('cast-next').onclick = () => scrollCast(1);
  $('cast').onscroll = castEdges;
  new ResizeObserver(() => {
    $('cast-prev').hidden = $('cast-next').hidden = true;
    castEdges();
  }).observe($('cast-strip'));
  function addSpeaker(name) {
    if (!dialogue()) return;
    const p = current();
    if (p.cast.length >= 5) { notify('Use up to five speakers.'); return; }
    const i = p.cast.length;
    const s = speaker(i,mode);
    if (name) {
      if (!validName(name,p.cast)) { notify('Choose a unique name up to 30 characters.'); return; }
      s.name = name;
    } else {
      let n = i;
      while (p.cast.some(v => v.name.toLowerCase() === s.name.toLowerCase())) s.name = speaker(++n,mode).name;
    }
    p.cast.push(s);
    edit();
    renderCast();
    renderTurns();
    revealVoice(i);
    if (!name) voicePicker(i);
  }
  $('add-speaker').onclick = () => addSpeaker();

  // Focus can move to the direction box while the selected scene stays active.
  const sceneFocus = new WeakMap();
  function sceneRange(p) {
    const index = p.turns.indexOf(sceneFocus.get(p));
    if (p.mode !== 'story' || index === -1) return;
    const start = p.turns.findLastIndex((t,i) => i <= index && t.scene !== undefined);
    const next = p.turns.findIndex((t,i) => i > index && t.scene !== undefined);
    return {start,end:next < 0 ? p.turns.length : next};
  }
  function sceneBreak(turn,index,number) {
    const bar = element('div','scene-break');
    const title = element('input','scene-name');
    title.maxLength = 80;
    title.value = turn.scene;
    title.placeholder = 'Name this scene';
    title.setAttribute('aria-label','Title of scene '+number);
    title.onfocus = () => sceneFocus.set(current(),turn);
    title.oninput = () => { turn.scene = title.value; edit(); };
    title.onkeydown = event => {
      if (event.key === 'Enter' && !event.isComposing) focusTurn(index);
    };
    bar.append(element('span','','Scene '+String(number).padStart(2,'0')),title);
    if (index) {
      const merge = button('merge-scene','',() => {
        delete turn.scene;
        edit(); renderTurns(); focusTurn(index);
      });
      merge.title = 'Merge into previous scene and keep all lines';
      merge.setAttribute('aria-label','Merge scene '+number+' with the previous scene');
      merge.append(icon('audio-close'));
      bar.append(merge);
    }
    return bar;
  }
  function addScene(name='') {
    const p = current();
    if (p.turns.length >= 40) { notify('Use up to 40 lines.'); return; }
    const first = p.turns[0];
    if (name && p.turns.length === 1 && !first.scene && !first.text.trim()) first.scene = name.slice(0,80);
    else p.turns.push({scene:name.slice(0,80),who:0,text:''});
    edit(); renderTurns();
    if (name) focusTurn(p.turns.length-1);
    else [...$('speaking-turns').querySelectorAll('.scene-name')].at(-1).focus();
  }
  function goToScene(which) {
    const bars = [...document.querySelectorAll('.scene-break')];
    const top = $('podcast-editor').getBoundingClientRect().top;
    const p = current(), active = sceneRange(p);
    let i = active ? p.turns.slice(0,active.start).filter(t => t.scene !== undefined).length :
      Math.max(0,bars.findLastIndex(bar => bar.getBoundingClientRect().top <= top+4));
    if (which === 'next') i++;
    else if (which === 'previous') i--;
    else i = Number(which)-1;
    const target = bars[i];
    if (!target) { notify('There are '+bars.length+' scenes.'); return; }
    target.scrollIntoView({block:'start'});
    target.querySelector('input').focus({preventScroll:true});
  }
  $('add-scene').onclick = () => addScene();

  function renderTurns() {
    const p = current();
    $('speaking-turns').replaceChildren();
    let sceneNumber = 0;
    p.turns.forEach((t,i) => {
      if (t.scene !== undefined) $('speaking-turns').append(sceneBreak(t,i,++sceneNumber));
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
      text.placeholder = story() ? 'Write a line…' : 'What do they say?';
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
        if (!/\n/.test(body) || !/^\s*[^:\n]{1,30}:/.test(body) && !(story() && /^# /.test(body))) return;
        e.preventDefault();
        try { replaceContent(parseDialogue(body,p.cast,mode)); }
        catch (error) { notify(error.message); }
      };
      const remove = button('remove-turn','',() => {
        if (p.turns.length <= (story() ? 1 : 2)) return;
        const next = p.turns[i+1];
        if (t.scene !== undefined && next && next.scene === undefined) next.scene = t.scene;
        p.turns.splice(i,1);
        edit(); renderTurns();
        focusTurn(Math.min(i,p.turns.length-1));
      });
      remove.append(icon('audio-close'));
      remove.setAttribute('aria-label','Remove turn '+(i+1));
      remove.disabled = p.turns.length <= (story() ? 1 : 2);
      if (story()) line.addEventListener('focusin',() => sceneFocus.set(p,t));
      line.append(who,text,remove);
      $('speaking-turns').append(line);
    });
    $('add-turn').disabled = $('add-scene').disabled = p.turns.length >= 40;
    resizeTurns();
  }
  function resizeTurn(t) {
    if (CSS.supports('field-sizing','content')) return;
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
  }
  function resizeTurns() {
    if (page === 'studio' && dialogue()) document.querySelectorAll('.turn-text').forEach(resizeTurn);
  }
  function focusTurn(index) {
    document.querySelectorAll('.turn-text')[index]?.focus();
  }
  function addTurn(after, words='', who) {
    const p = current();
    if (p.turns.length >= 40) { notify('Use up to 40 lines.'); return; }
    const i = after ?? (sceneRange(p)?.end ?? p.turns.length) - 1;
    p.turns.splice(i+1,0,{who:who ?? (p.turns[i].who+1) % p.cast.length, text:words});
    edit(); renderTurns(); focusTurn(i+1);
  }
  $('add-turn').onclick = () => addTurn();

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
      const text = (await trackLocal(file.text())).replace(/\r\n?/g,'\n').trim();
      if (p !== current()) return;
      if (!text || text.length > 10000 || text.includes('\0')) throw Error('Use 1 to 10,000 characters of plain text.');
      replaceContent(dialogue() ? parseDialogue(text,p.cast,mode) : {text},file.name.replace(/\.txt$/i,''));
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
    const subject = dialogue() ? p.cast[index] : p;
    if (!subject) return;
    if (subject.voice !== v.id) { subject.voice = v.id; edit(); }
    closeTool();
    renderEditor();
    if (dialogue()) revealVoice(index);
  }
  function validName(name,cast,except=-1) {
    return name && name.length <= 30 && !/[:\r\n]|^#/.test(name) &&
      !cast.some((s,i) => i !== except && s.name.toLowerCase() === name.toLowerCase());
  }
  function renameSpeaker() {
    const i = editingSpeaker;
    if (i < 0) return true;
    const input = $('speaker-name');
    const name = input.value.trim(), p = current();
    if (!validName(name,p.cast,i)) {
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
    if (!openTool('voice-tool',index < 0 ? 'Narrator voice' : 'Voice for '+current().cast[index].name)) return;
    editingSpeaker = index;
    $('speaker-details').hidden = index < 0;
    if (index >= 0) {
      const p = current();
      $('speaker-name').value = p.cast[index].name;
      $('speaker-name').readOnly = story() && index === 0;
      $('remove-speaker').hidden = story() ? index === 0 : p.cast.length <= 2;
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
    const active = dialogue() ? p.cast[editingSpeaker].voice : p.voice;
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
  function loadVoices(data) {
    voices = [...engine.localVoices,...data];
    $('engine-status').textContent = data.length ? 'Ready to create' : 'Jupiter voices only';
    if (page !== 'studio' || !current()) return;
    if (dialogue()) { renderCast(); count(); }
    else renderEditor();
    if (!tools.hidden && !$('voice-tool').hidden) listVoices();
  }
  fetch('/voices.json').then(r => r.ok ? r.json() : []).catch(() => [])
    .then(data => loadVoices(Array.isArray(data) ? data : []));

  function drafting(topic) {
    if (!openTool('draft-tool', story() ? 'Draft a story' : dialogue() ? 'Draft a podcast' : 'Draft narration')) return;
    $('solo-story').hidden = !story();
    $('content-speaker-label').hidden = !dialogue();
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
    const params = {idea,tone,speakers,format:dialogue() ? mode : 'single',length:$('content-length').value};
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
      const cast = Array.from({length:Number($('draft-panel').dataset.speakers)},(_,i) => current().cast?.[i] || speaker(i,mode));
      const data = dialogue() ? parseDialogue(text,cast,mode,true) : {text};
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
      const stored = await trackLocal(library.save(record));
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
        jump.title = (segment.scene ? segment.scene+' · ' : '') + segment.speaker + ' · ' + time(segment.start);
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
    let scene = 0;
    for (const unit of (clip.words || clip.segments)) {
      if (unit.scene !== undefined) box.append(element('div','excerpt-scene','Scene '+(++scene)+(unit.scene ? '  ·  '+unit.scene : '')));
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

  function speakerIndex(person) {
    if (!person) return 0;
    const name = person.toLowerCase().replace(/^the /,'').replace(/['’]s$/,'').trim();
    const cast = current().cast;
    const named = cast.findIndex(s => s.name.toLowerCase() === name);
    if (named >= 0) return named;
    const slot = /^(speaker|character) (one|two|three|four|five|[1-5])$/.exec(name);
    if (slot) {
      const n = Number(slot[2]) || ['','one','two','three','four','five'].indexOf(slot[2]);
      const i = story() && slot[1] === 'character' ? n : n-1;
      if (cast[i]) return i;
    }
    return -1;
  }

  function appendLine(text,who) {
    const p = current();
    const {start,end} = sceneRange(p) || {start:0,end:p.turns.length};
    const empty = p.turns.findIndex((t,i) => i >= start && i < end && !t.text.trim() &&
      (story() || who === undefined || t.who === who));
    if (empty < 0) { addTurn(end-1,text,who); return; }
    if (who !== undefined) p.turns[empty].who = who;
    p.turns[empty].text = text;
    edit(); renderTurns(); focusTurn(empty);
  }

  // Every short direction, whether spoken or typed, takes this exact path.
  // Confirmation buttons are intentionally separate from conversational input.
  function command(text) {
    if (typeof text !== 'string' || !text.trim()) return false;
    const raw = text.trim().replace(/^(?:(?:hey|okay|ok)[, ]+)?(?:ava|jupiter)[, ]+/i,'')
      .replace(/^(?:can|would|could|will) you /i,'').replace(/^please /i,'');
    const words = raw.toLowerCase().replace(/[.?!,]+$/,'').replace(/\s+/g,' ').trim()
      .replace(/ (?:please|thanks|thank you|for me)$/,'');
    const fresh = /^(?:(?:create|start|write|make|open) )?(?:a )?new (podcast|narration|story)(?: script)?$/.exec(words);
    if (fresh) {
      if (page !== 'studio') navigate('studio','library');
      if (!busy) newScript(fresh[1]);
      return true;
    }
    const dest = /^(?:(?:show(?: me)?|open|switch to|go to|bring up|pull up|launch|start|create|make) )?(?:(?:my|a|the|new) )?(audio(?: studio)?|(?:audio )?library|narration|podcast|story)(?: mode| editor| view)?$/.exec(words);
    if (dest) {
      const target = ['podcast','narration','story'].includes(dest[1]) ? dest[1] : 'library';
      if (page !== 'studio') navigate('studio',target);
      else changeMode(target);
      return true;
    }
    const find = /^(?:find|search(?: for)?|show(?: me)?) (?:my )?(scripts|podcasts|narrations|stories|creations)(?: (?:about|for|with|called) (.+))?$/.exec(words);
    if (find) {
      $('library-search').value = find[2] || '';
      $('library-kind').value = ({podcasts:'podcast',narrations:'narration',stories:'story'})[find[1]] || '';
      if (page !== 'studio') navigate('studio','library');
      else changeMode('library');
      return true;
    }
    const specificDraft = /^(?:write|draft)(?: me)?(?: a)? (story|podcast|narration)(?: (?:on|about|for) (.+))?$/i.exec(raw.replace(/[.?!]+$/,''));
    if (specificDraft) {
      if (busy) return true;
      const kind = specificDraft[1].toLowerCase();
      if (page !== 'studio') navigate('studio',kind);
      else changeMode(kind);
      drafting(specificDraft[2] || '');
      return true;
    }
    if (page !== 'studio') return false;
    if (/^(?:close|minimize|hide) (?:the )?(?:audio|audio studio|studio|library|story|podcast|narration)$/.test(words)) {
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
    const forRole = /^(?:set|change) (?:the )?voice for (.+?) to (.+)$/.exec(words);
    const chooseRole = /^(?:open|show|pick|choose|change) (?:the |a )?(?:voices?|voice picker) for (.+)$/.exec(words);
    const preview = /^preview (?:the |my )?(.+?)(?: voice)?$/.exec(words);
    const addRole = /^add (?:a |another )?(?:speaker|character)(?: (?:called|named) (.+))?$/i.exec(raw.replace(/[.?!]+$/,''));
    const renameRole = /^rename (?:the )?(.+?) to (.+)$/i.exec(raw.replace(/[.?!]+$/,''));
    const scene = /^(?:add|new|start) (?:a )?(?:new )?scene(?: (?:called|named) (.+))?$/i.exec(raw.replace(/[.?!]+$/,''));
    const moveScene = /^(?:go to |show |open )?(?:the )?(?:(next|previous) scene|scene (\d+|one|two|three|four|five))$/.exec(words);
    const line = /^add (?:a )?(?:line|turn) for (.+?) (?:saying|that says) (.+)$/i.exec(raw);
    const voice = forRole || /^(?:(?:set|change|use|choose|select) )?(?:the )?(?:(.+?)(?:'s|’s)? )?voice(?: to)? (.+)$/.exec(words);
    const use = /^use (.+?)(?: for (.+))?$/.exec(words);
    const write = /^(?:write|draft)(?: me)?(?: (?:a|an))?(?: script| narration| podcast)? (?:on|about|for) (.+)$/i.exec(raw);
    const rename = /^(?:title it|title this|set (?:the )?title to|call it|rename (?:it|this) to) (.+)$/i.exec(raw);
    const append = /^(?:append|add (?:a )?(?:line|turn)(?: saying)?|add to (?:the )?script) (.+)$/i.exec(raw);
    if (pace && !dialogue()) {
      const n = pace[1].startsWith('one') ? 1 + ['zero','one','two','three','four','five'].indexOf(pace[1].split(' ').at(-1))/10 : Number(pace[1]);
      if (pace[1].startsWith('one') && n < 1) return false;
      speed.value = String(n); speed.onchange();
    } else if (chooseRole && dialogue()) {
      const i = speakerIndex(chooseRole[1]);
      if (i < 0) return false;
      voicePicker(i);
    } else if (preview) {
      const person = preview[1] === 'voice' ? '' : preview[1];
      if (dialogue()) {
        const i = speakerIndex(person);
        if (i < 0) return false;
        sample(p.cast[i].voice);
      } else if (!person || person === 'narrator') sample(p.voice);
      else return false;
    } else if (voice || use) {
      const name = (voice?.[2] || use?.[1]).replace(/^core$/,'kore');
      const person = voice?.[1] || use?.[2];
      const i = dialogue() ? speakerIndex(person) : -1;
      const v = voices.find(v => v.name.toLowerCase() === name);
      if (!v || (dialogue() && i === -1) || (!dialogue() && person && person !== 'narrator')) return false;
      pickVoice(v,i);
    } else if (rename) {
      title.value = rename[1].slice(0,110); title.oninput();
    } else if (renameRole && dialogue()) {
      const i = speakerIndex(renameRole[1]);
      if (i < 0 || story() && i === 0) return false;
      if (!validName(renameRole[2],p.cast,i)) notify('Choose a unique name up to 30 characters.');
      else { p.cast[i].name = renameRole[2]; edit(); renderEditor(); revealVoice(i); }
    } else if (scene && story()) addScene(scene[1]);
    else if (moveScene && story()) goToScene(moveScene[1] || Number(moveScene[2]) ||
      ['','one','two','three','four','five'].indexOf(moveScene[2]));
    else if (line && dialogue()) {
      const i = speakerIndex(line[1]);
      if (i < 0) return false;
      appendLine(line[2],i);
    } else if (append) {
      if (dialogue()) appendLine(append[1]);
      else if (p.text.length + append[1].length + 2 <= 10000) {
        script.value += (script.value ? '\n\n' : '')+append[1];
        script.oninput();
        script.scrollTop = script.scrollHeight;
      } else notify('That line would exceed 10,000 characters.');
    } else if (write || /^(?:draft with ava|write (?:a |my )?script|draft(?: a script)?)$/.test(words)) drafting(write?.[1]);
    else if (addRole && dialogue()) addSpeaker(addRole[1]);
    else if (/^add (?:a |another )?(turn|line)$/.test(words) && dialogue()) addTurn();
    else if (/^save(?: (?:my|this|the))?(?: script| podcast| narration| story)?(?: to (?:the )?library)?$/.test(words)) save();
    else if (/^(?:generate|render|create|make)(?: (?:my|this|the))?(?: audio| narration| podcast| story| wav)?$/.test(words)) generate();
    else if (/^(?:play|resume)(?: (?:the |my )?(?:recording|audio|podcast|narration|story|it))?$/.test(words)) play();
    else if (/^(?:pause|stop)(?: (?:the )?(?:recording|audio|podcast|narration|story|it|playback))?$/.test(words)) player.pause();
    else if (/^(?:restart|play from the beginning)$/.test(words)) seek(0);
    else if (/^download(?: (?:the |my )?(?:wav|recording|audio|podcast|narration|story|it))?$/.test(words)) download();
    else if (/^(?:open|show|choose|change) (?:the )?(?:voices?|voice picker)$/.test(words)) voicePicker(dialogue()?0:-1);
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
    $('library-state').textContent = $('library-meta').title = '';
    for (const field of ['idea','draft','custom-tone','direction','script','script-title','library-search','speaker-name']) $(field).value = '';
    for (const area of ['cast','voice-options','audio-tool-name','tool-status','speaking-turns','library-list','library-excerpt','transcript-words','review-title','review-text','library-title','library-meta']) $(area).replaceChildren();
    resetEditors();
    mode = 'library';
    minimized = false;
    if (page === 'studio') navigate('overview');
  });
  function fromCampaign(title,text) {
    if (page!=='cabinet'||busy||!auth.signedIn||!text.trim()||text.length>10000) return false;
    navigate('studio','library');
    useProject({...blank('narration'),title:title.slice(0,160),text});
    return true;
  }
  // Reload only from an empty desk. Minimized tools, unsaved audio in another
  // editor, and a receiver awaiting approval all outlive the visible page.
  function clearDesk(forCampaign) {
    if (window.studioResting?.reviewing || window.studioResting?.arranging ||
        (!forCampaign && window.studioResting?.hasScratchpad)) return false;
    if (document.readyState !== 'complete' || auth?.signedIn !== true ||
        (page !== 'overview' && !(forCampaign && page === 'cabinet')) ||
        $('overview-page')?.hidden !== false || !document.body.classList.contains('overview-mode')) return false;
    if (busy || localWork || minimized || active || recordings.size || dirty.size ||
        library?.hasVolatile !== false || Object.values(editors).some(p => !p.id)) return false;
    const links = window.StudioScreenLinks;
    if (!window.studioScreens || typeof links?.get !== 'function' ||
        (!forCampaign && (links.get('tv') || links.get('tablet')))) return false;
    if (window.vibeIsIdle?.() !== true || window.desktopVoice?.isAsking?.() !== false ||
        $('desktop-voice')?.getAttribute('aria-pressed') !== 'false' || window.mailCenter?.active !== false ||
        window.speechSynthesis?.speaking || window.speechSynthesis?.pending) return false;
    if (document.querySelector('dialog[open], .vibe-floating, body.dot-available, body.sc-park') ||
        document.activeElement?.matches('input, textarea, select') || document.activeElement?.isContentEditable ||
        [...document.querySelectorAll('audio, video')].some(media => !media.paused || media.srcObject)) return false;
    const closed = ['studio-page','cabinet-page','account-page','vibe-page','audio-tools','desktop-voice-menu',
      'dot-mic-indicator','mail-center','mail-restore','desktop-results','cards-restore','j-cancel',
      'screens-status','screens-prompt','screens-park','screens-return','screens-note'];
    const drafts = ['idea','draft','custom-tone','direction','desktop-question','vibe-text',
      'account-password','account-confirm','signin-password'];
    return closed.every(id => (forCampaign && (id === 'cabinet-page' || id === 'screens-note')) ||
      $(id)?.hidden === true) && drafts.every(id => $(id)?.value === '');
  }
  window.studioWorkIsIdle = () => clearDesk(false);
  window.studioCanOpenCampaign = () => clearDesk(true);
  return {command,fromCampaign, pause:() => { player.pause(); $('sample-audio').pause(); }};
})();
