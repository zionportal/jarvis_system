// A Cabinet is a view over owner-authorized folders. Never cache its contents on disk.
window.studioCabinet = (() => {
  'use strict';
  const root = document.getElementById('cabinet-page');
  const session = window.studioSession;
  const rooms=window.studioRooms;
  const hasScout=f=>f.title==='Upwork'&&rooms.kind(f)==='income';
  const fetchLeads=signal=>session.request('opportunity-leads',{},
    {signal:AbortSignal.any([signal,AbortSignal.timeout(9000)])}).catch(()=>null);
  const active = () => window.workspacePage() === 'cabinet';
  let request, saving = false, view, detail, previousFocus;
  // A save can dismiss a dialog, redraw and restore another dialog in one
  // turn. Re-read only the settled board. Exits revoke the old scope now.
  let campaignChangeQueued=false;
  const notifyCampaign=()=>window.dispatchEvent(new Event('studio-campaign-change'));
  function campaignChanged(leaving=false){
    if(leaving)return notifyCampaign();
    if(campaignChangeQueued)return;
    campaignChangeQueued=true;
    queueMicrotask(()=>{campaignChangeQueued=false;notifyCampaign();});
  }
  const shapes = {
    growth:'M2 20h20M3 15l6-6 4 4 8-9m-7 0h7v7',
    location:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    cabinet:'M4 3h16v18H4zM4 12h16M10 7.5h4m-4 9h4',
    folder:'M2 7V4h7l3 3h10v13H2zM2 10h20',
    back:'M20 12H4m7-7-7 7 7 7', close:'M5 5l14 14M5 19 19 5',
    reload:'M20 6v5h-5M4 18v-5h5M5 8a8 8 0 0 1 15 3M4 13a8 8 0 0 0 15 3',
    sunrise:'M2 17h20M6 21h12M7 17a5 5 0 0 1 10 0M12 3v5m-3-3 3-3 3 3M3 10l2 2m16-2-2 2',
    explode:'M9 4H4v5m0-5 6 6m5-6h5v5m0-5-6 6m-5 10H4v-5m0 5 6-6m5 6h5v-5m0 5-6-6',
    screens:'M2 4h14v11H2zM9 15v4m-4 0h8M18 9h4v11h-4z',
    panels:'M3 4h18v16H3zM14 4v16M14 12h7',
    gather:'M4 4l5 5H4m5 0V4m11 0-5 5h5m-5 0V4M4 20l5-5H4m5 0v5m11 0-5-5h5m-5 0v5',
    link:'M14 4h6v6m0-6-9 9M9 5H4v15h15v-5', task:'M4 5h16v16H4zM8 12l3 3 6-6',
    note:'M5 3h10l4 4v14H5zM14 3v6h5M8 13h8M8 17h5', plus:'M12 5v14M5 12h14',
    arrow:'M4 12h16m-6-6 6 6-6 6', check:'M4 13l5 5L20 6', next:'M9 6l6 6-6 6',
    globe:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20',
    sheet:'M3 3h18v18H3zM3 9h18M3 15h18M10 9v12',
    clip:'M8 11v6a4 4 0 0 0 8 0V6a3 3 0 0 0-6 0v10a1 1 0 0 0 2 0V8',
    audio:'M2 10v4m5-8v12m5-16v20m5-16v12m5-8v4',
    paperclip:'M18 12V62a8 8 0 0 1-16 0V8a6.5 6.5 0 1 1 13 0v48a4.5 4.5 0 1 1-9 0V19',
    wire:'M49 2C37 3 27 10 15 9L9 8C0 7 0 25 9 24L15 23C27 22 37 29 49 30',
    prev:'M15 6l-6 6 6 6', photo:'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8h.1',
    pocket:'M3 5h6l2 2h10v13H3zM3 10l5 3h13',
    rim:'M0 0C54 8 54 49 132 59C205 84 278 82 350 83C407 83 461 87 500 88'
  };
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function glyph(key,box='0 0 24 24') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path = document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox',box);
    svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',shapes[key]);
    svg.append(path);
    return svg;
  }
  function button(label, icon, click, cls='cb-btn', compact=false) {
    const b = el('button',cls);
    b.type = 'button';
    if (icon) b.append(glyph(icon));
    if (compact) { b.title = label; b.setAttribute('aria-label',label); }
    else b.append(el('span','',label));
    b.addEventListener('click',click);
    return b;
  }
  function message(value) {
    const target = root.querySelector('.cb-status');
    if (target) target.textContent = value;
  }
  // This intentionally accepts only HTTPS sources supplied by the owner inventory.
  function source(item) {
    let url;
    try { url = new URL(item.url); } catch { return null; }
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const a = el('a','cb-source');
    a.href = url.href;
    a.rel = 'noopener noreferrer';
    a.referrerPolicy = 'no-referrer';
    a.target = '_blank';
    const label = el('span');
    label.append(el('strong','',item.title),el('small','',url.hostname.replace(/^www\./,'')));
    a.append(glyph('globe'),label,glyph('link'));
    if (item.body) a.title = item.body;
    return a;
  }
  // Classify only reviewed links to actual folders and sheets. The project
  // root is explicitly named, never inferred from sort order or the client.
  function sourceGroup(items) {
    const sources = el('div','cb-sources');
    const links = items.map(item=>({item,link:source(item)})).filter(r=>r.link);
    const folders = links.filter(({link})=>link.origin==='https://drive.google.com' &&
      /^\/drive\/folders\/[\w-]+\/?$/.test(link.pathname));
    const roots = folders.filter(({item})=>clean(item.title)==='project folder');
    if (roots.length!==1) {
      sources.append(block('Sources',links.length),...links.map(r=>r.link));
      if (!links.length) sources.append(el('p','cb-empty','No saved sources.'));
      return sources;
    }
    sources.classList.add('cb-drive');
    const heading = block('Google Drive');
    const main = roots[0].link;
    main.classList.add('cb-drive-open');
    main.replaceChildren(el('span','','Project folder'),glyph('link'));
    heading.append(main);
    sources.append(heading);
    const tray = el('div','cb-tray');
    for (const row of folders) {
      if (row===roots[0]) continue;
      const {item,link}=row;
      link.classList.add('cb-tab');
      link.replaceChildren(el('i','cb-mini-folder'),el('strong','',item.title));
      tray.append(link);
    }
    if (tray.childElementCount) sources.append(tray);
    const refs = el('div','cb-refs');
    for (const row of links) {
      if (folders.includes(row)) continue;
      const {item,link}=row;
      const sheet = link.origin==='https://docs.google.com' && link.pathname.startsWith('/spreadsheets/d/');
      if (sheet) link.classList.add('cb-sheet');
      link.replaceChildren(glyph(sheet?'sheet':'globe'),el('strong','',item.title),glyph('link'));
      link.title=(item.body ? item.body+' · ' : '')+link.hostname;
      refs.append(link);
    }
    if (refs.childElementCount) sources.append(refs);
    return sources;
  }
  function contactNote(item) {
    return item.kind==='note' && clean(item.title)===clean(view.folder.cabinet) &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.body.trim());
  }
  function driveCommand(words) {
    const show = /^(?:show(?: me)?|find) (?:the )?(?:project files|drive links|google drive folder)$/.test(words);
    const pick = /^open (?:the )?(.+) in (?:google )?drive$/.exec(words);
    const short = /^open (?:the )?(.+ folder|project sheet)$/.exec(words);
    if (!show && !pick && !short) return false;
    if (view.campaign?.active) view.campaign.showNotebook();
    if (view.files?.visible) view.files.close();
    if (show && !view.board) setPocket(true);
    const main = root.querySelector('.cb-drive-open');
    if (!main) {
      if (short) return false;
      message('No Drive folder is linked here.');
      return true;
    }
    // Only open a unique reviewed destination on an explicit "open".
    // Keep it in focus if the browser blocks the new tab after dictation.
    const target = (pick || short)?.[1];
    const matches = show || /^(?:project folder|project files)$/.test(target) || (pick && target==='this folder')
      ? [main] : [...root.querySelectorAll('.cb-tab,.cb-sheet')].filter(a=>
        clean(a.textContent)===target || (a.classList.contains('cb-tab') && clean(a.textContent)+' folder'===target));
    if (short && !matches.length) return false; // Could be a different Cabinet project.
    if (matches.length!==1) {
      message('Choose a Drive link in this folder.');
      return true;
    }
    const link = matches[0];
    link.focus();
    message(show?'Choose a link to open it in a new tab.':'If a new tab didn’t open, select the highlighted link.');
    if (!show) link.click();
    return true;
  }
  function cabinetCase() {
    const cabinet = el('span','cb-case');
    cabinet.setAttribute('aria-hidden','true');
    cabinet.append(el('i'),el('i'));
    return cabinet;
  }
  function shell(title) {
    window.desktopVoice?.refreshHints?.();
    const study=view?.folder?.title==='Bible Study'&&rooms.kind(view.folder)==='study';
    for(const nav of document.querySelectorAll('.nav[data-study],.nav[data-radar],.nav[data-page="cabinet"]')){
      const current=!nav.hasAttribute('data-radar')&&nav.hasAttribute('data-study')===study;
      nav.classList.toggle('active',current);
      nav.setAttribute('aria-current',current?'page':'false');
    }
    const bar = el('div','cb-bar'), path = el('div','cb-path'), ops = el('div','cb-actions');
    if (view?.day) {
      ops.append(button('Read that back','audio',()=>dayAction({action:'read'}),'cb-plain',true));
    } else if (view?.folder) {
      const desk = button('Desk','back',backToDesk,'cb-crumb');
      desk.setAttribute('aria-label','Back to desk');
      path.append(desk,glyph('next'),
        el('span','cb-cabinet-name',view.folder.cabinet),glyph('next'));
      const campaigns=view.campaign;
      if(view.surface){
        if(view.fromRadar)ops.append(button('Back to Market Radar','back',()=>window.workspaceNavigate('cabinet',{radar:view.fromRadar}),'cb-btn'));
        if(view.fromDay)ops.append(button('Back to day overview','sunrise',()=>campaignCommand('Show me my day'),'cb-plain',true));
        ops.append(button(campaigns?.active?'Back to campaign':'Notebook','folder',()=>surface(''),'cb-btn cp-bookmark'));
        if(view.surface==='income')ops.append(button('Research board','book',()=>surface('study'),'cb-plain',true));
        if(view.surface==='study'&&rooms.kind(view.folder)==='income')
          ops.append(button('Income ideas','growth',()=>surface('income'),'cb-plain',true));
      }else if (campaigns) {
        ops.append(button('Research board','book',()=>surface('study'),'cb-plain',true));
        if(rooms.kind(view.folder)==='income')ops.append(button('Income ideas','growth',()=>surface('income'),'cb-plain',true));
        if (view.fromDay && campaigns.briefing)
          ops.append(button('Back to day overview','sunrise',()=>campaignCommand('Show me my day'),'cb-plain',true));
        if (!campaigns.briefing) ops.append(button('Morning briefing','sunrise',()=>campaigns.run('briefOpen'),'cb-plain',true));
        if (campaigns.active) {
          ops.append(button('Notebook','folder',()=>campaigns.showNotebook(),'cb-btn cp-bookmark'));
          const selector=button(campaigns.title,'next',()=>campaigns.run('showCampaigns'),'cb-btn cp-choose');
          selector.setAttribute('aria-label','Choose campaign · '+campaigns.title);
          ops.append(selector);
        } else ops.append(button('Campaigns','folder',()=>campaigns.run('openTracker'),'cb-btn cp-bookmark'));
      }
      if(!view.surface && view.board && campaigns?.active && !campaigns.briefing && !campaigns.discovery &&
          !campaigns.movement && window.StudioScreenLinks?.desktop) {
        const expand=button('All screens','screens',()=>window.studioScreens.run({action:'spread',name:''}),'cb-btn cb-screens');
        expand.title=expand.ariaLabel='All screens';
        const focus=button('Full board','panels',()=>window.studioScreens.run({action:'layout',
          focus:!document.body.classList.contains('sc-production')}),'cb-btn cb-focus');
        focus.hidden=true;
        ops.append(focus,expand);
      }
      if(!view.surface)ops.append(button(view.board?'Gather':'Explode',view.board?'gather':'explode',()=>toggleBoard(!view.board),'cb-btn cb-switch'));
    } else if (view?.drawers) {
      ops.append(button('Back to desk','back',backToDesk,'cb-btn cb-to-desk'));
    }
    const h = el('h1','',title);
    h.tabIndex = -1;
    path.append(h);
    if (view?.desk || view?.drawers)
      ops.append(button('Day overview','sunrise',()=>campaignCommand('Show me my day'),'cb-plain',true));
    ops.append(button(view?.day?'Refresh day overview':'Refresh Cabinet','reload',reload,'cb-plain',true),
      button(view?.day?'Close day overview':'Close Cabinet','close',()=>window.workspaceNavigate('overview'),'cb-plain',true));
    bar.append(path,ops);
    const content = el('div','cb-content');
    const status = el('div','cb-status');
    status.setAttribute('role','status');
    root.replaceChildren(bar,content,status);
    window.studioScreens?.syncBoard?.();
    if (view?.desk || view?.folder) {
      const mini = button('Restore Cabinet',null,restoreCabinet,'cb-mini-cabinet',true);
      mini.append(cabinetCase(),el('small','','Cabinet'));
      root.append(mini);
    }
    return content;
  }
  function blank(title, action, label) {
    const block = el('div','cb-blank');
    block.append(glyph('cabinet'),el('p','',title));
    if (action) block.append(button(label,'arrow',action));
    shell('Cabinet').append(block);
  }
  function closedFolder(folder, index) {
    const b = button('Open '+folder.title+' — '+folder.cabinet,null,()=>openCover(folder),'cb-file',true);
    const folio = el('span','cb-folio'), cover = el('span','cb-cover'), info = el('span','cb-cover-info');
    info.append(el('span','cb-index','File '+String(index+1).padStart(2,'0')),
      el('strong','cb-filetab',folder.title),el('small','cb-owner',folder.cabinet));
    cover.append(info);
    const clip = el('i','cb-paperclip'), binder = el('i','cb-binder');
    clip.append(glyph('paperclip','0 0 20 72'));
    binder.append(glyph('wire','0 0 51 32'));
    folio.append(el('i','cb-sheet-back'),el('i','cb-sheet-front'),cover,clip,binder);
    b.append(folio,el('span','cb-open-cue','Open folder'));
    return b;
  }
  function dealFolders(desk) {
    if (!desk.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cabinet = root.querySelector('.cb-case');
    const space = desk.getBoundingClientRect(), corner = cabinet.getBoundingClientRect();
    // Move from one shared origin even when the phone dock changes the available space.
    const fromCenter = (rect,scale) => {
      const x = space.left+space.width/2-rect.left-rect.width/2;
      const y = space.top+space.height/2-rect.top-rect.height/2;
      return 'translate('+x+'px,'+y+'px) scale('+scale+')';
    };
    if (!corner.width) return;
    const start = fromCenter(corner,Math.min(265,space.width*.52,space.height*.56)/corner.width);
    const easing = 'cubic-bezier(.2,.72,.22,1)';
    cabinet.animate([{transform:start},{transform:start,offset:.14,easing},{transform:'none'}],660);
    cabinet.nextElementSibling.animate([{opacity:0},{opacity:1}],{duration:170,delay:465,fill:'backwards'});
    [...desk.children].slice(0,8).forEach((file,i)=>{
      file.animate([
        {transform:fromCenter(file.getBoundingClientRect(),.28)+' rotate(-9deg)',opacity:0},
        {opacity:1,offset:.42},
        {transform:'none',opacity:1}
      ],{duration:570,delay:115+i*50,fill:'backwards',easing});
    });
  }
  function showDesk(folders,notice='',animate=true,drawer='') {
    view?.campaign?.dispose();
    view?.files?.dispose();
    if (!folders.length) { blank('No project folders yet.'); return; }
    const drawers=[...new Set(folders.map(f=>f.cabinet))];
    if(!notice&&!drawer&&drawers.length>1&&folders.length>4)drawer=drawers[0];
    const covers=drawer?folders.filter(f=>f.cabinet===drawer):folders;
    view = {folders,desk:true,drawer,covers};
    const content = shell('Desk'), desk = el('div','cb-desk');
    if(drawers.length>1&&folders.length>4){
      const tabs=el('div','cb-drawer-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Choose a drawer');
      for(const name of drawers){
        const tab=button(name,null,()=>showDesk(folders,'',false,name),'cb-drawer-tab');
        tab.append(el('small','',folders.filter(f=>f.cabinet===name).length));
        tab.setAttribute('aria-pressed',String(name===drawer));tabs.append(tab);
      }
      content.append(tabs);
    }
    desk.append(...covers.map((folder,i)=>closedFolder(folder,notice?folders.indexOf(folder):i)));
    content.append(desk);
    message(notice);
    if (document.activeElement !== document.getElementById('direction')) {
      root.querySelector('h1').focus({preventScroll:true});
    }
    if (animate) dealFolders(desk);
  }
  function backToDesk() {
    if (view?.campaign?.locked||preventLeave()) return;
    if (!view?.folders || view.desk || saving || detail) return;
    if (view.opening || view.day) {request?.abort();window.studioInquiry.quiet();}
    showDesk(view.folders,'',!!view.drawers,view.folder?.cabinet);
  }
  function restoreCabinet() {
    if (view?.campaign?.locked||preventLeave()) return;
    if (!view?.folders || view.drawers || saving || detail) return;
    if (view.opening || view.day) {request?.abort();window.studioInquiry.quiet();}
    showDrawers(view.folders);
  }
  function showDrawers(folders) {
    view?.campaign?.dispose();
    view?.files?.dispose();
    view = {folders,drawers:true};
    const content = shell('Cabinet'), cabinets = new Map();
    for (const f of folders) {
      if (!cabinets.has(f.cabinet)) cabinets.set(f.cabinet,[]);
      cabinets.get(f.cabinet).push(f);
    }
    const drawers = el('div','cb-drawers');
    for (const [name,entries] of cabinets) {
      const drawer = el('section','cb-drawer');
      const tray = el('div','cb-files');
      for (const f of entries) {
        const b = el('button','cb-file');
        b.type = 'button';
        b.append(el('span','cb-filetab',f.title),el('span','cb-filedesc',f.summary));
        const jump = el('span','cb-pull','Open folder');
        jump.append(glyph('arrow'));
        b.append(jump);
        b.onclick = () => loadFolder(f);
        tray.append(b);
      }
      const front = el('div','cb-front');
      front.append(el('h2','',name),el('i','cb-handle'));
      const pull=button('Open '+name+' drawer','arrow',()=>showDesk(folders,'',true,name),'cb-plain',true);
      front.append(pull);
      drawer.append(tray,front);
      drawers.append(drawer);
    }
    content.append(drawers);
    if (document.activeElement !== document.getElementById('direction')) {
      root.querySelector('.cb-to-desk').focus({preventScroll:true});
    }
  }
  const clean = text => text.toLowerCase().normalize('NFKC')
    .replace(/['’]s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  // A shortened project name must still select exactly one authorized folder.
  function match(folders, query) {
    const key = clean(query);
    const exact = folders.filter(f => clean(f.title) === key);
    if (exact.length) return exact;
    if(key.length>=3&&!key.includes(' '))return window.studioBriefingIntent.resolve(folders,key);
    const contains = (str, word) => (' '+str+' ').includes(' '+word+' ');
    return folders.filter(f => {
      const title = clean(f.title), cabinet = clean(f.cabinet), first = cabinet.split(' ')[0];
      const tokens = key.split(' ');
      if (tokens.length > 1 && contains(title,key)) return true;
      for (const owner of [cabinet,first]) {
        const sub = key.startsWith(owner+' ') ? key.slice(owner.length+1) :
          key.endsWith(' for '+owner) ? key.slice(0,-5-owner.length) : '';
        if (sub && (title === sub || (sub.includes(' ') && contains(title,sub)))) return true;
      }
      return false;
    });
  }
  function beginRequest() {
    request?.abort();
    request = new AbortController();
    return request.signal;
  }
  function openCover(folder,spoken=false) {
    if (view?.opening) return;
    if (view?.briefChoices?.includes(folder))
      return loadFolder(folder,false,view.folders,false,{spoken});
    return loadFolder(folder);
  }
  function chooseBriefing(folders,brief,id) {
    const matches=id?folders.filter(f=>f.id===id):
      brief.query?window.studioBriefingIntent.resolve(folders,brief.query):folders;
    if (matches.length===1) return loadFolder(matches[0],false,folders,false,brief);
    const notice=!folders.length?'No project folders yet.':matches.length?
      'Choose a folder for your briefing. Say its name or folder number.':'No matching folder. Try the full project name.';
    showDesk(folders,notice,false);
    if (view?.desk) view.briefChoices=matches.length?matches:folders;
    if (brief.spoken) {
      const examples=matches.slice(0,3).map(f=>(folders.indexOf(f)+1)+', '+f.title).join('. ');
      window.studioInquiry.speak([notice,examples].filter(Boolean).join(' '),message);
    }
  }
  const escapeDay=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'","&#39;");
  function drawDay(focus=false) {
    const {state}=view.day;
    const content=shell('Today');
    content.innerHTML=window.studioDayView(state,{esc:escapeDay,icon:glyph});
    content.onclick=event=>{
      const button=event.target.closest('[data-day-action]');
      if(!button || !view?.day)return;
      const {dayAction:action,index,entry}=button.dataset;
      dayAction({action,index:Number(index),entry:Number(entry)});
    };
    if (focus) content.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    else if (document.activeElement!==document.getElementById('direction')) root.querySelector('h1').focus({preventScroll:true});
  }
  function dayAction({action,index,entry,queue},spoken=false) {
    const day=view?.day;
    if (!day)return;
    window.studioInquiry.quiet();
    if (action==='close')return window.workspaceNavigate('overview');
    if (action==='stop') {day.spoken=false;return;}
    if (action==='refresh')return open({day:{spoken}});
    if (action==='read')spoken=true;
    day.spoken=spoken;
    if (['all','changes','next','income','outlook','play','match','roam'].includes(action)) day.mode=action;
    if (!day.state) {
      day.spoken=spoken;
      return message('Checking saved project work…');
    }
    if(action==='research-local'||action==='research-world'){
      const feed=action==='research-local'?'local':'world',story=day.outlook?.[feed]?.[index-1];
      if(!story)return message('Choose an available headline number.');
      const desks=view.folders.filter(f=>f.cabinet==='Research'&&f.title==='Research Desk');
      if(desks.length!==1)return message('A single Research Desk is required.');
      return loadFolder(desks[0],false,view.folders,false,{fromDay:true,clip:{
        title:story.title,url:story.url,at:story.at,source:feed==='local'?'Google News':'BBC News'
      }});
    }
    if (action==='entry') {
      const row=(queue?day.state.upNext:day.state.changes)[index-1];
      if (!row) {
        const note=queue?'Choose an item in Up next.':'Choose a recorded overnight update.';
        message(note);
        if(spoken)window.studioInquiry.speak(note,message);
        return;
      }
      action='select';entry=index-1;index=row.index;
    }
    if (action==='select') {
      const next=queue??(day.mode==='next');
      const project=day.state.projects[index-1],event=next?null:day.state.changes[entry];
      const pick=event || (next&&day.state.upNext[entry]) || project;
      if (!project || pick.index!==index) {
        const note='Choose a project number from today’s list.';
        message(note);
        if(spoken)window.studioInquiry.speak(note,message);
        return;
      }
      const selection=pick.id?{id:pick.id,keyword:pick.keyword,format:pick.format}:false;
      const focus=!event&&!pick.search&&pick.level<10?pick:null;
      return loadFolder(project.folder,false,view.folders,selection,{spoken,fromDay:true,focus,ideaId:pick.ideaId});
    }
    if (day.state.mode!==day.mode) {
      day.state.mode=day.mode;
      drawDay(true);
    }
    if (spoken)window.studioInquiry.speak(window.studioDay.spoken(day.state),message);
  }
  async function showDay(folders,signal,portfolio) {
    const day=view.day;
    view.folders=folders;
    if (!folders.length) {
      const note='No project folders yet.';
      blank(note);
      if (day.spoken)window.studioInquiry.speak(note,message);
      return;
    }
    if(portfolio){
      const update=(key,value,mode)=>{
        if(signal.aborted||!session.signedIn||!active()||view?.day!==day)return;
        day[key]=value;
        if(!day.state)return;
        day.state[key]=value;
        if(day.mode===mode){
          drawDay();
          if(day.spoken)dayAction({action:'read'});
        }else{
          const host=el('div'),strip=root.querySelector('.day-strip');
          if(!strip)return;
          host.innerHTML=window.studioDayView(day.state,{esc:escapeDay,icon:glyph});
          strip.replaceWith(host.querySelector('.day-strip'));
        }
      };
      if(folders.some(hasScout))fetchLeads(signal).then(leads=>update('leads',leads,'income'));
      session.request('day-context',{},{signal}).catch(()=>({weather:null,local:[],world:[]}))
        .then(info=>{
          if(!signal.aborted && session.signedIn)window.studioResting?.outlook(info);
          update('outlook',info,'outlook');
        });
    }
    const state=await window.studioDay.load(folders,session,signal,portfolio);
    if (signal.aborted||!session.signedIn||!active()||day!==view?.day)return;
    state.portfolio=portfolio;
    state.outlook=day.outlook;
    state.leads=day.leads;
    day.state=state;
    state.mode=day.mode;
    drawDay();
    if(day.spoken)dayAction({action:'read'});
  }
  function reset() {
    if (view?.day) window.studioInquiry.quiet();
    view?.radar?.destroy();
    view?.campaign?.dispose();
    view?.files?.dispose();
    request?.abort();
    request = view = detail = previousFocus = null;
    saving = false;
    root.replaceChildren();
    window.desktopVoice?.refreshHints?.();
  }
  // The spread route verifies all records before switching workspaces.
  const spreadEntry={};
  async function open(target={}) {
    if (!active()) return;
    if (target?.resume && view && root.childNodes.length && session.signedIn) {
      view.radar?.resume();
      return;
    }
    reset();
    if(target?.day)view={day:{mode:target.day.mode||'all',spoken:target.day.spoken}};
    const signal = beginRequest();
    const loading = el('div','cb-loading');
    loading.append(cabinetCase());
    const label=target?.day?'Checking saved project work…':target?.radar?'Opening Market Radar…':'Opening Cabinet…';
    shell(label).append(loading);
    message(label);
    if(target===spreadEntry)return;
    try {
      const authorized = await session.ready();
      if (signal.aborted) return;
      if (!authorized) {
        blank(target?.radar?'Sign in to open Market Radar.':'Sign in to open your Cabinet.',()=>window.dotShowConversation(),'Sign in');
        return;
      }
      if(target?.radar){
        view={radar:window.studioRadarDesk({root,session,signal,el,button,message,initial:target.radar,
          investigate:(clip,fromRadar)=>open({clip,fromRadar})})};
        return;
      }
      const {folders,portfolio} = await session.request('cabinet-list',target?.day?{portfolio:true}:{}, {signal});
      if (signal.aborted) return;
      if(target?.clip){
        const desks=folders.filter(f=>f.cabinet==='Research'&&f.title==='Research Desk');
        if(desks.length!==1)return blank('A single Research Desk is required.',()=>open({radar:target.fromRadar}),'Back to Market Radar');
        return loadFolder(desks[0],false,folders,false,target);
      }
      if (target?.day) return await showDay(folders,signal,portfolio);
      if(target?.drawer){
        const names=[...new Set(folders.map(f=>f.cabinet))].filter(n=>[clean(n),clean(n).split(' ')[0]].includes(clean(target.drawer)));
        if(names.length===1)return showDesk(folders,'',true,names[0]);
        return showDrawers(folders);
      }
      if (target?.brief) return chooseBriefing(folders,target.brief,target.id);
      if (target?.drawers && folders.length) return showDrawers(folders);
      if (target?.campaign===true && !target.id && !target.name && folders.length===1)
        return loadFolder(folders[0],false,folders,true);
      if (target?.name || target?.id) {
        const choices = target.id ? folders.filter(f=>f.id === target.id) : match(folders,target.name);
        if (choices.length === 1) return loadFolder(choices[0],target.board,folders,target.campaign);
        showDesk(folders,choices.length?'Choose which folder to open.':'No matching folder. Choose a folder.',false);
      } else showDesk(folders,'',!target?.refresh);
    } catch {
      if (!signal.aborted) blank(target?.day?'Could not load the day overview.':'Cabinet could not load your folders.',()=>open(target),'Try again');
    }
  }
  function readProject(folder,signal) {
    const args={folderId:folder.id};
    return Promise.all([
      session.request('cabinet-open',args,{signal}),
      session.request('campaign-list',args,{signal}).catch(()=>null)
    ]);
  }
  async function loadFolder(folder, board=false, folders=view.folders, campaign, brief, prepared) {
    const covers=view?.covers||folders;
    const leads=view?.day?.leads;
    if(view?.day)window.studioInquiry.quiet();
    view?.campaign?.dispose();
    view?.files?.dispose();
    const signal = beginRequest();
    // Leave the chosen cover on the desk while the private contents arrive.
    // Going back or restoring the drawers cancels this read.
    view = {folders,opening:true};
    const content = root.querySelector('.cb-content');
    content.inert = true;
    content.setAttribute('aria-busy','true');
    message('Opening folder…');
    try {
      const [{items}, records] = prepared || await readProject(folder,signal);
      if (signal.aborted) return;
      const cover = root.querySelectorAll('.cb-desk .cb-folio')[covers.indexOf(folder)];
      const origin = cover?.getBoundingClientRect();
      if (brief?.fromDay && campaign?.id && !records?.campaigns.some(c=>c.id===campaign.id)) {
        view=null;
        blank('That campaign is no longer available.',()=>open({day:{}}),'Refresh day overview');
        return;
      }
      view = {folder,items,board,folders,fromDay:brief?.fromDay,fromRadar:brief?.fromRadar,dayFocus:brief?.focus,
        dayNotebook:brief?.fromDay&&!campaign?.id};
      const project=view;
      if(prepared)project.savedBoardOnly=project.deferFiles=true;
      if(!prepared&&hasScout(folder))project.leads=leads&&Date.now()/1000-leads.checked<86400?
        Promise.resolve(leads):fetchLeads(signal);
      view.files = window.studioProjectFiles({folderId:folder.id,items,session,el,glyph,button,
        clean,message,redraw:()=>project.campaign?.active?project.campaign.showNotebook():renderPocket(),
        indexChanged:()=>{if(!project.surface)project.campaign?.filesChanged();}});
      view.campaign = window.studioCampaign({root,session,project,records:records?.campaigns,
        render,message,board:toggleBoard,preferred:campaign,changed:campaignChanged,
        reload:target=>open(target||{id:folder.id,campaign:true}),isCurrent:()=>view===project&&session.signedIn});
      if(rooms.kind(folder)&&!view.campaign.active&&campaign!==true){
        view.surface=rooms.kind(folder);view.surfaceId=brief?.ideaId;render();
        if(brief?.clip)view.room.investigate(brief.clip);
        return;
      }
      // Enter a selected campaign in saved-only mode before its first mount.
      if (!brief||!view.campaign.active)render();
      if (brief) {
        // The briefing needs only the saved campaign and notebook. Load
        // the Drive index when the user actually returns to project work.
        project.deferFiles=true;
        return view.campaign.run('briefOpen',null,brief.spoken);
      }
      if (!records) message('Campaigns unavailable. Your notebook is still available.');
      else if (campaign===true && !view.campaign.active) view.campaign.run('openTracker');
      if (!board && origin?.width) unfold(cover,origin);
      if(!prepared)view.files?.load();
    } catch {
      if (!signal.aborted) {
        view = null;
        blank('This folder is unavailable.',()=>open(),'Back to Cabinet');
      }
    }
  }
  const spreadFailures={
    'report-pending':'The saved rankings are still loading.',
    'board-hidden':'Bring the campaign board to the front.',
    'board-unsaved':'Finish any edits and open a saved campaign.',
    'board-panels':'Show both the keyword tracker and campaign plan.',
    'board-label':'Check the visible project and campaign names.',
    'board-market':'Check the market shown in the keyword tracker.',
    'board-tracker':'The keyword list doesn’t match the saved tracker.',
    'board-keyword':'The selected keyword or rank doesn’t match the saved tracker.',
    'board-plan':'The visible plan doesn’t match the saved plan.',
    'board-frame':'The campaign summary couldn’t be shared safely.'
  };
  async function openSpread(name='',signal,{planOnly=false}={}) {
    const fail=message=>({ok:false,message});
    const changed=()=>fail('The project changed. Ask again.');
    const page=window.workspacePage(), start=view, content=root.querySelector('.cb-content');
    // Leaving Overview clears local email drafts, including minimized mail.
    const blocked=()=>detail || saving || view?.opening || view?.campaign?.locked || view?.campaign?.hasDrafts ||
      view?.radar?.dirty || view?.room?.dirty ||
      document.querySelector('dialog[open],#mail-center:not([hidden]),#mail-restore:not([hidden])');
    const canceled=()=>signal?.aborted || document.hidden || !session.signedIn;
    const moved=()=>canceled() || blocked() || start!==view || window.workspacePage()!==page ||
      root.querySelector('.cb-content')!==content;
    if(canceled())return fail('Sign in on the laptop and keep Ava visible.');
    if(!['overview','cabinet'].includes(page) || blocked())return fail('Finish the open work before spreading a project.');
    if(typeof name!=='string'||name.length>160||name&&!clean(name))return fail('Use the full project name.');
    if(!name&&!view?.folder)return fail('Open a project or include its name.');
    try {
      const folders=view?.folders || (await session.request('cabinet-list',{},{signal})).folders;
      if(moved())return changed();
      // Named expansion can immediately share a saved campaign. Unlike
      // local Cabinet search, a partial title or cabinet alias cannot pick it.
      const canonical=s=>s.normalize('NFKC').toLowerCase().replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim();
      const title=canonical(name);
      const choices=name?folders.filter(f=>canonical(f.title)===title):[view.folder];
      if(choices.length!==1)return fail(choices.length?'Choose a single project in Cabinet first.':'No matching project. Try the full folder name.');
      const folder=choices[0];
      let selection=view?.folder?.id===folder.id && view.campaign?.selection;
      if(selection && !view.surface && !view.campaign.briefing && !view.campaign.discovery && !view.campaign.movement){
        if(!view.board)toggleBoard(true);
      } else {
        const records=await readProject(folder,signal);
        if(moved())return changed();
        const campaigns=records[1]?.campaigns;
        if(!campaigns?.length)return fail('No saved campaign is available for this project.');
        if(!selection && campaigns.length!==1)return fail('Choose a campaign in this project first.');
        // A fresh expansion starts at the writing desk. Preserve an existing
        // format, angle and keyword whenever a project is already open.
        selection=selection||{id:campaigns[0].id,format:'article'};
        if(!selection.id||campaigns.filter(c=>c.id===selection.id).length!==1)return changed();
        window.desktopVoice.switchPage(()=>window.workspaceNavigate('cabinet',spreadEntry));
        if(!active() || view || canceled())return changed();
        await loadFolder(folder,true,folders,selection,null,records);
      }
      // The tablet shows the saved plan and selected term. Only the ranking
      // display depends on the briefing, which can take a full relay cycle.
      const project=view, deadline=performance.now()+32000;
      let reason;
      const blockedBy=value=>{reason=value;};
      // Opening a board may still be drawing the saved report or unfolding
      // the panels. Never resolve to a previous board during navigation.
      while(performance.now()<deadline){
        if(canceled() || blocked() || !active() || project!==view || !view?.board ||
           view.folder.id!==folder.id || view.campaign?.selection?.id!==selection.id)return changed();
        const waiting=!planOnly&&view.campaign.reportPending;
        reason=waiting?'report-pending':'board-timeout';
        if(!waiting && window.StudioScreenContent?.campaignSpread?.(undefined,blockedBy))return {ok:true};
        await new Promise(resolve=>setTimeout(resolve,waiting?200:80));
      }
      return {...fail(spreadFailures[reason]||'The project board is still loading. Try again when it is ready.'),timedOut:true,reason};
    } catch {return fail('Could not verify the project. Open it in Cabinet and try again.');}
  }
  // The physical cover stays on the desk until the open project is ready.
  // Turn it around the new spine once, without replaying it on page changes.
  function unfold(cover,origin) {
    const book = root.querySelector('.cb-book');
    if (!book?.animate || matchMedia('(max-width:760px), (max-height:600px), (prefers-reduced-motion: reduce)').matches) return;
    const rect = book.getBoundingClientRect();
    if (!rect.width) return;
    const flap = el('div','cb-turn');
    book.classList.add('cb-from-cover');
    flap.setAttribute('aria-hidden','true');
    flap.append(cover);
    book.append(flap);
    const x = origin.left - rect.left - rect.width/2;
    const y = origin.top - rect.top;
    const start = 'translate('+x+'px,'+y+'px) scale('+(2*origin.width/rect.width)+','+(origin.height/rect.height)+')';
    const duration = 580;
    book.animate([{transform:start},{transform:'none'}],{duration:duration*.55,easing:'ease-out'});
    const turn = {duration,easing:'cubic-bezier(.43,.14,.3,1)'};
    // Exchange the two faces edge-on. Never mirror text through a frosted cover.
    book.querySelector('.cb-left').animate([
      {transform:'rotateY(90deg)',opacity:0},{transform:'rotateY(90deg)',opacity:1,offset:.5},
      {transform:'rotateY(0)',opacity:1}
    ],turn);
    const animation = flap.animate([
      {transform:'rotateY(0)',opacity:1},{transform:'rotateY(-90deg)',opacity:1,offset:.5},
      {transform:'rotateY(-90deg)',opacity:0}
    ],turn);
    animation.onfinish = animation.oncancel = ()=>flap.remove();
  }
  function reload() {
    if(preventLeave())return;
    if (view?.campaign?.locked) return;
    if (saving || detail) return message('Finish or cancel the open item before refreshing.');
    if (view?.day) return dayAction({action:'refresh'});
    if (view?.campaign?.briefing) return view.campaign.run('briefRefresh');
    return open(view?.folder ? {id:view.folder.id,board:view.board,campaign:view.campaign?.selection} : {drawers:view?.drawers,refresh:true});
  }
  function block(label,count) {
    const h = el('div','cb-section-title',label);
    if (typeof count === 'number') h.append(el('span','',String(count).padStart(2,'0')));
    return h;
  }
  function itemButton(item) {
    const note = item.kind === 'note';
    const b = el('button', note ? 'cb-note' : 'cb-task'+(item.done?' cb-done':''));
    b.type = 'button';
    if (contactNote(item)) {
      b.classList.add('cb-contact');
      b.append(glyph('clip'));
    } else if (note) b.append(glyph('note'));
    else {
      const check = el('span','cb-box');
      if (item.done) check.append(glyph('check'));
      b.append(check);
      b.setAttribute('aria-label',(item.done?'Completed task, ':'Task, ')+item.title);
    }
    const label = el('span','cb-item-label');
    label.append(el('strong','',item.title));
    if (item.body && (note || view.board)) label.append(el('small','',rooms.description(item)));
    b.append(label,glyph('next'));
    b.onclick = () => edit(item);
    return b;
  }
  // Reuse the same reviewed links in the compact sleeve and the full index.
  // The decorative photo is a shortcut cover. Never fetch a Drive thumbnail.
  function packSources(sources) {
    if (!sources.classList.contains('cb-drive')) return;
    const tray = sources.querySelector('.cb-tray');
    const slip = el('div','cb-slip');
    slip.append(sources.querySelector('.cb-section-title'));
    if (!tray) { sources.prepend(slip); return; }
    const tabs = [...tray.querySelectorAll('.cb-tab')];
    const photos = tabs.filter(a=>/^(?:photos|images|photographs)$/.test(clean(a.textContent)));
    for (const link of tabs) {
      if (photos.length===1 && photos[0]===link) {
        link.classList.add('cb-photo');
        link.querySelector('i').replaceWith(glyph('photo'));
      } else slip.append(link);
    }
    tray.append(slip);
  }
  function sleeveEdge() {
    const lip = el('span','cb-lip');
    lip.setAttribute('aria-hidden','true');
    const rim = glyph('rim','0 0 500 200');
    rim.setAttribute('preserveAspectRatio','none');
    lip.append(rim);
    return lip;
  }
  function setPocket(expanded) {
    if (view.files?.visible) view.files.close();
    if (view.board || expanded===!!view.pocket) return;
    view.pocket = expanded;
    renderPocket();
    const control = root.querySelector('.cb-open-pocket');
    if (document.activeElement !== document.getElementById('direction')) control.focus({preventScroll:true});
    root.querySelector('.cb-left').scrollIntoView({block:'nearest'});
  }
  function renderPocket() {
    if (view?.campaign?.active) return;
    const {items,board,pocket:expanded} = view;
    const compact = !board && !expanded && !view.files?.visible;
    const left = root.querySelector('.cb-left');
    left.classList.toggle('cb-show-files',!!view.files?.visible);
    left.classList.toggle('cb-packed',compact);
    const links = items.filter(i=>i.kind==='link'), notes = items.filter(i=>i.kind==='note');
    const sources = sourceGroup(links), pocket = el('div','cb-pocket');
    if (compact) {
      packSources(sources);
      notes.sort((a,b)=>Number(contactNote(b))-Number(contactNote(a)));
    } else {
      const heading = block('Project notes',notes.length);
      heading.append(button('Note','plus',()=>edit({kind:'note'}),'cb-add'));
      pocket.append(heading);
    }
    pocket.append(...notes.map(itemButton));
    if (!notes.length) pocket.append(el('p','cb-empty','No notes yet.'));
    if (view.files?.visible) {
      left.replaceChildren(view.files.panel());
      if (board) left.append(pocket);
      left.scrollTop = 0;
      return;
    }
    left.replaceChildren(sources,pocket);
    if (!board) {
      const control = button(expanded?'Close pocket':'Open pocket',expanded?'back':'pocket',
        ()=>setPocket(!expanded),'cb-open-pocket');
      control.setAttribute('aria-expanded',String(!!expanded));
      if (compact) left.append(sleeveEdge(),control);
      else left.prepend(control);
    }
    view.files?.mount(left,sources,compact);
    left.scrollTop = 0;
  }
  function pages() {
    return view.items.filter(item=>item.kind==='note' && !contactNote(item));
  }
  function currentPage(notes) {
    return notes.find(n=>n.id===view.pageId) || notes[0];
  }
  function turnPage(step) {
    const notes = pages();
    if (!notes.length) return message('Add a note to this folder first.');
    const index = notes.indexOf(currentPage(notes));
    view.pageId = notes[(index+step+notes.length)%notes.length].id;
    if (view.board) toggleBoard(false);
    else renderPage();
    const pad = root.querySelector('.cb-pad');
    pad.querySelector('.cb-pad-scroll').scrollTop = 0;
    pad.scrollIntoView({block:'nearest'});
  }
  function renderPage() {
    const notes = pages(), current = currentPage(notes);
    const holder = root.querySelector('.cb-journal');
    const toolbar = el('div','cb-page-tools');
    const add = button('Note','plus',()=>edit({kind:'note'}),'cb-new-note');
    const activeControl = document.activeElement;
    const refocus = holder.contains(activeControl) && activeControl.className;
    toolbar.append(add);
    if (notes.length>1) {
      const counter = el('span','cb-counter',(notes.indexOf(current)+1)+' / '+notes.length);
      counter.setAttribute('role','status');
      toolbar.append(button('Previous note','prev',()=>turnPage(-1),'cb-note-prev',true),
        counter,button('Next note','next',()=>turnPage(1),'cb-note-next',true));
    }
    holder.replaceChildren(toolbar);
    if (current) {
      const jot = button('Edit note '+current.title,null,()=>edit(current),'cb-jot',true);
      jot.append(el('strong','',current.title));
      if (current.body) {
        const body = el('span','',rooms.description(current));
        body.id = 'cb-page-text';
        jot.setAttribute('aria-describedby',body.id);
        jot.append(body);
      }
      holder.append(jot);
    } else {
      holder.append(button('Jot something down…',null,()=>edit({kind:'note'}),'cb-start-note'));
    }
    if (refocus) holder.querySelector('.'+refocus)?.focus({preventScroll:true});
  }
  function preventLeave(next){
    if(next?.radar&&(detail||view?.campaign?.locked||view?.campaign?.hasDrafts||saving)){
      message('Finish the open edit before switching to Market Radar.');
      return true;
    }
    if(view?.radar?.dirty||view?.room?.dirty||saving&&view?.surface){
      message('Save or cancel the open edit first.');
      return true;
    }
    return false;
  }
  function surface(mode,id){
    if(!view?.folder||detail||saving||preventLeave())return;
    if(view.campaign?.locked||view.campaign?.hasDrafts)return message('Finish the open campaign edit first.');
    if(view.room?.mode==='income')view.ideaId=view.room.selectedId;
    view.room=null;view.surface=mode;view.surfaceId=id||(mode==='income'?view.ideaId:undefined);
    render();
  }
  async function saveCard({id,title,body,revision}){
    if(!active()||saving||!view?.surface||!session.signedIn)throw Error('Editor unavailable');
    const project=view,index=project.items.findIndex(item=>item.id===id);
    if(revision&&(index<0||project.items[index].revision!==revision))throw Error('Entry changed');
    const signal=beginRequest();
    saving=true;
    try{
      const {item}=await session.request(revision?'cabinet-update':'cabinet-add',
        {folderId:project.folder.id,id,title,body,...(revision?{revision}:{kind:'note'})},{signal});
      if(signal.aborted||project!==view||item?.id!==id)throw Error('Save unconfirmed');
      if(index<0)project.items.push(item);
      else project.items[index]=item;
      project.pageId=id;
    }finally{
      if(view===project)saving=false;
    }
  }
  function render() {
    const {folder,items,board} = view;
    if(view.campaign)campaignChanged(!board||!!view.surface||!view.campaign.active);
    if(!board || view.surface || !view.campaign?.active)view.savedBoardOnly=false;
    const content = shell(folder.title);
    if(view.surface){
      view.room=rooms.mount({mode:view.surface,project:view,stage:content,root,save:saveCard,
        close:()=>surface(''),explore:id=>surface('study',id),message,el,button,initial:view.surfaceId});
      return;
    }
    if (view.deferFiles && !view.savedBoardOnly && !view.campaign?.briefing && !view.campaign?.movement) {
      view.deferFiles=false;
      view.files.load();
    }
    if (view.campaign?.active || view.campaign?.briefing) {
      view.campaign.mount(content);
      return;
    }
    const tasks = items.filter(i=>i.kind==='task'), left = el('section','cb-left');
    const spread = el('div',board?'cb-spread cb-board':'cb-spread cb-book');
    left.setAttribute('aria-label','Project pocket');
    const right = el('section','cb-right');
    right.setAttribute('aria-label',board?'Tasks':'Notepad');
    const pad = el('div','cb-pad'), cap = el('div','cb-padhead');
    cap.append(el('h2','','Tasks'),button('Task','plus',()=>edit({kind:'task'}),'cb-add'));
    const list = el('div','cb-checklist');
    const pending = tasks.filter(t=>!t.done);
    list.append(...pending.map(itemButton),...tasks.filter(t=>t.done).map(itemButton));
    if (!tasks.length) list.append(el('p','cb-empty','No tasks yet.'));
    const paper = board ? pad : el('div','cb-pad-scroll');
    if (!board) {
      paper.append(el('div','cb-journal'));
      pad.append(paper);
    }
    paper.append(cap,list,el('div','cb-summary',pending.length+' open  /  '+(tasks.length-pending.length)+' completed'));
    right.append(pad);
    spread.append(left,right);
    content.append(spread);
    renderPocket();
    if (!board) renderPage();
  }
  function toggleBoard(value) {
    if (view?.campaign?.locked) return;
    if (detail || saving) return message('Finish or cancel this item first.');
    if (!view?.folder) return message('Open a folder first.');
    if(view.room){
      if(!value)surface(view.room.mode==='study'&&view.ideaId?'income':'');
      else if(view.room.mode==='income')surface('study',view.room.selectedId);
      else message('Board open. Choose a subject or an idea.');
      return;
    }
    if(value&&!view.campaign?.active&&rooms.kind(view.folder))return surface(rooms.kind(view.folder));
    if (!value && view.campaign?.briefing) return view.campaign.showNotebook();
    if(!value && view.board && view.campaign?.active){
      const key=view.campaign.displayKey;
      window.dispatchEvent(new CustomEvent('studio-board-gather',{detail:{key}}));
    }
    view.board = value;
    render();
    root.querySelector('.cb-switch').focus({preventScroll:true});
  }
  function closeDetail() {
    if (!detail || saving) return;
    detail.dialog.close();
    detail.dialog.remove();
    detail.background.inert = false;
    detail = null;
    previousFocus?.focus({preventScroll:true});
    previousFocus = null;
  }
  function edit(item, draft='') {
    if (detail || saving || !view?.folder) return;
    if(window.studioStudyBoard.decode(item))return surface('study',item.id);
    if(window.studioIncome.isIncome(item))return surface('income',item.id);
    const isTask = item.kind==='task', existing = !!item.id;
    const dialog = el('dialog','cb-editor');
    dialog.setAttribute('aria-label',existing?item.title:'New '+item.kind);
    const form = el('form'), header = block(view.folder.title);
    const dismiss = button('Cancel','close',closeDetail,'cb-plain',true);
    header.append(dismiss);
    form.append(header);
    const review = isTask && existing;
    let title, body;
    if (review) form.append(el('h2','',item.title),el('p','cb-task-body',item.body || 'This changes only the task in this folder.'));
    else {
      title = el('input');
      title.value = item.title||draft;
      title.maxLength = 160; title.required = true;
      title.autocomplete = 'off';
      title.placeholder = isTask?'Task title':'Note title';
      title.setAttribute('aria-label',title.placeholder);
      body = el('textarea');
      body.value = item.body||''; body.maxLength=10000;
      body.placeholder = isTask?'Details (optional)':'Write a note…';
      body.setAttribute('aria-label',isTask?'Task details':'Note text');
      form.append(title,body);
    }
    const report = el('div','cb-report');
    report.setAttribute('role','alert');
    const buttons = el('div','cb-editor-actions');
    const cancel = button('Cancel',null,closeDetail,'cb-btn');
    const submit = el('button','cb-btn cb-save',review ? (item.done?'Reopen task':'Complete task') :
      (existing?'Save note':isTask?'Add task':'Save note'));
    submit.type = 'submit';
    buttons.append(cancel,submit);
    form.append(report,buttons);
    dialog.append(form);
    previousFocus = document.activeElement;
    // Keep ordinary notes on the paper. Contact addresses and task reviews
    // use the existing high-contrast detail dialog.
    const writing = !view.board && !isTask && (!existing || !contactNote(item));
    const background = root.querySelector(writing?'.cb-left':'.cb-content');
    if (writing) dialog.classList.add('cb-write');
    detail = {dialog,form,background};
    const id = item.id||crypto.randomUUID();
    dialog.oncancel = event => {event.preventDefault(); closeDetail();};
    form.onsubmit = async event => {
      event.preventDefault();
      if (saving || !active()) return;
      if (title && !title.value.trim()) { title.focus(); report.textContent='Enter a title.'; return; }
      const params = {folderId:view.folder.id,id};
      if (existing) params.revision = item.revision;
      else params.kind = item.kind;
      if (review) params.done = !item.done;
      else { params.title=title.value.trim(); params.body=body.value; }
      const signal = beginRequest();
      const lock = busy => {
        saving=busy;
        for (const field of form.elements) field.disabled=busy;
      };
      lock(true);
      report.textContent='Saving…';
      try {
        const result = await session.request(existing?'cabinet-update':'cabinet-add',params,{signal});
        if (signal.aborted) return;
        if (!result.item || result.item.id!==id) throw Error();
        if (existing) view.items[view.items.indexOf(item)] = result.item;
        else view.items.push(result.item);
        if (!isTask && !contactNote(result.item)) view.pageId = result.item.id;
        lock(false);
        closeDetail();
        render();
        message(isTask?'Task saved.':'Note saved.');
      } catch (error) {
        if (signal.aborted) return;
        lock(false);
        report.textContent=error.message?.includes('changed') ?
          'This item changed. Copy any edits, cancel and refresh before saving.' :
          'Save unconfirmed. Check the folder before trying again.';
      }
    };
    const host = writing ? root.querySelector('.cb-pad') : root;
    host.append(dialog);
    dialog.show();
    background.inert = true;
    if (writing) host.scrollIntoView({block:'nearest'});
    (title||cancel).focus();
  }

  function direction(text) {
    return String(text||'').trim().replace(/^(?:hey\s+)?ava[ ,]+/i,'')
      .replace(/^(?:(?:can|could|would) you )?(?:please )?/i,'').replace(/[.?!]+$/,'');
  }

  // Lookups remain in the signed-in, open project, including when typed
  // into the conversation overlay. Never pass the note body to chat.
  function projectRead(text) {
    if (!active() || !session.signedIn || !view?.folder || detail || saving||view.room) return false;
    if (view.campaign?.locked) return false;
    const words = clean(direction(text));
    if (view.campaign?.active && /\b(pocket|notepad|note pad|contact note|current note|email address|next note|previous note|prior note)\b/.test(words))
      view.campaign.showNotebook();
    if (view.files?.command(words)) return true;
    if (/^(?:open|show(?: me)?|close|hide) (?:the |my |project )?pocket$/.test(words)) {
      if (view.board) toggleBoard(false);
      setPocket(!/^(?:close|hide)/.test(words));
      return true;
    }
    if (/^(?:(?:show|go to) (?:the )?)?(next|previous|prior) note$/.test(words)) {
      turnPage(words.includes('next')?1:-1); return true;
    }
    if (/^(?:open|edit|show(?: me)?) (?:the |my )?(?:notepad|note pad|current note)$/.test(words)) {
      edit(currentPage(pages()) || {kind:'note'}); return true;
    }
    const contact = /^(?:open|show(?: me)?|what(?: is)?|whats) (?:the )?(?:(.+?) )?(contact note|email address|email)$/.exec(words);
    if (!contact) return driveCommand(words);
    const name = clean(view.folder.cabinet);
    const matches = [name,name.split(' ')[0],'project','client'].includes(contact[1]);
    if (contact[2]==='email' && !matches) return false; // General mail requests belong to Gmail.
    const notes = view.items.filter(contactNote);
    if ((!contact[1] || matches) && notes.length===1) edit(notes[0]);
    else message('No unique contact note matches in this folder.');
    return true;
  }

  function activeCampaign(){
    return session.signedIn && active() && !detail && !saving && !view?.room && view?.campaign?.active ?
      view.campaign.voiceContext : false;
  }
  function campaignCommand(text,spoken=false) {
    if (!session.signedIn || !window.studioCampaignCommand) return false;
    const room=active()?view?.room:null;
    if(room?.dirty)return room.command(direction(text));
    if(saving||detail)return false;
    const controller=active()&&!room&&view?.campaign;
    const briefing=window.studioBriefingIntent;
    const inDay=!!(active()&&view?.day);
    const raw=direction(text),words=clean(raw);
    const radar=active()&&view?.radar;
    if(radar&&radar.command(raw,spoken))return true;
    const scan=window.studioRadarData?.target(raw);
    if(scan&&!radar){
      if(controller?.locked||controller?.hasDrafts){message('Finish the open campaign edit first.');return true;}
      window.workspaceNavigate('cabinet',{radar:{...scan,spoken}});return true;
    }
    if(view?.fromRadar&&active()&&/^back to (?:the )?(?:market |marketing )?radar$/.test(words)){
      window.workspaceNavigate('cabinet',{radar:view.fromRadar});return true;
    }
    if(inDay&&window.studioDay.games[view.day.mode]){
      if(/^(?:a )?(?:quick match|halo|competitive|option one)$/.test(words)){dayAction({action:'match'},spoken);return true;}
      if(/^(?:explore|roam|something relaxing|elder scrolls online|option two)$/.test(words)){dayAction({action:'roam'},spoken);return true;}
    }
    if(inDay&&view.day.state?.mode==='income'){
      const pick=/^(?:let(?: ?s| us)? )?(?:do|try|choose|show|open|explore|select|expand|go with) (?:(?:avenue|number|option) )?(\w+)$/.exec(words);
      if(pick&&rooms.number(pick[1])>0){
        const project=view.day.state.opportunities[rooms.number(pick[1])-1];
        if(project)dayAction({action:'select',index:project.index},spoken);
        else message('Choose a visible avenue number.');
        return true;
      }
    }
    if(inDay&&view.day.state?.mode==='outlook'){
      const investigate=/^(?:investigate|study|research|look into) (?:the )?(local|world)(?: news)? (?:story|headline)(?: (?:number )?(\w+))?$/.exec(words);
      if(investigate){
        dayAction({action:'research-'+investigate[1],index:rooms.number(investigate[2]||'one')});return true;
      }
      const pick=/^open (local|world|weather|forecast)(?: news)?(?: story| headline)?(?: (?:number )?(\w+))?$/.exec(words);
      if(pick){
        const source=({local:'location',world:'globe'})[pick[1]]||'sunrise';
        const link=root.querySelector('[data-source="'+source+'"][data-story="'+rooms.number(pick[2]||'one')+'"]');
        if(link)link.click();else message('Choose an available story number.');
        return true;
      }
    }
    if(room?.mode==='study'&&rooms.kind(view.folder)==='income'&&/^(?:gather|back to (?:the )?(?:ideas|income ideas)|close (?:the )?board)$/.test(words)){
      surface('income');return true;
    }
    if(room&&/^(?:gather|back to (?:the )?(?:campaign|notebook)|open (?:the )?notebook|close (?:the )?board)$/.test(words)){
      surface('');return true;
    }
    if(active()&&view?.folder&&(rooms.kind(view.folder)==='income'||words.includes('research'))&&
      /^(?:open|show|switch to) (?:the )?(research board|income ideas|income experiments)$/.test(words)){
      surface(words.includes('research')?'study':'income');return true;
    }
    if(room?.command(raw))return true;
    const campaignScope=controller?.active&&/^(?:show|open|explore) (?:the )?(?:opportunities|research)$/.test(words);
    const destination=!campaignScope&&rooms.target(raw);
    if(destination){
      if(controller?.locked||controller?.hasDrafts){message('Finish the open campaign edit first.');return true;}
      if(destination.day){
        if(inDay)dayAction({action:destination.day.mode},spoken);
        else window.workspaceNavigate('cabinet',{day:{...destination.day,spoken}});
      }else window.workspaceNavigate('cabinet',destination);
      return true;
    }
    if(active()&&view?.desk&&!view.briefChoices){
      const pick=/^(?:open|select|choose) (?:file|folder)(?: number)? (\w+)$/.exec(words);
      if(pick){
        const row=view.covers[rooms.number(pick[1])-1];
        if(row)openCover(row,spoken);
        else message('Choose a folder number on the desk.');
        return true;
      }
    }
    const daily=briefing?.day(text,{active:inDay,fromDesk:window.workspacePage()==='overview'&&!window.mailCenter?.active});
    if (daily) {
      if (controller?.locked) {controller.hint();return true;}
      if (controller?.hasDrafts) {message('Save or finish the open plan before changing projects.');return true;}
      if (daily.action==='open') {
        window.workspaceNavigate('cabinet',{day:{spoken,mode:daily.mode}});
      } else dayAction(daily,spoken);
      return true;
    }
    if (inDay && /^(?:stop|stop reading|be quiet)$/.test(clean(direction(text)))) {
      dayAction({action:'stop'});return true;
    }
    const ask=briefing?.parse(text,{fromDesk:!controller});
    if (active() && view?.briefChoices?.length && !ask) {
      const value=direction(text);
      const pick=/^(?:(?:choose|select|open) )?folder (?:number )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/i.exec(value);
      const index=pick && (Number(pick[1])||'zero one two three four five six seven eight nine ten'.split(' ').indexOf(pick[1].toLowerCase()));
      const matches=pick?[view.folders[index-1]].filter(Boolean):briefing.resolve(view.briefChoices,value);
      if (matches.length===1 && view.briefChoices.includes(matches[0])) {openCover(matches[0],spoken);return true;}
      if (pick) {message('Choose a matching folder number.');return true;}
    }
    if (ask) {
      if (controller?.locked) {controller.hint();return true;}
      if (controller) {
        const choices=ask.query?briefing.resolve(view.folders,ask.query):[view.folder];
        if (choices.length===1 && choices[0]===view.folder) {
          controller.run('briefOpen',null,spoken);
          return true;
        }
        if (controller.hasDrafts) {message('Save or finish the open plan before changing projects.');return true;}
      }
      const brief={...ask,spoken:spoken===true};
      if (active() && view?.folders && !view.opening) chooseBriefing(view.folders,brief);
      else window.workspaceNavigate('cabinet',{brief});
      return true;
    }
    if(room)return false;
    const context={
      home:window.workspacePage()==='overview' || active(),
      project:!!controller, active:!!controller?.active, board:!!view?.board, editor:controller?.editor||'',
      folderName:view?.folder?.title,assistantName:window.desktopVoice?.assistantName||'Ava',
      competitors:controller?.competitors,rankPlan:controller?.rankPlan,discovery:controller?.discovery===true,
      movement:controller?.movement===true,
      briefing:controller?.briefing===true,
      inquiry:controller?.editor==='inquiry'||controller?.editor==='research'||!!(controller?.active&&view?.board)
    };
    const intent=context.briefing?
      window.studioCampaignCommand(text,context)||window.studioInquiryIntent?.(text,context):
      window.studioInquiryIntent?.(text,context)||window.studioCampaignCommand(text,context);
    if (intent?.action==='openProject') {
      window.workspaceNavigate('cabinet',{name:intent.value,campaign:true});
      return true;
    }
    if (intent?.action==='openTracker' && !controller) {
      window.workspaceNavigate('cabinet',{id:view?.folder?.id,campaign:true});
      return true;
    }
    if (controller && intent) {
      controller.run(intent.action,intent.value,spoken===true);
      return true;
    }
    if (controller?.locked) {
      controller.hint();
      return true;
    }
    return false;
  }
  function command(text) {
    if (campaignCommand(text)) return true;
    const spoken = direction(text);
    const words = clean(spoken);
    if (active()) {
      if (detail) {
        if (/^(cancel|cancel (?:this |the )?(?:note|task|edit)|go back)$/.test(words)) {
          closeDetail(); return true;
        }
        const set = spoken.match(/^(?:set|change|replace) (?:the )?(title|note text|task details|details|body) (?:to|with) (.+)$/i);
        if (set) {
          const field = detail.form.querySelector(set[1].toLowerCase()==='title' ? 'input' : 'textarea');
          if (!field || set[2].length>field.maxLength) return false;
          field.value=set[2];
          field.focus();
          return true;
        }
        if (words === clean(detail.form.querySelector('.cb-save').textContent)) {
          detail.form.requestSubmit(); return true;
        }
        return false;
      }
      if (/^(close (?:the )?cabinet|go home)$/.test(words)) { window.workspaceNavigate('overview'); return true; }
      if (view?.folders) {
        if (/^(?:restore|back to) (?:the )?cabinet$/.test(words)) { restoreCabinet(); return true; }
        if (/^(?:(?:back to|show) (?:the )?desk|minimize (?:the )?cabinet|close (?:this |the )?folder)$/.test(words)) {
          backToDesk(); return true;
        }
        if (!view.folder && /^open (?:this |the )?(?:file|folder)$/.test(words)) {
          if (view.opening) return true;
          if (view.folders.length===1) loadFolder(view.folders[0]);
          else showDesk(view.folders,'Choose which folder to open.',false);
          return true;
        }
      }
      if (view?.folder) {
        if(view.room&&/^(?:explode|expand|explode it|expand it)$/.test(words)){toggleBoard(true);return true;}
        if(view.room&&/^(?:new|make|add|write|open|show|edit) .*(?:task|note|pocket|notepad)\b/.test(words))surface('');
        if (/^(?:(?:explode|expand)(?: it| this| the folder| this folder)?|show (?:the )?(?:evidence )?board)$/.test(words)) {
          toggleBoard(true); return true;
        }
        // Jupiter can transcribe an isolated “gather” as “together”. Only
        // interpret that variant while the board is actually open.
        if ((view.board && words==='together') ||
            /^(?:(?:gather|collapse)(?: it| the board| the folder| this folder)?(?: together)?|bring it together|close the board)$/.test(words)) {
          toggleBoard(false); return true;
        }
        if (view.campaign?.active && /^(?:add|make|new|create|write|open|show) .*(?:note|task)\b/.test(words)) view.campaign.showNotebook();
        if (projectRead(text)) return true;
        const add = spoken.match(/^(?:add|make|new|create|write)(?: a| an| new)? (note|task)(?:\s*[:,]?\s+(.+))?$/i);
        if (add) {
          if ((add[2]||'').length>160) message('Use a shorter title and put details in the body.');
          else edit({kind:add[1].toLowerCase()},add[2]);
          return true;
        }
        const pick = /^(?:open|show)(?: me)? (?:the )?(note|task) (.+)$/.exec(words);
        if (pick) {
          const rows=view.items.filter(i=>i.kind===pick[1]);
          if (pick[1]==='task') rows.sort((a,b)=>Number(a.done)-Number(b.done));
          const index = ['zero','one','two','three','four','five','six','seven','eight','nine','ten'].indexOf(pick[2]);
          const at = index>=0 ? index : Number(pick[2]);
          // The contact card is in the pocket, outside the numbered notepad.
          const numbered = pick[1]==='note' && !view.board ? pages() : rows;
          const choices = Number.isInteger(at) ? [numbered[at-1]].filter(Boolean) : rows.filter(i=>clean(i.title)===pick[2]);
          if (choices.length===1) edit(choices[0]);
          else message('Choose an item by its number or full title.');
          return true;
        }
      }
    }
    const location = words.replace(/^(?:open|(?:let s )?explore|show(?: me)?|go to|pull (?:up|out)|bring up)(?: the| my)? /,'');
    if (/^(?:file )?cabinet$/.test(location)) {
      window.workspaceNavigate('cabinet');
      return true;
    }
    // Resolve only explicit folder/project requests or an exact, unambiguous
    // stored project name. A miss must never open the first folder by default.
    const target = /^(?:(?:project|folder) (.+)|(.+?) (?:folder|project)( for .+)?)$/.exec(location);
    const oneWord=/^(?:open|pull up|bring up|show(?: me)?|explore|let s explore) /.test(words)&&
      /^[\p{L}\d]{3,}$/u.test(location)&&!/^(calendar|email|emails|mail|inbox|contacts|messages|agenda|schedule|audio|podcast|story|narration|settings|library|video|drive|youtube|home|overview|note|task|folder|files|documents|photos)$/.test(location);
    if (target || oneWord || (/^(?:open|pull up|bring up) /.test(words) &&
        location.includes(' ') && !/\b(?:contact|contacts|calendar|email|emails|mail|inbox|message|messages|agenda|schedule)\b/.test(location))) {
      const name = target ? target[1]||(target[2]+(target[3]||'')) : location;
      window.workspaceNavigate('cabinet',{name});
      return true;
    }
    return false;
  }

  window.addEventListener('studio-session',({detail:state})=>{
    if (!state.signedIn) {
      reset();
      if (active()) blank('Sign in to open your Cabinet.',()=>window.dotShowConversation(),'Sign in');
    } else if (active() && !state.startup) open();
  });
  window.addEventListener('workspace-page',({detail:page})=>{
    if (page==='cabinet') return;
    view?.radar?.suspend();
    if (view?.day) {view.day.spoken=false;window.studioInquiry.quiet();}
    if (page==='studio' && view && !saving && !detail) return;
    reset();
  });
  window.addEventListener('pagehide',reset);
  window.addEventListener('pageshow',event=>{if(event.persisted && active())open();});
  document.addEventListener('keydown',event=>{
    if (!active() || event.key!=='Escape' || event.defaultPrevented) return;
    if(view?.radar){event.preventDefault();view.radar.back();return;}
    if (view?.room){event.preventDefault();view.room.back();return;}
    if (view?.campaign?.locked) {event.preventDefault();view.campaign.run('cancel');return;}
    if (view?.campaign?.briefing) {event.preventDefault();view.campaign.run('briefClose');return;}
    if (view?.campaign?.movement) {event.preventDefault();view.campaign.run('movementClose');return;}
    if (view?.campaign?.discovery) {event.preventDefault();view.campaign.run('discoveryClose');return;}
    if (
        document.querySelector('dialog[open]:not(.cb-editor),#vibe-page:not([hidden])')) return;
    if (detail) closeDetail();
    else if (view?.files?.visible) view.files.back();
    else if (view?.board) toggleBoard(false);
    else if (view?.pocket) setPocket(false);
    else if (view?.folder || view?.drawers || view?.opening) backToDesk();
    else window.workspaceNavigate('overview');
  });
  return {open,openSpread,command,projectRead,campaignCommand,activeCampaign,preventLeave,
    get studyActive(){return active()&&view?.room?.mode==='study';},
    get displayKey(){return session.signedIn&&active()&&!view?.surface&&view?.campaign?.displayKey;}};
})();
