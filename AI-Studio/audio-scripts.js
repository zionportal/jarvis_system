// Script data is independent of the player. Scene names are navigation metadata.
window.audioScripts = (() => {
  'use strict';
  const modes = {narration:'Narration',podcast:'Podcast',story:'Story',library:'Library'};
  const names = ['Host','Guest','Speaker 3','Speaker 4','Speaker 5'];
  const role = (i,kind) => kind === 'story' ? (i ? 'Character '+i : 'Narrator') : names[i] || 'Speaker '+(i+1);
  const speaker = (i,kind) => ({name:role(i,kind),voice:i%2 ? 'David' : 'Zira'});
  const starters = [
    {id:'start-narration', mode:'narration', title:'The city that powers itself', voice:'Kore', speed:1,
      text:'Imagine waking up in a city where every window captures sunlight.\nBy noon, the glass towers have stored enough energy to light the streets after dark.\nWhat if the next power plant was the building you walked into this morning?'},
    {id:'start-podcast', mode:'podcast', title:'The city that powers itself', cast:[{name:'Host',voice:'Kore'}, {name:'Guest',voice:'Charon'}],
      turns:[{who:0,text:'What if every window could generate electricity?'}, {who:1,text:'That’s the idea behind solar glass.'},
        {who:0,text:'So my office could power the streetlights?'}, {who:1,text:'Exactly. Store it by day and use it after dark.'}]},
    {id:'start-story',mode:'story',title:'Three flashes across the lake',
      cast:[speaker(0,'story'),{name:'Eli',voice:'David'}],
      turns:[{scene:'The signal',who:0,text:'At midnight, a light blinked on the empty island.'},
        {who:1,text:'Three short flashes. That was our code.'},
        {scene:'The crossing',who:0,text:'At dawn, a paper boat arrived. Eli unfolded it.'},
        {who:1,text:'My handwriting. Tomorrow’s date.'}]}
  ];

  function blank(kind) {
    const p = {mode:kind,title:''};
    if (kind === 'narration') return {...p,voice:'Zira',speed:1,text:''};
    p.cast = [speaker(0,kind)];
    if (kind === 'podcast') p.cast.push(speaker(1,kind));
    p.turns = kind === 'story' ? [{scene:'',who:0,text:''}] : [{who:0,text:''},{who:1,text:''}];
    return p;
  }

  function plain(p) {
    if (!p.turns) return p.text;
    return p.turns.map(t => {
      const heading = t.scene === undefined ? '' : '# ' + t.scene + '\n';
      return heading + p.cast[t.who].name + ': ' + t.text.replace(/\n/g,'\n  ');
    }).join('\n');
  }

  function validScript(p) {
    if (plain(p).length > 10000) throw Error('Use a script under 10,000 characters.');
    if (!p.turns) {
      if (!p.text.trim()) throw Error('Add a script first.');
      return;
    }
    if (p.turns.length > 40) throw Error('Use 40 lines or fewer.');
    if (p.mode === 'story') {
      if (!p.turns.length || p.turns.some(t => !t.text.trim())) throw Error('Finish or remove empty story lines.');
    } else if (new Set(p.turns.map(t => t.who)).size < 2 || p.turns.some(t => !t.text.trim())) {
      throw Error('Add dialogue for at least two speakers and fill every turn.');
    }
  }

  // In drafts the service uses fixed role labels. Translate them back to the
  // user's cast without sending custom character names or voice assignments.
  function parseDialogue(value,cast,kind,draft=false) {
    const story = kind === 'story', turns = [];
    const members = structuredClone(story && !draft ? cast.slice(0,1) : cast);
    let heading;
    for (const line of value.split(/\r?\n/)) {
      if (/^  /.test(line) && turns.length && heading === undefined) {
        turns.at(-1).text += '\n' + line.slice(2);
        continue;
      }
      if (!line.trim()) continue;
      if (story && /^#(?:\s|$)/.test(line)) {
        if (heading !== undefined) throw Error('Add text to each scene.');
        heading = line.slice(1).trim();
        if (heading.length > 80) throw Error('Use scene titles up to 80 characters.');
        continue;
      }
      const label = line.match(/^\s*([^:\n]{1,30}):\s*(.*)$/);
      const name = label?.[1].trim();
      let who = name ? members.findIndex(s => s.name.toLowerCase() === name.toLowerCase()) : -1;
      if (draft && name) {
        const slot = members.findIndex((_,i) => role(i,kind).toLowerCase() === name.toLowerCase());
        if (slot >= 0) who = slot;
      }
      const known = name && cast.find(s => s.name.toLowerCase() === name.toLowerCase());
      if (story && who < 0 && name && (known || /^[\p{L}][\p{L}\p{M} .'\u2019\d-]*$/u.test(name) && !label[2].startsWith('//'))) {
        if (members.length === 5) throw Error('Use a narrator and up to four characters.');
        who = members.length;
        members.push(known ? {...known} : {...speaker(who,kind),name});
      }
      if (story) {
        const t = {who:who < 0 ? 0 : who,text:who < 0 ? line.trim() : label[2]};
        if (!turns.length || heading !== undefined) t.scene = heading ?? '';
        turns.push(t);
        heading = undefined;
      } else if (!label) {
        if (!turns.length) throw Error('Start each turn with a speaker name, like “Host: Welcome.”');
        turns.at(-1).text += '\n' + line.trim();
      } else {
        if (who < 0) throw Error('Unknown speaker “'+name+'”. Check the speaker names.');
        turns.push({who,text:label[2]});
      }
    }
    if (heading !== undefined) throw Error('Add text to the last scene.');
    const data = {mode:kind,turns,cast:members};
    validScript(data);
    return data;
  }
  return {modes,starters,blank,speaker,plain,validScript,parseDialogue};
})();
