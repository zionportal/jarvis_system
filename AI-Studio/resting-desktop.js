// Home is local to this browser. Only card names and cell coordinates persist.
// Provider reads use Studio's signed-in actions, always from an explicit request.
(() => {
  'use strict';
  const layout=window.StudioRestingLayout, cards=window.StudioRestingCards;
  if(!layout || !cards)return;
  const {boxes,shapeOf,screens:{laptop}}=layout;
  const {node,icon,label}=cards;
  const get=id=>document.getElementById(id);
  const home=get('resting-desktop'), grid=get('rd-grid'), dialog=get('rd-dialog');
  const menu=get('rd-set'), move=get('rd-move'), show=get('resting-show');
  if(!home)return;
  const presets = {
    everyday:['Everyday', [['gallery',1,1],['calendar',5,1],['tasks',9,1],['clock',11,1],
      ['scripture',11,3],['notes',1,5],['weather',5,5],['events',9,5]]],
    briefing:['Briefing', [['clock',1,1],['weather',3,1],['scripture',7,1],['calendar',9,1],
      ['email',1,3],['contacts',5,3],['reminders',7,3],['news',9,5],['stocks',9,6]]],
    studio:['Creator', [['slides',1,1],['content',9,1],['youtube',1,5],['latest',9,5]]],
    business:['Business', [['traffic',1,1],['etsy',9,1],['keywords',1,3],['leads',5,3],
      ['rankings',7,3],['comments',11,3]]],
    travel:['Travel', [['maps',1,1],['calendar',9,1],['travel',1,5],['journal',5,5],
      ['clock',9,5],['activity',11,5]]],
    personal:['Personal', [['recipes',1,1],['subs',5,1],['camera',7,1],['notifications',11,1],
      ['finance',1,5],['upwork',5,5],['journal',9,5]]]
  };
  const clean=words=>words.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const title=id=>boxes[id][0];
  const dimensions=id=>shapeOf(id).join('×');
  const button=(text,fn,cls='button')=>{
    const b=node('button',cls,text);
    b.type='button';b.onclick=fn;return b;
  };
  const layouts={}, store='ava.resting.v1';
  let current='everyday', hidden=true, arranging=false, stop, toast, drag, print=0, outlook, controller;
  let review, reviewTimer;
  let note='', tasks=[], reminders=[];
  const tiles=()=>layouts[current];
  const cardFor=id=>grid.querySelector('[data-rest-card="'+id+'"]');
  const active=()=>window.studioSession?.signedIn && window.workspacePage?.()==='overview';
  const keys=Object.keys(presets);
  // Only accept a permutation of the preset's footprints. Corrupt or old
  // device preferences cannot inject markup, overlap, or grow the grid.
  function valid(name,rows) {
    const original=presets[name][1];
    if(!Array.isArray(rows)||rows.length!==original.length)return false;
    const cells=new Set(), seen=new Set();
    return rows.every((entry,i)=>{
      if(!Array.isArray(entry)||entry.length!==3)return false;
      const [id,x,y]=entry;
      if(typeof id!=='string'||!Object.hasOwn(boxes,id)||seen.has(id)||
        dimensions(id)!==dimensions(original[i][0])||!Number.isInteger(x)||!Number.isInteger(y))return false;
      const [w,h]=shapeOf(id);
      if(x<1||y<1||x+w-1>laptop.columns||y+h-1>laptop.rows)return false;
      seen.add(id);
      for(let a=x;a<x+w;a++)for(let b=y;b<y+h;b++){
        const k=a+laptop.columns*b;
        if(cells.has(k))return false;
        cells.add(k);
      }
      return true;
    });
  }
  function load() {
    let saved;
    try{saved=JSON.parse(localStorage.getItem(store));}catch{}
    if(keys.includes(saved?.current))current=saved.current;
    for(const name of keys){
      const rows=saved?.layouts?.[name];
      layouts[name]=valid(name,rows)?rows:presets[name][1];
      menu.add(new Option(presets[name][0],name));
    }
    menu.value=current;
  }
  function message(text) {
    clearTimeout(toast);
    get('rd-message').textContent=text;
    toast=setTimeout(()=>{get('rd-message').textContent='';},4000);
  }
  function save() {
    try{localStorage.setItem(store,JSON.stringify({current,layouts}));}
    catch{message('This layout lasts until you reload.');}
  }
  function panel(heading,info='') {
    const title=node('h2','title',heading);
    title.id='rd-title';
    const bar=node('div','bar-title');
    const close=button('×',()=>dialog.close(),'close');
    close.setAttribute('aria-label','Close');
    bar.append(title,close);
    dialog.replaceChildren(bar);
    if(info)dialog.append(node('p','hint',info));
    if(!dialog.open){
      const origin=document.activeElement?.dataset?.restCard;
      dialog.showModal();
      // Editing a list can replace the original button while the dialog is
      // open. Return keyboard focus to its current instance after dismissal.
      if(origin)dialog.addEventListener('close',()=>{
        if(!dialog.open&&!home.hidden&&document.activeElement===document.body)
          cardFor(origin)?.focus({preventScroll:true});
      },{once:true});
    }else close.focus();
  }
  const actions={
    events:['Today’s agenda','Check calendar',()=>window.desktopVoice.ask('Check my calendar today')],
    email:['Inbox','Check unread mail',()=>window.desktopVoice.ask('Show all unread emails')],
    contacts:['People','Open contacts',()=>window.desktopVoice.ask('Show my contacts')],
    scripture:['Daily Scripture','Open Bible Study',()=>window.workspaceNavigate('cabinet',{name:'Bible Study'})],
    etsy:['Product ideas','Open Etsy',()=>window.workspaceNavigate('cabinet',{name:'Etsy'})],
    upwork:['Opportunities','Open Upwork',()=>window.workspaceNavigate('cabinet',{name:'Upwork'})],
    leads:['Job leads','Review leads',()=>window.workspaceNavigate('cabinet',{day:{mode:'income'}})],
    finance:['Income','Open income overview',()=>window.workspaceNavigate('cabinet',{day:{mode:'income'}})],
    keywords:['Tracked terms','Choose a project',()=>window.workspaceNavigate('cabinet')],
    rankings:['Search positions','Choose a project',()=>window.workspaceNavigate('cabinet')],
    content:['Campaign plans','Choose a project',()=>window.workspaceNavigate('cabinet')],
    notifications:['Daily briefing','Open overview',()=>window.workspaceNavigate('cabinet',{day:{mode:'overview'}})],
    journal:['Daily reflection','Open journal',()=>scratch('journal')]
  };
  // No invented readings. Unsupported feeds stay named, with a source state
  // and an immediate way to choose another card for that space.
  const sources={
    latest:'Publishing feed',video:'Video library',youtube:'Channel analytics',comments:'Comments feed',
    maps:'Map source',recipes:'Recipe collection',stocks:'Market data',
    traffic:'Site analytics',camera:'Camera feed',subs:'Renewal list',train:'Rail service'
  };
  const glyph=id=>label(title(id),boxes[id][2]);
  function summary(card,main,caption) {
    card.append(node('strong','summary',main), node('span','action',caption));
  }
  function render(card,t) {
    const id=card.dataset.restCard;
    if(cards.fill(card,t,print))return;
    card.append(glyph(id));
    if(id==='tasks'||id==='reminders'){
      const rows=id==='tasks'?tasks:reminders, pending=rows.filter(row=>!row.done);
      const list=node('span','list');
      for(const row of pending.slice(0,3))list.append(node('span','item',row.text));
      if(!rows.length)list.append(node('span','blank','No items yet'));
      card.append(node('strong','summary',rows.length?pending.length+' left':'Today'),list,
        node('span','action',rows.length?'Review list  ›':id==='tasks'?'+ Add a task':'+ Add a reminder'));
    }else if(id==='notes'){
      summary(card,note||'Scratchpad',note?'Edit note  ›':'+ Write a note');
    }else if(id==='weather'){
      const sky=icon('sun');sky.classList.add('rd-sun');
      const forecast=outlook?.weather;
      if(!forecast)card.append(sky);
      summary(card,forecast?.title||'Local forecast',forecast?.detail||
        (controller?'Checking…':outlook?'Unavailable · Retry':'Check weather  ›'));
    }else if(id==='news'){
      card.append(node('span','ticker',outlook?.local?.[0]?.title||
        (controller?'Checking…':outlook?'No current stories · Retry':'Check headlines  ›')));
    }else if(id==='stocks')card.append(node('span','ticker','No market feed'));
    else if(actions[id]){
      if(id!=='events')decoration(card,id);
      const [main,caption]=actions[id];
      if(id==='events')card.append(node('span','date-block',String(t.day).padStart(2,'0')));
      summary(card,main,caption+'  ›');
    }else{
      decoration(card,id);
      const status=id==='camera'?'Camera off':'No source';
      summary(card,sources[id],status+'  ·  Change card');
      card.classList.add('rd-unlinked');
    }
  }
  function decoration(card,id){
    const art=icon(boxes[id][2]);
    art.classList.add('rd-watermark');
    card.append(art);
  }
  function paint(focus) {
    const t=cards.time(new Date()), list=[];
    for(const [id,x,y] of tiles()){
      const card=button('',()=>clickCard(id),'card');
      card.dataset.restCard=id;
      const [width,height]=shapeOf(id);
      card.style.setProperty('--rd-w',Math.min(width,4));
      card.style.setProperty('--rd-h',height);
      card.setAttribute('aria-label',title(id)+(arranging?' · Move or replace':actions[id]?' · '+actions[id][1]:''));
      if(arranging)card.title=title(id)+' · '+dimensions(id)+' · Drag or use arrow keys. Select to replace.';
      cards.place(card,x,y,width,height);
      render(card,t);
      list.push(card);
    }
    grid.replaceChildren(...list);
    if(focus)cardFor(focus)?.focus({preventScroll:true});
  }
  function scratch(id) {
    const memo=id==='notes'||id==='journal';
    panel(title(id),memo?'Private to this session. Closing the app or signing out clears your note.':
      'Private to this session. Items clear when you sign out or close the app. No alerts are sent.');
    const form=node('form','form'), input=node(memo?'textarea':'input','input');
    input.maxLength=memo?1200:100;
    input.placeholder=memo?'Write a note…':id==='tasks'?'Add a task…':'Add a reminder…';
    input.setAttribute('aria-label',title(id));
    input.autocomplete='off';
    const add=button(memo?'Keep in session':'Add');
    add.type='submit';
    form.append(input,add);
    dialog.append(form);
    if(memo)input.value=note;
    const list=node('div','checks'), rows=id==='tasks'?tasks:reminders;
    if(!memo)dialog.append(list);
    function update() {
      list.replaceChildren();
      rows.forEach((row,index)=>{
        const line=node('div','check'), field=node('label','check-text',row.text);
        const check=document.createElement('input');
        check.type='checkbox';check.checked=row.done;
        check.onchange=()=>{row.done=check.checked;paint();};
        field.prepend(check);
        const remove=button('×',()=>{rows.splice(index,1);update();paint();input.focus();},'close');
        remove.setAttribute('aria-label','Remove '+row.text);
        line.append(field,remove);
        list.append(line);
      });
      add.disabled=rows.length>=20;
    }
    if(!memo)update();
    form.onsubmit=e=>{
      e.preventDefault();
      if(memo){note=input.value.trim();dialog.close();}
      else if(input.value.trim() && rows.length<20){
        rows.push({text:input.value.trim(),done:false});
        input.value='';update();input.focus();
      }
      paint();
    };
    input.focus();
  }
  function setOutlook(value) {
    if(!window.studioSession.signedIn || !value)return;
    outlook={weather:value.weather,local:value.local,at:Date.now()};
    if(!home.hidden)for(const id of ['news','weather']){
      const card=cardFor(id);
      if(card)render(card,cards.time(new Date()));
    }
  }
  async function readOutlook(id) {
    if(controller)return;
    const job=controller=new AbortController();
    const t=cards.time(new Date());
    render(cardFor(id),t);
    try{
      const info=await window.studioSession.request('day-context',{},{signal:job.signal});
      if(!job.signal.aborted)setOutlook(info);
    }catch{
      if(!job.signal.aborted)setOutlook({});
    }finally{
      if(controller===job){
        controller=null;
        if(!home.hidden&&cardFor(id))render(cardFor(id),cards.time(new Date()));
      }
    }
  }
  function clickCard(id) {
    if(arranging)return library(id);
    if(id==='gallery'||id==='slides'){
      print=(print+1)%cards.printCount;
      for(const key of ['gallery','slides'])if(cardFor(key))render(cardFor(key),cards.time(new Date()));
    }else if(id==='notes'||id==='tasks'||id==='reminders')scratch(id);
    else if(id==='weather'||id==='news'){
      if(id==='weather'?outlook?.weather:outlook?.local?.length)window.workspaceNavigate('cabinet',{day:{mode:'outlook'}});
      else readOutlook(id);
    }else if(['clock','activity','travel'].includes(id)){
      panel(title(id));
      const holder=node('div','grid'), card=node('div','card');
      card.dataset.restCard=id;
      holder.append(card);dialog.append(holder);
      const cancel=cards.ticker((t,newDay)=>newDay?cards.fill(card,t):cards.refresh(card,t));
      dialog.addEventListener('close',cancel,{once:true});
    }
    else if(id==='calendar')actions.events[2]();
    else if(actions[id])actions[id][2]();
    else library(id);
  }

  function choose(name,focus) {
    current=menu.value=name;
    setHidden(false);
    paint(focus);
    save();
  }
  function change(name,from,to) {
    const rows=layouts[name].map(([id,x,y])=>[id===from?to:id===to?from:id,x,y]);
    if(!valid(name,rows))return;
    layouts[name]=rows;
    dialog.close();
    choose(name,to);
    message(title(to)+' · '+dimensions(to));
  }
  function library(slot='') {
    const ids=Object.keys(boxes).filter(id=>!slot||dimensions(slot)===dimensions(id));
    panel(slot?'Replace '+title(slot):'Resting Displays',
      slot?dimensions(slot)+' cards fit here. Your other cards stay in place.':
      'Choose a card, then choose where it goes. Only the layout is saved on this device.');
    const search=node('input','input');
    search.type='search';search.placeholder='Find a card';search.setAttribute('aria-label','Find a card');
    const count=node('span','count'), top=node('div','search'), list=node('div','library');
    top.append(search,count);
    const reset=button('Reset '+presets[current][0],()=>{
      layouts[current]=presets[current][1];dialog.close();choose(current);
    },'reset');
    const foot=node('div','foot');
    foot.append(node('span','key','1×4  ·  Toolbar stays on the laptop'),reset);
    dialog.append(top,list,foot);
    function filter(){
      const shown=ids.filter(id=>clean(title(id)+' '+boxes[id][1]+' '+dimensions(id)).includes(clean(search.value)));
      count.textContent=shown.length+' of '+ids.length;
      list.replaceChildren(...shown.map(id=>{
        const present=tiles().some(([key])=>id===key);
        const entry=button('',()=>{
          if(slot)change(current,slot,id);
          else if(present){dialog.close();cardFor(id).focus();}
          else placement(id);
        },'entry');
        const text=node('span','entry-title',title(id));
        text.append(node('small','entry-size',dimensions(id)+'  ·  '+boxes[id][1]+
          (present?'  ·  On display':sources[id]?'  ·  No source':'')));
        entry.append(icon(boxes[id][2]),text);
        if(present)entry.classList.add('rd-present');
        return entry;
      }));
    }
    search.oninput=filter;filter();search.focus();
  }
  function placement(id) {
    const fits=rows=>rows.filter(([key])=>dimensions(key)===dimensions(id));
    // If this layout has no matching slot, offer another layout by name.
    const names=fits(tiles()).length?[current]:keys.filter(name=>fits(layouts[name]).length);
    panel(title(id)+' · '+dimensions(id),names[0]===current?'Choose a card to replace.':
      'This size fits a different layout. Choose one to switch layouts.');
    const list=node('div','places');
    for(const name of names){
      const rows=fits(layouts[name]);
      const existing=rows.find(([key])=>key===id);
      for(const [key] of existing?[existing]:rows){
        const choice=button(presets[name][0]+(key===id?' · Show card':' · Replace '+title(key)),
          ()=>change(name,key,id),'entry');
        choice.prepend(icon(boxes[key][2]));list.append(choice);
      }
    }
    dialog.append(list,button('‹  All cards',()=>library(),'reset'));
  }
  function arrange(value) {
    arranging=value;
    move.textContent=value?'Done':'Arrange';
    move.setAttribute('aria-pressed',String(value));
    home.classList.toggle('rd-arranging',value);
    if(!home.hidden)paint();
    message(value?'Drag a card or use the arrow keys.':'');
  }
  function place(id,rows) {
    if(!rows||!valid(current,rows)){message('No room in that direction');return;}
    layouts[current]=rows;
    paint(id);save();
  }
  grid.addEventListener('keydown',e=>{
    if(!arranging)return;
    if(e.key==='Escape'){arrange(false);move.focus();return;}
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    const id=e.target.dataset.restCard;
    if(!delta||!id)return;
    e.preventDefault();
    const [,x,y]=tiles().find(([key])=>key===id);
    place(id,layout.snap(laptop,tiles(),id,x+delta[0],y+delta[1],delta[0]?'x':'y'));
  });
  grid.addEventListener('pointerdown',e=>{
    const card=e.target.closest('[data-rest-card]');
    if(!arranging||e.button!==0||!card||!e.isPrimary)return;
    drag={card,x:e.clientX,y:e.clientY,token:e.pointerId};
    card.setPointerCapture(e.pointerId);
  });
  grid.addEventListener('pointermove',e=>{
    if(!drag||drag.token!==e.pointerId)return;
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<6)return;
    drag.moved=true;
    drag.card.classList.add('rd-drag');
    drag.card.style.transform='translate('+dx+'px,'+dy+'px)';
  });
  function drop(e){
    if(!drag||drag.token!==e.pointerId)return;
    const start=drag;
    drag=null;
    if(!start.moved)return;
    const id=start.card.dataset.restCard;
    start.card.style.transform='';start.card.classList.remove('rd-drag');
    if(e.type!=='pointerup')return;
    const [,x,y]=tiles().find(([key])=>key===id);
    const gap=parseFloat(getComputedStyle(grid).columnGap)||0;
    const dx=Math.round((e.clientX-start.x)*laptop.columns/(grid.clientWidth+gap));
    const dy=Math.round((e.clientY-start.y)*laptop.rows/(grid.clientHeight+gap));
    // Release should never activate the card, even if no cell is free.
    paint();
    if(dx||dy)place(id,layout.snap(laptop,tiles(),id,x+dx,y+dy));
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])grid.addEventListener(event,drop);

  function endReview(){
    if(!review)return;
    clearTimeout(reviewTimer);
    review.stop();
    review.shell.remove();
    review=null;
    sync();
  }
  function canReview(){
    return active()&&hidden&&!review&&!document.hidden&&show.hidden===false&&
      !arranging&&!note&&!tasks.length&&!reminders.length&&
      !document.querySelector('dialog[open],body.sc-park');
  }
  function previewEvents(clock){
    if(!canReview())return false;
    const shell=document.createElement('section');
    shell.className='sv-screen rd-review';
    shell.setAttribute('aria-label','Events preview');
    const close=button('×',endReview,'review-close');
    close.setAttribute('aria-label','Close Events preview');
    review=window.StudioScreenView.eventsPreview(clock);
    review.shell=shell;
    shell.append(review.panel,close);
    home.after(shell);
    sync();
    reviewTimer=setTimeout(endReview,300000);
    return true;
  }
  function sync(){
    const ready=active()&&!document.body.matches('.sc-park')&&
      ['mail-center','mail-restore','desktop-results','cards-restore','vibe-page','desktop-chat']
        .every(id=>get(id)?.hidden!==false);
    if(review&&(!ready||!hidden))return endReview();
    show.hidden=!ready||!hidden||!!review;
    home.hidden=!ready||hidden;
    document.body.classList.toggle('resting-mode',!home.hidden||!!review);
    const greeting=get('ava-greeting');
    const place=home.hidden?get('overview-page'):get('rd-heading');
    if(greeting&&place&&greeting.parentNode!==place)place.prepend(greeting);
    if(home.hidden){
      if(dialog.open)dialog.close();
      drag=null;
      if(arranging)arrange(false);
      stop?.();stop=null;
      grid.replaceChildren();
      controller?.abort();controller=null;
    }else if(!stop){
      stop=cards.ticker((t,newDay)=>{
        const expired=outlook && Date.now()-outlook.at>15*60*1000;
        if(expired)outlook=null;
        if(newDay||expired)paint();
        else for(const card of grid.children)cards.refresh(card,t);
      });
    }
  }
  function setHidden(value){
    hidden=value;
    sync();
  }
  function command(raw){
    if(!active()||typeof raw!=='string')return false;
    const words=clean(raw).replace(/^(?:(?:okay|ok|hey) )?(?:ava|jupiter|milo) /,'')
      .replace(/^(?:please |(?:can|could|will|would) you )/,'').replace(/ please$/,'');
    if(/^(?:close|end|hide|stop) (?:the )?events? preview$/.test(words)&&review){endReview();return true;}
    if(/^(?:preview events|show (?:the )?events? preview)$/.test(words))return previewEvents();
    const control=/^(show(?: me)?|open|bring up|hide|close|arrange|edit|reset) (?:my |the )?resting displays?$/.exec(words);
    if(control){
      if(/^(hide|close)$/.test(control[1]))setHidden(true);
      else{
        setHidden(false);
        if(/^(edit|arrange)$/.test(control[1]))arrange(true);
        if(control[1]==='reset'){layouts[current]=presets[current][1];choose(current);}
      }
      return true;
    }
    if(home.hidden)return false;
    const preset=keys.find(key=>new RegExp('^(?:open|show|switch to) (?:the |my )?'+
      clean(presets[key][0])+' (?:layout|resting display[s]?)$').test(words));
    if(preset){choose(preset);return true;}
    if(/^(show|open|choose) (?:the |my )?resting cards$/.test(words)){library();return true;}
    if(arranging&&/^(?:done|finish|stop) arranging(?: cards)?$/.test(words)){arrange(false);return true;}
    const request=layout.instruction(words,'laptop',{laptop:tiles()});
    if(request?.[0]==='laptop'){
      const [,id,x,y]=request;
      place(id,layout.pack(laptop,tiles(),id,x,y));
      return true;
    }
    const replace=/^(?:swap|replace) (?:the )?(.+?) (?:card )?(?:with|for) (?:the )?(.+?)(?: card)?$/.exec(words);
    if(replace){
      const find=s=>Object.keys(boxes).find(id=>clean(title(id))===s||s===id);
      const from=find(replace[1]), to=find(replace[2]);
      if(!to||!from||!cardFor(from))return false;
      if(dimensions(from)===dimensions(to))change(current,from,to);
      else if(cardFor(to))message('These two cards need different sizes.');
      else placement(to);
      return true;
    }
    return false;
  }
  load();
  show.onclick=()=>setHidden(false);
  get('rd-hide').onclick=()=>setHidden(true);
  get('rd-cards').onclick=()=>library();
  move.onclick=()=>arrange(!arranging);
  menu.onchange=()=>choose(menu.value);
  dialog.addEventListener('close',()=>{if(!dialog.open)dialog.replaceChildren();});
  window.addEventListener('workspace-page',()=>{
    if(!active())hidden=true;
    sync();
  });
  window.addEventListener('keydown',e=>{if(review&&e.key==='Escape'){e.preventDefault();endReview();}});
  window.addEventListener('pagehide',endReview);
  window.addEventListener('studio-session',()=>{
    if(!window.studioSession.signedIn){
      hidden=true;note='';tasks=[];reminders=[];outlook=null;
      dialog.replaceChildren();
    }
    sync();
  });
  const observer=new MutationObserver(sync);
  for(const id of ['mail-center','mail-restore','desktop-results','cards-restore','vibe-page','desktop-chat']){
    if(get(id))observer.observe(get(id),{attributeFilter:['hidden']});
  }
  observer.observe(document.body,{attributeFilter:['class']});
  window.studioResting={command,outlook:setOutlook,canReview,previewEvents,endReview,
    get reviewing(){return !!review;},get arranging(){return arranging;},
    get hasScratchpad(){return !!(note||tasks.length||reminders.length);}};
  sync();
})();
