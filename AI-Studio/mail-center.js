// One transient reader for unread requests, numbered results and Live header lists.
// Prepared mail lives in this view only. Closing, hiding or signing out releases it.
window.mailCenter=(()=>{
  const el=id=>document.getElementById(id);
  const center=el('mail-center'),panes=el('mail-panes'),queue=el('mail-queue');
  const status=el('mail-status'),restore=el('mail-restore'),setting=el('mail-refresh');
  const tool=el('mail-tool'),content=el('mail-tool-content');
  const pref='studio.mailBubbles'; // Preserve the existing browser preference.
  const drafts=new Map();
  const picker=el('mail-bucket');
  const buckets={attention:'Needs attention',reply:'Needs a reply',review:'For review',routine:'Routine'};
  let view=null,pending=null,toolRequest=null,timer,failures=0,shown=true,expanded=null;
  try{setting.checked=localStorage.getItem(pref)!=='off';}catch{}
  const permitted=()=>shown&&!document.hidden&&window.studioSession.signedIn&&window.jupiter.hasInbox();
  const active=()=>!!view&&!center.hidden&&el('desktop-results').hidden&&el('vibe-page').hidden&&!document.querySelector('dialog[open]');
  function initial(){
    return {all:true,unread:true,ids:[],current:null,pin:null,headers:new Map(),snoozed:new Map(),
      filters:{},history:[],pages:[''],next:'',light:null,agenda:null};
  }
  const ids=v=>v.ids.filter(id=>!v.snoozed.has(id)&&
    (!v.filters.bucket||v.ready?.rows.get(id)?.bucket===v.filters.bucket));
  const split=(v,message=v.current)=>v.pin&&message&&message.id!==v.pin.id;
  const key=msg=>msg?.id;
  const paths={
    people:'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4a3.5 3.5 0 0 1 0 6.7M18 14a4 4 0 0 1 3 4v2',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    copy:'M8 8h13v13H8zM4 16H3V3h13v1',check:'M4 12l5 5L20 6',
    pin:'M8 3h8l-1 8 4 4H5l4-4-1-8M12 15v6',
    split:'M3 4h18v16H3zM12 4v16',single:'M3 4h18v16H3z',
    close:'M5 5l14 14M5 19 19 5',minimize:'M5 12h14',
    expand:'M14 4h6v6m0-6L9 15m1-9H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5',
    shrink:'M3 10h7V3M10 10 3 3M21 14h-7v7m0-7 7 7',
    back:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',
    reply:'M10 5 3 12l7 7v-4c5 0 8 1 11 5 0-7-3-11-11-11z',
    calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
    file:'M5 3h9l5 5v13H5zM14 3v6h5'
  };
  function node(tag,cls,text){
    const item=document.createElement(tag);
    if(cls)item.className=cls;
    if(text!==undefined)item.textContent=text;
    return item;
  }
  function button(label,click,cls=''){
    const item=node('button',cls,label);
    item.type='button';
    item.onclick=click;
    return item;
  }
  function icon(name){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',paths[name]);
    if(name==='pin')path.setAttribute('transform','rotate(23 12 12)');
    svg.append(path);
    return svg;
  }
  function label(item,text){
    item.setAttribute('aria-label',text);
    item.title=text;
  }
  for(const item of document.querySelectorAll('#mail-center [data-icon],#mail-tool [data-icon]'))item.prepend(icon(item.dataset.icon));

  // A pin stays put while the unpinned part of the queue cycles, including
  // when the user goes backwards from the first item.
  function neighbors(v,id,step=1){
    const list=ids(v),i=list.indexOf(id);
    const result=[];
    if(i<0)return result;
    for(let n=1;n<list.length;n++){
      const candidate=list[(i+n*step+list.length)%list.length];
      if(candidate!==key(v.pin))result.push(candidate);
    }
    return result;
  }
  function headerOnly(row,id){
    const line=row.replace(/^Unread · /,'');
    const divider=line.indexOf(' — ');
    const from=divider<0?'':line.slice(0,divider);
    const email=from.match(/<([^<>]+)>$/)?.[1]||(/^[^\s@]+@[^\s@]+$/.test(from)?from:'');
    const name=from===email?'':from.replace(/\s*<[^>]*>$/,'').replace(/^"|"$/g,'').trim();
    return {id,name,email,subject:divider<0?line:line.slice(divider+3),unread:row.startsWith('Unread · ')};
  }

  async function select(v,target,signal,explicit=false,step=1){
    // If Gmail moved an item after listing it, skip the stale ID. Keep
    // retries bounded even if a whole page became obsolete.
    for(let attempt=0;attempt<3;attempt++){
      signal.throwIfAborted();
      const available=ids(v);
      if(v.pin&&!available.includes(key(v.pin)))v.pin=null;
      if(!available.includes(target))target=available.find(id=>id!==key(v.pin))||available[0];
      if(!target){v.current=null;v.headers.clear();return;}
      const prepared=v.ready?.rows.get(target);
      if(prepared){
        v.current=prepared;
        if(key(v.pin)===target)v.pin=prepared;
        return;
      }
      const ahead=neighbors(v,target).slice(0,3);
      const fromGroup=v.headers.get(target);
      if(fromGroup&&(fromGroup.limited||(v.live&&!explicit))){
        v.current=fromGroup;
        return;
      }
      if(!explicit&&key(v.current)===target&&ahead.every(id=>v.headers.has(id)))return;
      const needed=ahead.filter(id=>!v.headers.has(id));
      const data=await window.jupiter.mailFocus(target,needed,v.unread,signal);
      signal.throwIfAborted();
      if(!Array.isArray(data.ahead)||data.message===undefined)throw Error('Couldn’t open this message.');
      const loaded=new Set();
      for(const row of data.ahead){
        if(needed.includes(row.id)){v.headers.set(row.id,row);loaded.add(row.id);}
      }
      const missing=needed.filter(id=>!loaded.has(id));
      if(!data.message)missing.push(target);
      const following=!data.message&&neighbors(v,target,step).find(id=>!missing.includes(id));
      if(missing.length)v.ids=v.ids.filter(id=>!missing.includes(id));
      if(!data.message){target=following;continue;}
      if(data.message.id!==target)throw Error('The selected message changed. Try again.');
      if(v.all&&v.current&&v.ids.includes(v.current.id)){
        const {id,name,email,subject,at,unread,important}=v.current;
        v.headers.set(id,{id,name,email,subject,at,unread,important});
      }
      v.current=data.message;
      if(key(v.pin)===target)v.pin=v.current;
      // A small in-memory window makes reversing direction immediate.
      // Live reads retain text only for the active reader and its pin.
      if(v.all){
        const recent=[...v.headers].filter(([id])=>v.ids.includes(id)&&!ahead.includes(id)&&id!==target).slice(-8);
        for(const id of ahead)if(v.headers.has(id))recent.push([id,v.headers.get(id)]);
        v.headers=new Map(recent);
      }
      return;
    }
    throw Error('The inbox changed. Ask for your emails again.');
  }

  // Only the open reader and its expanded view share this short-lived list.
  const slot=el('contacts-slot'),contacts=el('mail-contacts');
  const list=el('contacts-list'),search=el('contacts-find'),count=el('contacts-count');
  let saved=[],cursor='',contactRequest=null,contactError=false;
  const fold=text=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
  const digits=text=>text.replace(/\D/g,'');

  function contactRow({name,org,emails,phones}){
    const title=name||org||emails[0]||phones[0];
    const row=node('details'),summary=node('summary');
    row.name='saved-contact';
    const words=title.trim().split(/\s+/);
    const initials=Array.from(words[0])[0]+(words.length>1?Array.from(words.at(-1))[0]:'');
    const badge=node('span','contact-avatar',initials.toUpperCase());
    badge.setAttribute('aria-hidden','true');
    const detail=[...emails,...phones,org].find(value=>value&&value!==title);
    const heading=node('strong','',title);
    heading.title=title;
    summary.append(badge,heading,node('span','contact-hint',detail||''),icon('next'));
    row.append(summary);
    if(org&&org!==title)row.append(node('div','contact-org',org));
    if(!emails.length&&!phones.length)row.append(node('div','contact-org','No saved email or phone.'));
    for(const value of [...emails,...phones]){
      const line=node('div','contact-value');
      line.append(node('span','',value));
      if(value.length<=96&&/^[\w.+'’&-]+@[\w.-]+$/.test(value)){
        line.append(button('Unread mail',()=>unreadFrom(value)));
      }
      if(navigator.clipboard){
        const copy=button('',async()=>{
          try{await navigator.clipboard.writeText(value);label(copy,'Copied');copy.replaceChildren(icon('check'));}
          catch{label(copy,'Select the text to copy manually');}
        });
        label(copy,emails.includes(value)?'Copy email':'Copy number');
        copy.append(icon('copy'));
        line.append(copy);
      }
      row.append(line);
    }
    row.ontoggle=()=>{
      if(!row.open)return;
      const delta=row.getBoundingClientRect().bottom-list.getBoundingClientRect().bottom;
      if(delta>0)list.scrollTop+=Math.min(delta,row.getBoundingClientRect().top-list.getBoundingClientRect().top);
    };
    return row;
  }
  function showContacts(){
    const term=fold(search.value.trim());
    const phone=/^[\d\s()+.-]+$/.test(term)&&digits(term);
    const matches=saved.filter(({name,org,emails,phones})=>!term||
      [name,org,...emails,...phones].some(v=>fold(v).includes(term))||
      (phone&&phones.some(n=>digits(n).includes(phone))));
    count.textContent=contactRequest&&!saved.length?'':String(matches.length)+(cursor?'+':'');
    const rows=document.createDocumentFragment();
    for(const person of matches)rows.append(contactRow(person));
    if(contactRequest||contactError||!matches.length){
      const state=node('div','contact-state',contactError?'Contacts unavailable.':
        contactRequest?'Loading contacts…':saved.length?'No matching contacts.':'No saved contacts.');
      if(contactError)state.append(button('Retry',loadContacts));
      rows.append(state);
    }
    if(cursor&&!contactError&&!contactRequest)rows.append(button('Load more contacts',loadContacts,'contact-more'));
    list.replaceChildren(rows);
  }
  async function loadContacts(){
    if(contactRequest||cursor===null||!permitted())return;
    const request=contactRequest=new AbortController();
    contactError=false;
    showContacts();
    try{
      // Finish a normal address book in the background. Bound large books per interaction.
      const seen=new Set();
      do{
        seen.add(cursor);
        const page=await window.jupiter.contacts(cursor,request.signal);
        if(request.signal.aborted||!permitted())return;
        if(!Array.isArray(page.contacts)||seen.has(page.next||null))throw Error();
        saved.push(...page.contacts);
        cursor=page.next||null;
      }while(cursor&&seen.size<10);
    }catch{
      if(!request.signal.aborted)contactError=true;
    }finally{
      if(request===contactRequest){
        contactRequest=null;
        showContacts();
      }
    }
  }
  function clearContacts(){
    contactRequest?.abort();contactRequest=null;
    saved=[];cursor='';contactError=false;
    list.replaceChildren();
    count.textContent=search.value='';
  }
  async function unreadFrom(value){
    const action={kind:'filter',key:'from',value};
    if(!tool.open)return command(action);
    toolRequest?.abort();
    const request=toolRequest=new AbortController();
    const note=content.querySelector('.mail-tool-note');
    note.textContent='Checking unread mail…';
    try{
      await run(action,request.signal);
      if(toolRequest===request)stopTool();
    }catch{
      if(toolRequest===request)note.textContent='Couldn’t check Gmail. Select Unread mail to retry.';
    }
  }
  function openContacts(){
    openTool('Contacts');
    const note=node('div','mail-tool-note');
    note.setAttribute('role','status');
    content.append(contacts,note);
    search.focus({preventScroll:true});
    if(!saved.length)loadContacts();
  }
  el('contacts-open').onclick=el('contacts-expand').onclick=openContacts;
  search.oninput=()=>{list.scrollTop=0;showContacts();};
  new ResizeObserver(()=>{
    const inline=slot.clientWidth>=190&&slot.clientHeight>=112;
    center.classList.toggle('contacts-inline',inline);
    if(inline&&view&&!center.hidden&&!saved.length&&!contactError)loadContacts();
  }).observe(slot);

  function stopTool(){
    toolRequest?.abort();toolRequest=null;
    if(tool.open)tool.close();
    if(content.contains(contacts)){
      slot.append(contacts);
      if(!view||center.hidden)clearContacts();
    }
    content.replaceChildren();
    el('mail-tool-title').textContent='';
  }
  function clear(){
    clearTimeout(timer);
    pending?.abort();pending=null;
    stopTool();
    clearContacts();
    turn=null;wheelPixels=0;
    document.body.removeEventListener('wheel',wheel);
    view=null;expanded=null;failures=0;drafts.clear();
    picker.hidden=true;picker.replaceChildren();picker.removeAttribute('title');
    center.hidden=restore.hidden=true;
    center.removeAttribute('aria-busy');
    for(const item of [panes,queue,restore,status,el('mail-agenda'),el('mail-filters'),el('mail-count'),el('mail-index'),el('mail-matches')])item.replaceChildren();
    center.classList.remove('split','maximized');
  }
  function gather(){
    if(!view)return;
    clearTimeout(timer);
    pending?.abort();pending=null;
    center.removeAttribute('aria-busy');
    stopTool();
    clearContacts();
    if(turn){turn=null;render();}
    wheelPixels=0;
    center.hidden=true;
    restore.textContent='Show email · '+ids(view).length;
    restore.hidden=false;
    restore.focus({preventScroll:true});
  }
  function schedule(){
    clearTimeout(timer);
    if(!view||center.hidden||pending||!permitted())return;
    const poll=setting.checked&&view.all&&view.pages.length===1&&navigator.onLine;
    const due=Math.min(...view.snoozed.values());
    const delay=Math.min(poll?60000*2**failures:Infinity,Math.max(50,due-Date.now()));
    if(!Number.isFinite(delay))return;
    timer=setTimeout(()=>{
      if(!active()||!el('desktop-voice-menu').hidden||window.desktopVoice?.isAsking()){
        timer=setTimeout(schedule,2000);return;
      }
      if(due<=Date.now())command({kind:'wake'});
      else if(poll)command({kind:'refresh'});
    },delay);
  }
  // Publish a new view only after every read succeeds and the original
  // owner, profile, page and question are still active.
  async function change(job,signal,passive=false){
    signal?.throwIfAborted();
    if(!permitted())throw Error('Choose the Workspace profile to read Gmail.');
    pending?.abort();
    clearTimeout(timer);
    const request=pending=new AbortController();
    const abort=()=>request.abort();
    signal?.addEventListener('abort',abort,{once:true});
    center.setAttribute('aria-busy','true');
    try{
      const result=await job(request.signal);
      if(pending!==request||request.signal.aborted||!permitted())return;
      failures=0;
      if(!result)return;
      const old=view;
      view=result;
      if(!old||key(old.current)!==key(view.current))expanded=null;
      center.hidden=false;restore.hidden=true;
      if(!old)document.body.addEventListener('wheel',wheel,{passive:false});
      render();
    }catch(error){
      if(request.signal.aborted||pending!==request)return;
      if(!passive)throw error;
      failures=Math.min(3,failures+1);
      status.textContent='Couldn’t refresh. Showing the last check.';
    }finally{
      signal?.removeEventListener('abort',abort);
      if(pending===request){
        pending=null;center.removeAttribute('aria-busy');schedule();
      }
    }
  }
  function copy(v){
    return {...v,headers:new Map(v.headers),snoozed:new Map(v.snoozed),history:[...v.history]};
  }
  async function openResults(group,agenda,signal,live){
    return change(async token=>{
      const v=initial();
      v.all=false;v.unread=group.query==='is:unread';v.live=live;v.agenda=agenda;
      group.items.slice(0,5).forEach((line,i)=>{
        const item=group.headers?.[i]||headerOnly(line);
        const id=item.id||'local:'+i;
        if(v.headers.has(id))return;
        v.ids.push(id);
        v.headers.set(id,{...item,id,limited:!item.id});
      });
      await select(v,v.ids[0],token);
      return v;
    },signal);
  }
  function editFilters(v,action){
    const {key,value}=action,filters={...v.filters};
    if(action.kind==='clear'){
      if(key==='hide'&&filters.hide?.length>1)filters.hide=filters.hide.filter(item=>item!==value);
      else delete filters[key];
    }else{
      filters[key]=key==='hide'?[...new Set([...(filters.hide||[]),value])]:value;
      if(key==='category'&&filters.hide){
        filters.hide=filters.hide.filter(item=>item!==value);
        if(!filters.hide.length)delete filters.hide;
      }
      if(key==='hide'&&filters.category===value)delete filters.category;
      if(key==='from'&&filters.exclude===value)delete filters.exclude;
      if(key==='exclude'&&filters.from===value)delete filters.from;
    }
    return filters;
  }
  async function preparedPage(v,signal,reuse){
    const prior=v.ready;
    if(prior&&reuse&&Date.now()-prior.checked<60000)return prior;
    const page=await window.jupiter.unreadList({},'',signal,prior?.revision||0);
    signal.throwIfAborted();
    if(prior&&page.unchanged&&page.revision===prior.revision){
      v.ready={...prior,checked:page.checked};
      return v.ready;
    }
    v.ready=null;
    if(Array.isArray(page.prepared)&&page.revision){
      v.ready={ids:page.ids,rows:new Map(page.prepared.map(m=>[m.id,m])),next:page.next,
        checked:page.checked,revision:page.revision};
    }
    if(v.ready?.revision!==prior?.revision){
      v.headers.clear();
      if(v.pin)v.pin=v.ready?.rows.get(key(v.pin))||null;
    }
    return page;
  }

  async function updateList(v,action,signal){
    const {kind}=action;
    let filters=v.filters,pages=[''];
    if(kind==='filter'||kind==='clear')filters=editFilters(v,action);
    if(kind==='undo'){
      if(!v.history.length)throw Error('There’s no earlier filter.');
      filters=v.history.pop();
    }
    if(kind==='all'){filters={};v.history=[];}
    if(kind==='next'){
      if(!v.next)throw Error('This is the last page.');
      pages=[...v.pages,v.next];
    }
    if(kind==='prev'){
      if(v.pages.length<2)throw Error('This is the first page.');
      pages=v.pages.slice(0,-1);
    }
    const {bucket,...gmail}=filters;
    const plain=!Object.keys(gmail).length&&pages.length===1;
    const previous=v.ready?.revision;
    const reuse=['filter','clear','undo'].includes(kind);
    let data;
    if(plain)data=await preparedPage(v,signal,reuse);
    else{
      if(pages.length>1)v.ready=null;
      else if(bucket)await preparedPage(v,signal,reuse);
      else if(v.ready&&Date.now()-v.ready.checked>180000)v.ready=null;
      data=await window.jupiter.unreadList(gmail,pages.at(-1),signal);
    }
    if(bucket&&!v.ready)throw Error('Sorting is unavailable. Ask for all unread emails.');
    signal.throwIfAborted();
    if(!Array.isArray(data.ids))throw Error('Unread mail is unavailable.');
    if(action.highlight){
      v.light={action:{...action,highlight:false},matches:new Set(data.ids),more:!!data.next};
      return v;
    }
    if((kind==='filter'||kind==='clear')&&JSON.stringify(filters)!==JSON.stringify(v.filters)){
      v.history.push(v.filters);
      if(v.history.length>24)v.history.shift();
    }
    const unchanged=kind==='refresh'&&previous===v.ready?.revision&&data.ids.length===v.ids.length&&data.ids.every((id,i)=>id===v.ids[i])&&v.next===(data.next||'');
    if(unchanged)return v;
    v.ids=[...new Set(data.ids)];v.pages=pages;v.filters=filters;v.next=bucket?'':data.next||'';
    v.light=null;v.agenda=null;v.all=true;v.live=false;v.unread=true;
    const preserve=kind==='refresh';
    if(!preserve){v.current=v.pin=null;v.headers.clear();}
    const target=preserve?key(v.current):null;
    if(previous!==v.ready?.revision)v.current=null;
    await select(v,target,signal);
    return v;
  }

  async function navigate(v,value,signal){
    const current=key(v.current);
    if(!current)throw Error('No message selected.');
    if(value==='pin'){v.pin=v.current;return v;}
    if(value==='single'){v.pin=null;await select(v,current,signal);return v;}
    if(value==='split'&&split(v))return v;
    const moveBack=value==='back'||value==='pin-previous';
    if(['pin-next','pin-previous','split'].includes(value))v.pin=v.current;
    const next=neighbors(v,current,moveBack?-1:1)[0];
    if(!next)throw Error('There’s no other email in this selection.');
    await select(v,next,signal,false,moveBack?-1:1);
    return v;
  }

  // Keep the last confirmed view until a roll settles. A fast series of
  // notches can use the visible headers without requesting skipped bodies.
  let turn=null,wheelPixels=0,wheelTime=0;
  function browse(target,step){
    const trip={id:target};
    turn=trip;
    trip.done=change(async signal=>{
      if(target===key(view.current))return view;
      const header=view.headers.get(target);
      if(!view.ready?.rows.has(target)&&!header?.limited&&!view.live){
        const preview=header||{id:target,name:'Email '+(ids(view).indexOf(target)+1),subject:'Opening email…'};
        render({...preview,loading:true,step});
        await new Promise(resolve=>{
          const settle=setTimeout(resolve,125);
          signal.addEventListener('abort',()=>{clearTimeout(settle);resolve();},{once:true});
        });
        signal.throwIfAborted();
      }
      const next=copy(view);
      await select(next,target,signal,false,step);
      return next;
    }).catch(error=>{
      trip.failed=true;
      if(turn!==trip||!view)return;
      render();
      report(error);
    }).finally(()=>{if(turn===trip)turn=null;});
  }
  function wheelSteps(event){
    const delta=event.deltaY,amount=Math.abs(delta);
    const now=performance.now();
    if(now-wheelTime>180||Math.sign(wheelPixels)!==Math.sign(delta))wheelPixels=0;
    wheelTime=now;
    // Firefox can report lines or pages. Most mouse wheels report 100–120
    // pixels per notch. Accumulate small trackpad movements into steps.
    if(event.deltaMode!==0||amount>=60){
      wheelPixels=0;
      const unit=event.deltaMode===1?3:event.deltaMode===2?1:110;
      return Math.sign(delta)*Math.min(8,Math.max(1,Math.round(amount/unit)));
    }
    wheelPixels+=delta;
    const steps=Math.trunc(wheelPixels/72);
    wheelPixels-=steps*72;
    return steps;
  }
  function wheel(event){
    if(!active()||!view.current||!permitted()||expanded||event.defaultPrevented||
       (event.target!==document.body&&!event.target.closest('#overview-page,#mail-center'))||
       event.ctrlKey||event.metaKey||event.altKey||!el('desktop-voice-menu').hidden||
       window.desktopVoice?.isAsking()||event.target.closest('input,textarea,select,[contenteditable],.mail-facets,#mail-agenda,#mail-contacts'))return;
    if(event.shiftKey){
      const body=event.target.closest('.mail-reader')?.querySelector('.mail-copy')||panes.querySelector('.current .mail-copy');
      if(body){
        event.preventDefault();
        const unit=event.deltaMode===1?20:event.deltaMode===2?body.clientHeight:1;
        body.scrollTop+=(event.deltaY||event.deltaX)*unit;
      }
      return;
    }
    if(!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
    const current=turn?.id||key(view.current);
    const step=Math.sign(event.deltaY),others=neighbors(view,current,step);
    if(!others.length)return;
    event.preventDefault();
    if(pending&&!turn)return;
    const steps=Math.abs(wheelSteps(event));
    if(!steps)return;
    const cycle=current===key(view.pin)?others:[...others,current];
    const target=cycle[(steps-1)%cycle.length];
    if(target!==current)browse(target,step);
  }

  async function run(action,signal){
    signal?.throwIfAborted();
    if(action.kind==='contacts'){
      if(!permitted())throw Error('Sign in with your Workspace profile to see contacts.');
      openContacts();return;
    }
    if(action.kind==='dismiss'){clear();return;}
    if(action.kind==='gather'){gather();return;}
    if(turn){
      const selection=turn;
      await selection.done;
      signal?.throwIfAborted();
      if(selection.failed||!view||center.hidden||turn)return;
    }
    if(action.kind==='navigate'&&['up','down'].includes(action.value)){
      const box=panes.querySelector(expanded?'.mail-reader:not([hidden]) .mail-copy':'.current .mail-copy');
      box?.scrollBy({top:box.clientHeight*.82*(action.value==='up'?-1:1)});return;
    }
    if(action.kind==='sender'){
      const sender=view?.current?.email||view?.current?.name;
      if(!sender)throw Error('Open an email first to choose its sender.');
      action={kind:'filter',key:action.exclude?'exclude':'from',value:sender,highlight:action.highlight};
    }
    if(action.kind==='keep'){
      if(!view?.light)throw Error('First try “Light up important emails”.');
      action=view.light.action;
    }
    return change(async token=>{
      const v=view?copy(view):initial();
      const {kind,value}=action;
      if(kind==='navigate'){
        if(action.beside&&!v.pin)v.pin=v.current;
        return navigate(v,value,token);
      }
      if(kind==='go'){
        if(!v.ids.includes(value))return;
        await select(v,value,token,true);return v;
      }
      if(kind==='unlight'||(kind==='undo'&&v.light)){v.light=null;return v;}
      if(kind==='snooze'||kind==='unsnooze'||kind==='wake'){
        if(kind==='snooze')v.snoozed.set(value,Date.now()+600000);
        if(kind==='unsnooze')v.snoozed.clear();
        for(const [id,until] of v.snoozed)if(until<=Date.now())v.snoozed.delete(id);
        const target=kind==='snooze'&&key(v.current)===value?neighbors(view,value)[0]:key(v.current);
        await select(v,target,token);return v;
      }
      if(!view&&action.highlight)await updateList(v,{kind:'all'},token);
      return updateList(v,action,token);
    },signal,action.kind==='refresh');
  }
  function report(error){
    if(view)status.textContent=error.name==='TypeError'?'Couldn’t reach Studio. Try again.':error.message;
  }
  function command(action){
    run(action).catch(report);
  }

  function stamp(ms){
    if(!ms)return '';
    const date=new Date(Number(ms));
    if(!Number.isFinite(date.getTime()))return '';
    const today=date.toDateString()===new Date().toDateString();
    return date.toLocaleString(undefined,today?{hour:'numeric',minute:'2-digit'}:{month:'short',day:'numeric'});
  }
  const sender=msg=>msg.name||msg.email||'Unknown sender';
  const subject=msg=>msg.subject||'(No subject)';
  function reader(msg,isCurrent){
    const panel=el('mail-reader').content.firstElementChild.cloneNode(true);
    const find=selector=>panel.querySelector(selector);
    panel.classList.toggle('current',isCurrent);
    const pinned=msg.id===key(view.pin);
    panel.classList.toggle('pinned',pinned);
    panel.classList.toggle('lit',!!view.light?.matches.has(msg.id));
    panel.setAttribute('aria-label',(pinned?'Pinned email':'Current email')+' from '+sender(msg));
    for(const item of panel.querySelectorAll('[data-icon]'))item.prepend(icon(item.dataset.icon));
    const initials=sender(msg).split(/\s+/).slice(0,2).map(s=>[...s][0]).join('').toUpperCase();
    find('.mail-avatar').textContent=initials;
    find('strong').textContent=msg.name||'Unknown sender';
    find('.mail-from span').textContent=msg.email||'Address unavailable';
    for(const field of panel.querySelectorAll('.mail-from>*'))field.title=field.textContent;
    if(pinned){
      find('.mail-from').append(node('span','mail-compact-subject',subject(msg)));
      panel.onclick=e=>{
        if(!isCurrent&&!expanded&&matchMedia('(max-width:760px)').matches&&!e.target.closest('button')){
          expanded=msg.id;expand();
        }
      };
    }
    find('time').textContent=stamp(msg.at);
    if(msg.at)find('time').title=new Date(Number(msg.at)).toLocaleString();
    find('h3').textContent=subject(msg);
    const badge=find('.mail-important');
    badge.hidden=!msg.important&&!msg.bucket;
    if(msg.bucket){
      badge.textContent=buckets[msg.bucket];
      badge.dataset.bucket=msg.bucket;
      if(msg.brief)badge.title=msg.brief;
    }
    const body=find('.mail-body');
    if(msg.loading){
      panel.dataset.turn=msg.step>0?'forward':'back';
      if(msg.email)body.textContent='Opening email…';
      else find('.mail-from span').textContent='';
      for(const control of panel.querySelectorAll('button'))control.disabled=true;
    }else if(msg.limited)body.textContent='Only the header is available from this connector.';
    else if(msg.text===undefined)body.append(button('Read email',()=>command({kind:'go',value:msg.id})));
    else if(msg.text){
      for(const paragraph of msg.text.split(/\n(?:[ \t]*\n)+/))body.append(node('p','',paragraph));
    }else body.textContent='No readable text in this email.';
    find('.mail-partial').hidden=!msg.partial;
    for(const name of msg.files||[]){
      const file=node('span','mail-file');
      file.append(icon('file'),node('span','',name));
      file.title='Attachment · '+name;
      find('.mail-files').append(file);
    }
    const pin=find('.mail-pin');
    pin.setAttribute('aria-pressed',String(pinned));
    label(pin,pinned?'Unpin email':'Pin email');
    pin.onclick=()=>command({kind:'navigate',value:pinned?'single':'pin'});
    find('.mail-expand').onclick=()=>{expanded=expanded===msg.id?null:msg.id;expand();};
    find('.mail-draft').onclick=()=>draft(msg);
    find('.mail-calendar').onclick=calendar;
    find('.mail-snooze').onclick=()=>command({kind:'snooze',value:msg.id});
    return panel;
  }

  function expand(){
    center.classList.toggle('maximized',!!expanded);
    for(const panel of panes.querySelectorAll('.mail-reader')){
      const id=key(panel.message);
      panel.hidden=!!expanded&&expanded!==id;
      const toggle=panel.querySelector('.mail-expand');
      label(toggle,expanded?'Restore email size':'Expand email');
      toggle.replaceChildren(icon(expanded?'shrink':'expand'));
    }
  }

  function showPanes(message){
    if(!message){
      const empty=node('div','mail-empty');
      empty.append(node('h3','',view.snoozed.size?'All messages set aside':Object.keys(view.filters).length?'No unread messages match':'No unread messages'));
      if(view.history.length)empty.append(button('Undo filter',()=>command({kind:'undo'})));
      panes.replaceChildren(empty);return;
    }
    const focusPin=panes.contains(document.activeElement)&&document.activeElement.classList.contains('mail-pin');
    const previous=[...panes.children];
    const visible=split(view,message)?[view.pin,message]:[message];
    const next=visible.map((msg,i)=>{
      const current=msg===message;
      const pinned=msg===view.pin;
      const existing=previous.find(p=>p.message===msg&&p.classList.contains('current')===current&&
        p.classList.contains('pinned')===pinned);
      const panel=existing||reader(msg,current);
      panel.message=msg;
      panel.classList.toggle('lit',!!view.light?.matches.has(msg.id));
      if(!existing){
        const prior=previous.find(p=>p.message?.id===msg.id);
        if(prior?.message?.loading&&!msg.loading)panel.classList.add('mail-arrived');
        const offset=prior?.querySelector('.mail-copy').scrollTop||0;
        panes.insertBefore(panel,panes.children[i]||null);
        panel.querySelector('.mail-copy').scrollTop=offset;
      }
      return panel;
    });
    for(const item of previous)if(!next.includes(item))item.remove();
    if(!visible.some(msg=>msg.id===expanded))expanded=null;
    expand();
    if(focusPin)panes.querySelector('.current .mail-pin').focus({preventScroll:true});
  }
  function facets(){
    const {filters}=view;
    const tags=el('mail-filters');
    const labels={today:'Today',yesterday:'Yesterday',week:'This week','7d':'Last 7 days','10d':'Last 10 days','30d':'Last 30 days'};
    tags.replaceChildren();
    function tag(key,value,label){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label+' ×';
      button.setAttribute('aria-label','Clear '+label);
      button.onclick=()=>command({kind:'clear',key,value});
      tags.append(button);
    }
    for(const [key,value] of Object.entries(filters)){
      if(key==='bucket')tag(key,value,buckets[value]);
      else if(key==='hide')value.forEach(category=>tag(key,category,'No '+category));
      else tag(key,value,key==='during'?labels[value]:key==='from'?'From '+value:
        key==='exclude'?'Except '+value:key==='subject'?'Subject: '+value:
        key==='category'?value[0].toUpperCase()+value.slice(1):key[0].toUpperCase()+key.slice(1));
    }

    el('mail-undo').hidden=!view.history.length;
    el('mail-reset').hidden=!tags.childElementCount;
    el('mail-prev-page').hidden=view.pages.length===1;
    el('mail-next-page').hidden=!view.next;
    const matches=view.light?view.ids.filter(id=>view.light.matches.has(id)):[];
    el('mail-matches').hidden=el('mail-unlight').hidden=!view.light;
    el('mail-matches').textContent=matches.length+' lit'+(view.light?.more?' · first 500 matches':'');
    el('mail-keep').hidden=!matches.length;
    const wake=el('mail-unsnooze');
    wake.hidden=!view.snoozed.size;
    wake.textContent='Restore '+view.snoozed.size+' snoozed here';
    el('mail-pages').hidden=view.pages.length===1&&!view.next;
  }
  function render(message=view.current){
    const available=ids(view),current=key(message),count=available.length;
    const others=neighbors(view,current);
    const separate=!!split(view,message);
    center.classList.toggle('split',separate);
    center.classList.toggle('highlighting',!!view.light);
    picker.hidden=!view.ready;
    if(view.ready){
      const counts={};
      for(const id of view.ids){
        const group=view.ready.rows.get(id)?.bucket;
        if(group&&!view.snoozed.has(id))counts[group]=(counts[group]||0)+1;
      }
      const total=view.ids.filter(id=>!view.snoozed.has(id)).length;
      picker.replaceChildren(new Option('All unread · '+total,''),...Object.entries(buckets)
        .map(([value,text])=>new Option(text+' · '+(counts[value]||0),value)));
      picker.value=view.filters.bucket||'';
      picker.title='Filter by priority · Checked '+stamp(view.ready.checked);
    }
    el('mail-count').textContent=count+(view.next?'+':'')+(view.unread?' unread':count===1?' email':' emails');
    const layout=el('mail-split'),action=separate?'Single view':'Split view';
    layout.replaceChildren(icon(separate?'single':'split'),node('span','',action));
    layout.disabled=count<2;
    label(layout,action);
    facets();
    showPanes(message);
    queue.replaceChildren();
    for(const id of others.slice(0,3)){
      const msg=key(view.current)===id?view.current:view.ready?.rows.get(id)||view.headers.get(id);
      if(!msg){
        // Keep the cycle controls still while uncached previews arrive.
        if(message.loading){
          const slot=node('button','mail-peek waiting');
          slot.disabled=true;
          slot.setAttribute('aria-hidden','true');
          slot.append(node('strong'),node('time'),node('span'));
          queue.append(slot);
        }
        continue;
      }
      const item=button('',()=>command({kind:'go',value:id}),'mail-peek');
      item.classList.toggle('unread',!!msg.unread);
      item.classList.toggle('lit',!!view.light?.matches.has(id));
      item.append(node('strong','',sender(msg)),node('time','',stamp(msg.at)),node('span','',subject(msg)));
      item.title=sender(msg)+' · '+subject(msg)+(msg.brief?'\n'+msg.brief:'');
      queue.append(item);
    }
    el('mail-back').disabled=el('mail-next').disabled=!others.length;
    const number=n=>String(n).padStart(2,'0');
    el('mail-index').textContent=number(available.indexOf(current)+1)+' / '+number(count);
    el('mail-rail').hidden=!count&&!view.next&&view.pages.length===1&&!view.agenda;
    const agenda=el('mail-agenda');
    agenda.hidden=!view.agenda;
    agenda.replaceChildren();
    if(view.agenda){
      const group=view.agenda;
      agenda.append(node('strong','','Calendar · '+periodName(group.query)));
      agendaRows(agenda,group);
    }
    status.textContent=view.snoozed.size?'Snoozed here for 10 minutes. Gmail stays unchanged.':
      !count&&!view.history.length?'Say “Show my top five emails” to include read mail.':
      view.pin&&!separate?(count>1?'Pinned. Say “Next email” to open one beside it.':'Pinned. No other messages in this selection.'):'';
  }

  function openTool(title){
    stopTool();
    el('mail-tool-title').textContent=title;
    tool.showModal();
  }
  function draft(msg){
    openTool('Draft reply');
    const text=node('textarea');
    text.value=drafts.get(msg.id)||'';
    text.maxLength=10000;
    text.placeholder='Write a reply…';
    text.setAttribute('aria-label','Reply text');
    text.spellcheck=false;
    text.autocomplete='off';
    text.oninput=()=>{if(text.value)drafts.set(msg.id,text.value);else drafts.delete(msg.id);};
    const help=node('p','mail-tool-note','Local draft only. Copy it before closing email or leaving this tab.');
    help.setAttribute('role','status');
    const copyText=button('Copy draft',async()=>{
      if(!text.value){text.focus();return;}
      try{await navigator.clipboard.writeText(text.value);help.textContent='Draft copied. Nothing sent.';}
      catch{text.select();help.textContent='Copy the selected text with your keyboard.';}
    });
    content.append(node('strong','',msg.email||sender(msg)),node('p','',subject(msg)),text,help,copyText);
    text.focus();
  }
  const periodName=query=>query==='tomorrow'?'Tomorrow':query==='week'?'Next 7 days':'Today';
  function agendaRows(target,group){
    if(group.error||!group.items?.length)target.append(node('p','',group.error||'No events in this range.'));
    else for(const row of group.items)target.append(node('p','',row));
  }
  function calendar(){
    openTool('Check calendar');
    const choices=node('div','mail-periods'),list=node('div','mail-times');
    list.setAttribute('aria-live','polite');
    async function show(query){
      toolRequest?.abort();
      const request=toolRequest=new AbortController();
      list.textContent='Checking calendar…';
      for(const item of choices.children)item.setAttribute('aria-pressed',String(item.textContent===periodName(query)));
      try{
        await window.jupiter.read({service:'calendar',query},request.signal,group=>{
          if(toolRequest!==request||!tool.open)return;
          list.replaceChildren();
          agendaRows(list,group);
        });
      }catch{if(toolRequest===request)list.textContent='Couldn’t check your calendar.';}
    }
    for(const query of ['today','tomorrow','week'])choices.append(button(periodName(query),()=>show(query)));
    content.append(choices,list,node('small','mail-tool-note','Primary calendar · Jupiter local time'));
    show('today');
  }
  tool.querySelector('button').onclick=stopTool;
  tool.addEventListener('cancel',event=>{event.preventDefault();stopTool();});
  el('mail-gather').onclick=gather;
  el('mail-close').onclick=()=>{clear();el('desktop-voice').focus({preventScroll:true});};
  restore.onclick=()=>{if(view&&permitted()){center.hidden=false;restore.hidden=true;el('mail-gather').focus();schedule();}};
  for(const [id,kind] of [['undo','undo'],['reset','all'],['prev-page','prev'],['next-page','next'],
      ['keep','keep'],['unlight','unlight'],['unsnooze','unsnooze']]){
    el('mail-'+id).onclick=()=>command({kind});
  }
  el('mail-split').onclick=()=>command({kind:'navigate',value:split(view)?'single':'split'});
  el('mail-next').onclick=()=>command({kind:'navigate',value:'forward'});
  el('mail-back').onclick=()=>command({kind:'navigate',value:'back'});
  document.addEventListener('keydown',event=>{
    if(!active()||!el('desktop-voice-menu').hidden||window.desktopVoice?.isAsking()||
       event.altKey||event.metaKey||event.ctrlKey||event.target.closest('#mail-contacts,input,textarea,select,[contenteditable]'))return;
    if(event.key==='Escape'){
      if(expanded){expanded=null;expand();}
      else if(view.light)command({kind:'unlight'});
      else el('mail-close').click();
    }else if(event.key==='ArrowRight')el('mail-next').click();
    else if(event.key==='ArrowLeft')el('mail-back').click();
    else return;
    event.preventDefault();event.stopImmediatePropagation();
  },true);

  picker.onchange=()=>command(picker.value?{kind:'filter',key:'bucket',value:picker.value}:
    {kind:'clear',key:'bucket'});
  setting.onchange=()=>{
    try{localStorage.setItem(pref,setting.checked?'on':'off');}catch{}
    schedule();
  };
  window.addEventListener('storage',e=>{if(e.key===pref){setting.checked=e.newValue!=='off';schedule();}});
  for(const event of ['workspace-page','studio-profile'])window.addEventListener(event,clear);
  window.addEventListener('studio-session',event=>{if(!event.detail?.signedIn)clear();});
  window.addEventListener('pagehide',()=>{shown=false;clear();});
  window.addEventListener('pageshow',()=>{shown=true;});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  window.addEventListener('offline',()=>{if(view)status.textContent='Offline. Showing the last check.';schedule();});
  window.addEventListener('online',()=>{if(active()&&setting.checked&&view.all&&view.pages.length===1&&!pending)command({kind:'refresh'});});
  return {clear,run,openResults,get active(){return active();}};
})();
