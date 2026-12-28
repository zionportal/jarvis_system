// One laptop owns focus. Receivers get inert reading views, never a copy of the app.
window.studioScreens=(()=>{
  'use strict';
  const el=id=>document.getElementById(id),links=window.StudioScreenLinks,content=window.StudioScreenContent;
  const panel=el('studio-screens'),info=el('screens-details'),hint=el('screens-feedback');
  const prompt=el('screens-prompt'),badge=el('screens-status'),notice=el('screens-note');
  const reader=el('screens-return'),sheet=reader.firstElementChild;
  const park=el('screens-park');
  const lights=el('screen-lights'),tower=el('screens-tower');
  const routes=el('screens-routes');
  const zones=['tv','tablet'],name={tv:'TV',tablet:'Tablet',laptop:'Laptop'};
  const labels={radar:'Market Radar',day:'Today',mail:'Inbox headers',email:'Focused email',contacts:'Contacts',
    calendar:'Calendar',cabinet:'Cabinet',campaign:'Campaign',income:'Income',study:'Bible Study',
    research:'Research',audio:'Audio library'};
  const paired=()=>zones.map(links.get).filter(links.usable);
  const remembered=dest=>!!(links.desktop&&dest.home&&links.home(dest.zone)?.saved);
  // Bind an explicit instruction before opening a project or fetching a view.
  // A late arrival, replacement or reloaded reader waits for another command.
  const recipients=()=>paired().map(dest=>({dest,resetAt:dest.resetAt,direct:remembered(dest)}));
  const currentRecipient=entry=>entry&&links.get(entry.dest.zone)===entry.dest&&
    entry.resetAt===entry.dest.resetAt&&links.usable(entry.dest);
  const connected=()=>paired().length>0;
  let zone='tv',pending,parked,returned,expiry,toastTimer,refresh,busy=false;
  // A grant belongs to an open campaign and these exact links. A replacement
  // view, even another campaign on the same receiver, is never ours to clear.
  const spreads=new Map();
  let openingSpread,sendingSpread,changeTimer;
  function owns(dest,item){
    return spreads.get(dest)===item&&links.get(dest.zone)===dest&&
      (dest.frame===item.frame||!!item.next&&dest.frame===item.next);
  }
  const following=z=>spreads.get(links.get(z))?.live;
  const frameFor=(board,dest)=>dest.zone==='tv'?board.top:board.right;
  // Only a matching pair of acknowledged snapshots frees the editor's rails.
  // A dropped connection, replacement or Gather restores the local modules.
  let sharedKey,editorFirst=false;
  function syncBoard(){
    for(const [dest,item] of spreads){
      if(!owns(dest,item))spreads.delete(dest);
      else if(!links.usable(dest))item.live=false;
    }
    if(sharedKey&&!zones.every(z=>{
      const dest=links.get(z), record=spreads.get(dest);
      return record?.live&&record.key===sharedKey;
    }))sharedKey=null;
    const toggle=document.querySelector('#cabinet-page .cb-focus');
    const available=!!(toggle&&sharedKey&&window.studioCabinet?.displayKey===sharedKey);
    const focused=available&&editorFirst;
    document.body.classList.toggle('sc-production',focused);
    if(toggle){
      toggle.hidden=!available;
      const label=focused?'Full board':'Focus editor';
      if(toggle.ariaLabel!==label){
        toggle.title=toggle.ariaLabel=label;
        toggle.querySelector('span').textContent=label;
      }
    }
    return available;
  }
  const terms={ready:'Ready',available:'Pair now',elsewhere:'In use elsewhere',quiet:'Signal lost',
    offline:'No signal',unknown:'Unverified',checking:'Checking',starting:'Opening',code:'Pairing',
    verify:'Verify',approving:'Confirming',waiting:'Waiting',connecting:'Connecting'};
  const shade=state=>state==='ready'?'ready':state==='offline'?'offline':
    ['unknown','checking'].includes(state)?'unknown':'attention';
  const describe=(z,state)=>state==='available'&&links.home(z)?.phrase?'Match words':
    state==='available'&&links.home(z)?.saved?(links.isPaused(z)?'Paused':'Remembered'):terms[state];
  function updateLights(){
    const enabled=links.desktop&&window.studioSession.signedIn;
    lights.hidden=!enabled;
    const up=links.status('jupiter');
    if(enabled)for(const b of lights.children){
      const z=b.dataset.light;
      if(z==='laptop'){
        b.dataset.state='ready';
        b.title=b.ariaLabel='Laptop · Dock, voice and text · Manage screens';
        continue;
      }
      const state=links.status(z);
      b.dataset.state=shade(state);
      const title=z==='jupiter'?'Jupiter':z==='tv'?'TV above':'Tablet to the right';
      const live=state==='ready'&&following(z);
      b.toggleAttribute('data-following',!!live);
      b.title=b.ariaLabel=title+' · '+(z==='jupiter'&&state==='ready'?'Online':describe(z,state))+
        (live?' · Following campaign':'');
    }
    if(!panel.open)return;
    tower.hidden=!enabled;
    tower.dataset.state=shade(up);
    tower.textContent=up==='ready'?'Jupiter online':up==='checking'?'Checking Jupiter…':'Jupiter unavailable. Display status is unverified.';
    for(const b of panel.querySelectorAll('[data-zone]')){
      const z=b.dataset.zone,state=links.status(z);
      const label=!enabled&&!links.get(z)?'Not linked':describe(z,state);
      b.classList.toggle('online',state==='ready');
      b.dataset.state=shade(state);
      b.querySelector('.sc-state').textContent=label;
      b.title=label;
    }
  }
  function summary(){
    const lines=[links.status('jupiter')==='ready'?'Jupiter online.':'Jupiter unavailable.'];
    for(const z of zones){
      const state=links.status(z),home=links.home(z);
      const available=home?.phrase?'waiting for a word match. Say “Remember the '+name[z]+'”.':
        home?.saved?(links.isPaused(z)?'paused on this laptop':'remembered, waiting to reconnect'):'detected, ready to pair';
      const note={available,elsewhere:'in use by another window',offline:'not detected',
        ready:following(z)?'following this campaign':'connected',verify:'waiting for verification'}[state]||terms[state].toLowerCase();
      lines.push(name[z]+' '+note+(note.endsWith('.')?'':'.'));
    }
    return lines.join(' ');
  }

  function say(message){
    clearTimeout(toastTimer);
    if(panel.open){hint.textContent=message;return message;}
    notice.hidden=!message;notice.textContent=message;
    toastTimer=setTimeout(()=>{notice.hidden=true;notice.textContent='';},5700);
    return message;
  }
  function append(tag,text,cls){
    const node=document.createElement(tag);node.textContent=text||'';
    if(cls)node.className=cls;
    info.append(node);return node;
  }
  function button(text,key,primary=false){
    const b=append('button',text,primary?'sc-bright':'');
    b.type='button';b.dataset.sc=key;return b;
  }
  function qr(matrix){
    if(!Array.isArray(matrix)||matrix.length>96||!matrix.every(r=>typeof r==='string'&&r.length===matrix.length))return;
    const code=append('canvas');
    code.ariaLabel='Scan on your tablet to pair';
    code.width=code.height=matrix.length*6;
    const ctx=code.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,code.width,code.height);
    ctx.fillStyle='#00121e';
    matrix.forEach((row,y)=>[...row].forEach((bit,x)=>{if(bit==='1')ctx.fillRect(x*6,y*6,6,6);}));
  }
  function draw(){
    syncBoard();
    const ready=paired(),any=zones.some(links.get);
    badge.hidden=!any||links.desktop&&!parked;
    badge.lastElementChild.textContent=parked?'Return from '+name[parked.zone]:
      ready.map(l=>name[l.zone]).join(' · ')||'Pairing';
    badge.ariaLabel=parked?'Bring back from '+name[parked.zone]:'Manage screens';
    badge.title=badge.ariaLabel;
    park.hidden=!parked;
    park.replaceChildren();
    if(parked)for(const link of ready.filter(l=>l.frame)){
      const card=document.createElement('button');
      card.type='button';
      const direction=document.createElement('small'),label=document.createElement('strong'),back=document.createElement('span');
      direction.textContent=link.zone==='tv'?'↑   TV above':'Tablet right   →';
      label.textContent=labels[link.frame.kind];
      back.textContent='Bring back to laptop';
      card.append(direction,label,back);
      card.onclick=()=>run({action:'back',kind:'current',from:link.zone});
      park.append(card);
    }
    clearInterval(refresh);
    if(ready.some(l=>l.frame?.kind==='radar'))refresh=setInterval(rotate,4500);
    updateLights();
    if(!panel.open)return;
    for(const b of panel.querySelectorAll('[data-zone]')){
      b.setAttribute('aria-pressed',String(b.dataset.zone===zone));
    }
    panel.querySelector('[data-sc=end]').hidden=!any;
    const l=links.get(zone),tv=zone==='tv',home=links.home(zone);
    const forgetButton=()=>button('Forget '+name[zone],'forget').classList.add('sc-subtle');
    info.replaceChildren();
    append('small',tv?'Above   /   North':'Right   /   East');
    append('h3',tv?'Roku TV':'Samsung tablet');
    if(!l){
      if(links.desktop&&links.status(zone)==='elsewhere'){
        append('p','This display is connected in another window. Disconnect it there to use it here.');
        if(home?.saved)forgetButton();
        return;
      }
      if(home?.phrase&&home.tag){
        append('p','Compare these three words with your '+name[zone]+'. No code needed.');
        append('strong',home.phrase,'sc-phrase');
        append('p',home.temporary?'This screen can connect for this visit only.':
          'This screen reconnects blank. Expand, Show and Move share directly when it is ready.');
        const match=button(home.temporary?'Words match · Connect once':'Words match · Remember '+name[zone],'match',true);
        match.offer=home;
        button('Use a code instead','pair').classList.add('sc-subtle');
        if(tv)button('Open Windows TV window','local').classList.add('sc-subtle');
        return;
      }
      if(home?.saved){
        append('p',links.isPaused(zone)?'Automatic connection paused on this desk.':
          'Remembered. '+(tv?'Open AVA Display on your TV.':'Open Home on your tablet.'));
        if(links.isPaused(zone))button('Reconnect '+name[zone],'reconnect',true);
        button('Use a code instead','pair');
        if(tv)button('Open Windows TV window','local');
        forgetButton();
        return;
      }
      if(tv){
        append('p',links.status(zone)==='available'?'A TV display is waiting on your network. Pair it to verify the screen.':
          'Open Ava Display on your Roku and enter a code from this laptop.');
        button('Pair Roku TV','pair',true);
        const download=append('a','Download Roku app');
        download.href='/ava-roku.zip';download.download='ava-roku.zip';
        button('Open Windows TV window','local');
        append('p','For Windows, use Extend. Duplicate shows the entire laptop.');
      }else{
        append('p',links.status(zone)==='available'?'A tablet display is waiting on your network. Pair it to verify the screen.':
          'Choose Home in Ava Display on the tablet, or scan a code with the tablet camera.');
        button('Pair tablet','pair',true);
        const url=append('a',location.host+'/screen.html');
        url.href='/screen.html';url.target='_blank';url.rel='noopener';
      }
      return;
    }
    if(l.phase==='connecting'){
      append('p','Leave AVA open on your '+name[zone]+'. It will connect on its own and start blank.');
    }else if(l.phase==='starting'||l.phase==='approving'){
      append('p',l.phase==='starting'?'Preparing a private connection…':'Waiting for the display…');
    }else if(l.phase==='code'){
      if(!tv&&l.qr)qr(l.qr);
      append('strong',l.code.slice(0,4)+' '+l.code.slice(4),'sc-number');
      append('p',tv?'Enter this code on Ava Display within 3 minutes.':
        'Scan or enter this code at '+location.host+'/screen.html within 3 minutes.');
    }else if(l.phase==='verify'){
      if(l.local){
        append('p','Check that “TV above” appears on the TV by itself. Drag that window above the laptop if needed. Double-click it for full screen.');
        if(window.getScreenDetails)button('Place on extended display','place');
      }else{
        append('strong',l.verify,'sc-number');
        append('p','Continue only if these four digits match the ones on your '+(tv?'TV.':'tablet.'));
      }
      button(l.local?'Use this TV window':'Numbers match','approve',true);
    }else if(!links.usable(l)){
      append('p','Waiting for a fresh signal. Your work stays on this laptop.');
    }else{
      append('p',following(zone)?'Following the selected keyword and saved campaign changes.':
        l.frame?'Showing '+labels[l.frame.kind]+'.':remembered(l)?
          'Ready. Say “Expand” on a campaign or “Move this '+(tv?'up':'right')+'” to share directly.':
          'Connected. Say or type “Move this '+(tv?'up':'right')+'”.');
      if(links.desktop&&(document.body.classList.contains('sc-production')||content.campaignSpread?.()))button('Expand across screens','spread',true);
      if(content.capture()||returned)button('Move current view here','move',true);
      if(l.frame){
        button('Bring back to laptop','back',true);
        button('Clear display','clear');
      }
      if(!l.home){
        const label=append('label');
        const check=document.createElement('input');
        check.type='checkbox';check.checked=!!l.allow;
        check.onchange=()=>{l.allow=check.checked;};
        label.append(check,'Skip the sharing prompt on this display until disconnected');
      }
    }
    button(l.ready?'Disconnect':l.home?'Cancel connection':'Cancel pairing','disconnect');
    if(home?.saved)forgetButton();
  }
  async function open(which){
    if(!await window.studioSession.ready()){
      window.dotShowConversation?.();return say('Sign in on the laptop to connect a display.');
    }
    if(zones.includes(which))zone=which;
    cancel();hint.textContent='';notice.hidden=true;
    if(!panel.open)panel.showModal();
    draw();
    if(links.desktop)links.survey();
    panel.querySelector('[data-zone="'+zone+'"]').focus({preventScroll:true});
    return 'Screen settings opened.';
  }
  function cancel(){
    if(pending)scheduleCampaign();
    clearTimeout(expiry);pending=null;prompt.hidden=true;
    routes.hidden=true;routes.replaceChildren();
    prompt.querySelector('[data-sc=share]').textContent='Confirm sharing';
    prompt.ariaLabel='Review screen sharing';
    for(const node of prompt.querySelectorAll('h2,p,small'))node.textContent='';
  }
  async function reviewScreen(action,target){
    if(!links.desktop)return say('Use AI BOX on the laptop at home.');
    await links.survey();
    const offer=links.home(target),label=name[target];
    if(action==='reconnect'){
      if(links.get(target))return say(label+' already has a connection in progress.');
      if(!offer?.saved)return say('No remembered '+label+' found on this network.');
      await links.reconnect(target);
      return say('Waiting for '+label+'.');
    }
    const remember=action==='remember';
    if(remember&&!offer?.phrase)return say(offer?.saved?label+' is already remembered.':
      'Open '+(target==='tv'?'AVA Display on your TV':'Home on your tablet')+' and wait for three words.');
    if(!remember&&!offer?.saved)return say('No remembered '+label+' found on this network.');
    if(panel.open)panel.close();
    const confirm=remember?'Words match':'Confirm forget';
    pending={screenAction:action,target,tag:offer.tag};
    prompt.ariaLabel='Review display connection';
    prompt.querySelector('small').textContent=label+' · '+(remember?(offer.temporary?'Connect once':'Remember screen'):'Remove connection');
    prompt.querySelector('h2').textContent=remember?offer.phrase:'Forget '+label+'?';
    prompt.querySelector('p').textContent=remember?
      'Say “Words match” only if you see these words on your '+label+'. '+
        (offer.temporary?'This connection lasts one visit.':'It will reconnect at home with no view shared.'):
      'The saved connection will end. Say “Confirm forget” to remove it.';
    prompt.querySelector('[data-sc=share]').textContent=confirm;
    prompt.hidden=false;
    expiry=setTimeout(()=>{cancel();say('Connection request expired.');},45000);
    return remember?'Check the words on both screens.':'Confirm removing the saved connection.';
  }
  function closeReader(){
    returned=null;reader.hidden=true;window.StudioScreenView.clear(sheet);
    scheduleCampaign();
  }
  function unpark(){
    parked=null;document.body.classList.remove('sc-park');
    draw();
  }
  function resume(){
    cancel();if(parked)unpark();if(returned)closeReader();
  }
  function activeFrame(kind){
    if(returned)return kind==='current'||kind===returned.kind?returned:null;
    if(parked)return null;
    return content.capture(kind);
  }
  function remote(kind,from,except){
    const options=paired().filter(l=>l.frame&&l!==except&&(!from||from===l.zone)&&
      (kind==='current'||kind===l.frame.kind));
    if(options.length>1)throw Error('Which screen? Say “Bring back from the TV” or “Bring back from the tablet”.');
    return options[0];
  }

  async function reveal(kind,signal){
    // Open a named read-only source from an empty desk. Never replace an editor.
    if(window.workspacePage()!=='overview'||el('mail-center').hidden===false||
       document.querySelector('dialog[open]')||activeFrame('current'))return null;
    const request={calendar:'Check my calendar',mail:'Check my emails',contacts:'Show contacts'}[kind];
    if(request){
      await window.jupiter.desktopQuestion(request,signal,()=>{});
    }else if(kind==='radar'||kind==='day'||kind==='cabinet'||kind==='study'||kind==='income'||kind==='research'){
      const commands={day:'Show me my day',radar:'Open Market Radar',study:'Open Bible Study',income:'Show income ideas',research:'Open Research Desk'};
      window.desktopVoice.switchPage(()=>kind==='cabinet'?window.workspaceNavigate('cabinet'):
        window.studioCabinet.campaignCommand(commands[kind]));
    }else if(kind==='audio')window.desktopVoice.switchPage(()=>window.workspaceNavigate('studio'));
    else return null;
    const until=Date.now()+12000;
    do{
      signal.throwIfAborted();
      const frame=activeFrame(kind);
      if(frame)return frame;
      await new Promise(resolve=>setTimeout(resolve,140));
    }while(Date.now()<until&&!document.hidden);
    return null;
  }
  async function prepare(intent,signal,requested){
    const {kind,from,target,action}=intent;
    const dest=links.get(target);
    if(!links.usable(dest)){await open(target);return say('Connect the '+name[target]+' first.');}
    const entry=requested.find(e=>e.dest===dest);
    if(!currentRecipient(entry))return say('The display changed. Ask again.');
    if(panel.open)panel.close();
    let source,frame;
    if(!from||from==='laptop')frame=activeFrame(kind);
    if(!frame&&from!=='laptop'){
      source=remote(kind,from,dest);
      frame=source?.frame;
    }
    if(!frame&&!from&&!parked)frame=await reveal(kind,signal);
    signal.throwIfAborted();
    if(document.hidden||!window.studioSession.signedIn||!currentRecipient(entry))
      return say('The display changed. Ask again.');
    if(!frame)return say('Open '+(labels[kind]||'the view')+' first. Only reading views can be shared.');
    const item={frame,source,dest,action,context:source?.context||content.context(frame.kind),
      returned:!source&&frame===returned};
    if(entry.direct&&remembered(dest))return transfer(item,true);
    if(dest.allow&&!dest.home)return transfer(item);
    pending=item;
    prompt.querySelector('small').textContent=(source?name[source.zone]:'Laptop')+'  →  '+name[target];
    prompt.querySelector('h2').textContent=(action==='copy'?'Show ':'Move ')+labels[frame.kind]+'?';
    const description={mail:'Visible sender names and subjects',email:'Sender, subject and visible message text',
      contacts:'Visible contact details',radar:'Current signals and source counts while this radar remains open',
      calendar:'Visible appointments',audio:'Library titles and selected excerpt'}[frame.kind]||frame.title+' · selected view';
    prompt.querySelector('p').textContent=description+'. Say “Confirm sharing” or “Cancel sharing”.';
    prompt.hidden=false;
    expiry=setTimeout(()=>{cancel();say('Sharing request expired.');},45000);
    return 'Confirm sharing on the laptop.';
  }
  function validDestination({dest,version,previous}){
    return links.get(dest.zone)===dest&&links.usable(dest)&&!dest.sending&&
      dest.version===version&&dest.frame===previous;
  }
  function routeRow(z,text,off=false){
    const row=document.createElement('li'),label=document.createElement('strong');
    label.textContent=name[z];
    row.append(lights.querySelector('[data-light="'+z+'"] svg').cloneNode(true),label,document.createTextNode(text));
    row.querySelector('[id]')?.removeAttribute('id');
    if(off)row.className='sc-skip';
    routes.append(row);
  }
  // Jupiter may request only this saved board on the original idle Home links.
  const royTitle='Roy Boyd Law';
  const idleHome=(targets,tabletOnly)=>(tabletOnly?
    targets.length===1&&targets[0].dest.zone==='tablet'&&!links.get('tv'):
    targets.length===zones.length)&&targets.every(entry=>
    currentRecipient(entry)&&entry.direct&&remembered(entry.dest)&&!entry.dest.frame&&!entry.dest.sending);
  function canLaunchRoy(tabletOnly=false){
    return !!(links.desktop&&!document.hidden&&window.studioSession?.signedIn&&
      !busy&&!pending&&!parked&&!returned&&!openingSpread&&!sendingSpread&&!spreads.size&&
      window.studioCanOpenCampaign?.()&&idleHome(recipients(),tabletOnly));
  }
  async function launchRoy(tabletOnly=false){
    if(!canLaunchRoy(tabletOnly))return 'declined';
    const targets=recipients(), controller=new AbortController();
    const request={targets,tabletOnly,fromJupiter:true,outcome:'desk-changed'};
    const stop=event=>{
      if(event.type==='input'&&!event.isTrusted)return;
      request.outcome='interrupted';
      controller.abort();
    };
    const timeout=setTimeout(()=>{request.outcome='board-timeout';controller.abort();},55000);
    const interrupts=['pointerdown','keydown','input','visibilitychange','pagehide','offline'];
    for(const type of interrupts)window.addEventListener(type,stop,true);
    try{
      await run({action:'spread',name:royTitle},controller.signal,request);
      const pair=syncBoard();
      if((tabletOnly||pair)&&targets.every(e=>currentRecipient(e)&&following(e.dest.zone)&&
          spreads.get(e.dest)?.key===window.studioCabinet?.displayKey&&
          e.dest.frame?.kind==='campaign'&&e.dest.frame.title===royTitle))return 'opened';
    }catch{/* Report only the verified result, never any desk contents. */}
    finally{
      clearTimeout(timeout);
      for(const type of interrupts)window.removeEventListener(type,stop,true);
    }
    return targets.some(e=>e.dest.frame)?'partial':request.outcome;
  }
  async function prepareSpread(intent,signal,request){
    if(!links.desktop)return say('Use AI BOX on the laptop at home to expand across screens.');
    if(request.fromJupiter&&(!idleHome(request.targets,request.tabletOnly)||!window.studioCanOpenCampaign()))return;
    say(request.fromJupiter?'Opening Roy Boyd Law from Jupiter…':'');
    if(panel.open)panel.close();
    if(parked||returned||document.querySelector('dialog[open]'))return say('Return to the desk or close the open dialog first.');
    // Validate the saved summary only after the source panels are on screen.
    editorFirst=false;
    syncBoard();
    const planOnly=request.targets.length===1&&request.targets[0].dest.zone==='tablet';
    const result=await window.studioCabinet.openSpread(intent.name,signal,{planOnly});
    signal.throwIfAborted();
    if(request.stopped)return say('Sharing stopped.');
    if(!result.ok){
      request.outcome=result.timedOut?(result.reason||'board-timeout'):'project-unavailable';
      return say(result.message);
    }
    if(request.fromJupiter){
      // The report may have taken a full relay round trip. Confirm the
      // original empty Home links again before sending any view.
      await links.survey();
      signal.throwIfAborted();
      if(request.stopped)return say('Sharing stopped.');
      if(!idleHome(request.targets,request.tabletOnly)){
        request.outcome='displays-changed';
        return say('The displays changed. Nothing was shared.');
      }
    }
    if(document.hidden||!window.studioSession.signedIn)return;
    const board=content.campaignSpread();
    if(!board)return say('Open a saved campaign in Explode before sharing.');
    if(request.fromJupiter&&(board.title!==royTitle||
       !window.studioCanOpenCampaign()))return say('The desk changed. Nothing was shared.');
    const entries=request.targets.filter(currentRecipient).map(({dest,direct})=>
      ({dest,direct,version:dest.version,previous:dest.frame,frame:frameFor(board,dest)}));
    if(!entries.length)return say(connected()?'The displays changed. Say “Expand” again.':
      'Campaign open on the laptop. No other screens are ready.');
    if(!entries.every(validDestination))return say('A display is changing. Please try again.');
    const item={entries,key:board.key,selection:board.selection,until:Date.now()+45000};
    // An explicit Expand is the owner's approval on remembered Home screens.
    // Manual and one-visit links keep their destination review.
    if(entries.every(e=>e.direct&&remembered(e.dest)))return shareSpread(item);
    pending=item;
    prompt.ariaLabel='Review campaign screens';
    prompt.querySelector('small').textContent='Campaign  /  '+(entries.length+1)+' screens';
    prompt.querySelector('h2').textContent=board.title;
    routeRow('laptop','Dock and editor stay here');
    for(const z of zones){
      const item=entries.find(e=>e.dest.zone===z);
      const work=z==='tv'?'Rankings, history, competitors, next task and media status':'Plan and next steps';
      routeRow(z,item?work+(item.previous?' · replaces current view':''):'Unavailable · skipped',!item);
    }
    routes.hidden=false;
    prompt.querySelector('p').textContent='Start with “'+board.top.sections[0].title+'”. Screens follow keyword selections and saved changes in “'+board.top.subtitle+'” until you gather or leave. Say “Confirm sharing” or “Cancel sharing”.';
    prompt.hidden=false;
    expiry=setTimeout(()=>{cancel();say('Sharing request expired.');},45000);
    return 'Review the campaign screens on the laptop.';
  }
  async function shareSpread(item){
    const {entries,key}=item;
    const board=content.campaignSpread();
    if(Date.now()>=item.until||document.hidden||!window.studioSession.signedIn||
       document.querySelector('dialog[open]')||!entries.every(validDestination)||
       !board||board.key!==key||board.selection!==item.selection||entries.some(({dest,frame})=>
         JSON.stringify(frame)!==JSON.stringify(frameFor(board,dest))))
      return say('The campaign or screens changed. Review the layout again.');
    sendingSpread=item;
    sharedKey=null;
    syncBoard();
    const results=await Promise.allSettled(entries.map(async({dest,frame})=>{
      await links.send(dest,'show',frame,true);
      if(links.get(dest.zone)!==dest||dest.frame!==frame||!links.usable(dest))throw Error();
      spreads.set(dest,{key,frame,live:true});
    }));
    sendingSpread=null;
    if(!window.studioSession.signedIn)return;
    if(item.gather||window.studioCabinet.displayKey!==key)return gatherSpread(key);
    const shown=[],missed=[];
    entries.forEach(({dest},i)=>(results[i].status==='fulfilled'?shown:missed).push(name[dest.zone]));
    if(shown.length===zones.length){
      sharedKey=key;
      editorFirst=true;
    }
    syncBoard();
    updateLights();
    return say((shown.length?'Campaign live on '+shown.join(' and ')+'. ':'')+
      (missed.length?'No confirmation from '+missed.join(' and ')+'.':'Dock and editor on the laptop.'));
  }
  async function gatherSpread(key,quiet=false){
    const targets=[...spreads].filter(([dest,item])=>(!key||key===item.key)&&!item.clearing&&owns(dest,item));
    if(!targets.length)return key?undefined:say('No expanded campaign to gather.');
    for(const [,item] of targets){item.live=false;item.clearing=true;}
    syncBoard();
    updateLights();
    const results=await Promise.allSettled(targets.map(async([dest,item])=>{
      // Wait for this display's receipt, never for the other display's.
      if(item.update)await item.update;
      if(owns(dest,item))await links.send(dest,'clear');
    }));
    const missed=targets.filter((_,i)=>results[i].status==='rejected').map(([dest])=>name[dest.zone]);
    if(missed.length)return say('Clear not confirmed on '+missed.join(' and ')+'.');
    if(!quiet)return say('Campaign gathered on the laptop.');
  }
  // Change events carry no campaign data. Re-read only the current approved
  // summary after the board settles. Rapid selections collapse to the last one.
  function scheduleCampaign(){
    clearTimeout(changeTimer);
    if(zones.some(following))changeTimer=setTimeout(followCampaign,180);
  }
  function campaignChanged(){
    const key=window.studioCabinet?.displayKey;
    if(sendingSpread&&sendingSpread.key!==key)sendingSpread.gather=true;
    if(pending?.entries&&pending.key!==key)cancel();
    for(const item of spreads.values()){
      if(!item.clearing&&item.key!==key)void gatherSpread(item.key,true);
    }
    scheduleCampaign();
  }
  function followCampaign(){
    if(document.hidden||busy||pending||parked||returned||!window.studioSession.signedIn||
       document.querySelector('dialog[open]'))return;
    const key=window.studioCabinet?.displayKey;
    const board=key&&content.campaignSpread(key);
    if(!board||board.key!==key)return;
    for(const [dest,item] of spreads){
      if(!item.live||item.key!==key||!owns(dest,item)||!links.usable(dest))continue;
      if(item.update){item.dirty=true;continue;}
      if(dest.sending)continue;
      const next=frameFor(board,dest);
      if(JSON.stringify(item.frame)===JSON.stringify(next))continue;
      // The link publishes its new frame before send resolves. Recognize
      // either exact object during that handoff. A reset must block the push.
      item.next=next;
      item.update=links.send(dest,'show',next,false).then(()=>{
        item.frame=next;
      }).catch(()=>{
        item.live=false;
        if(!item.clearing&&window.studioSession.signedIn)
          say(name[dest.zone]+' stopped following. Expand again when ready.');
      }).finally(()=>{
        item.next=null;
        item.update=null;
        syncBoard();
        updateLights();
        // Re-read only when the board changed while awaiting this receipt.
        if(item.dirty&&item.live&&owns(dest,item))scheduleCampaign();
        item.dirty=false;
      });
    }
  }
  async function transfer(item,reviewed=false){
    const {frame,source,dest,action,context}=item;
    if(links.get(dest.zone)!==dest||!links.usable(dest))return say('The screen changed. Ask again.');
    let latest;
    if(source)latest=links.get(source.zone)===source?source.frame:null;
    else latest=item.returned?returned:activeFrame(frame.kind);
    const rotating=!source&&frame.kind==='radar'&&context&&content.context('radar')===context;
    if(!latest||(!rotating&&JSON.stringify(latest)!==JSON.stringify(frame)))
      return say('The view changed. Select it again before sharing.');
    await links.send(dest,'show',frame,reviewed);
    if(links.get(dest.zone)!==dest||!links.usable(dest))return say('Display status changed. The original view stayed in place.');
    dest.context=context;
    if(action==='move'){
      if(source){
        if(parked===source)parked=dest;
        await links.send(source,'clear');
      }else if(item.returned)closeReader();
      else if(frame.kind==='audio')el('audio-minimize').click();
      else if(el('mail-tool').open&&['contacts','calendar'].includes(frame.kind)&&content.context(frame.kind)===context){
        el('mail-tool').querySelector('header button').click();
      }
      else if(!document.querySelector('dialog[open]')&&content.context(frame.kind)===context){
        parked=dest;
        document.body.classList.add('sc-park');
      }
    }
    draw();
    return say(labels[frame.kind]+' on '+name[dest.zone]+'.');
  }
  async function bring(intent){
    const l=remote(intent.kind,intent.from);
    if(!l)return say('There is no matching view on a connected screen.');
    const frame=l.frame;
    if(panel.open)panel.close();
    resume();
    const live=content.capture(frame.kind);
    if(!live||JSON.stringify(live)!==JSON.stringify(frame)){
      if(document.querySelector('dialog[open]'))return say('Close the open dialog first.');
      reader.hidden=false;
      if(!window.StudioScreenView.render(sheet,frame,'tablet')){closeReader();return say('Could not reopen this view.');}
      returned=frame;
    }
    await links.send(l,'clear');
    return say(labels[frame.kind]+' back on the laptop.');
  }
  async function run(intent,signal=new AbortController().signal,homeRequest){
    if(busy&&intent.action==='gather'&&sendingSpread){
      sendingSpread.gather=true;
      return 'Gathering the campaign.';
    }
    if(busy&&intent.action==='gather'&&openingSpread){
      openingSpread.stopped=true;
      await gatherSpread(undefined,true);
      return say('Sharing stopped.');
    }
    if(busy)return say('Finishing the current screen request.');
    busy=true;
    const {action,target}=intent,selected=target==='all'?zones:[target];
    const requested=['spread','copy','move'].includes(action)?recipients():[];
    if(action==='spread')openingSpread=homeRequest||{targets:requested};
    const approved=pending;
    if(action!=='status')cancel();
    try{
      if(action==='settings')return await open(target);
      if(!await window.studioSession.ready())return say('Sign in on the laptop first.');
      if(!['gather','disconnect','status','layout','cancel'].includes(action)){
        const updates=[...spreads.values()].map(item=>item.update).filter(Boolean);
        if(updates.length)await Promise.allSettled(updates);
      }
      signal.throwIfAborted();
      if(action==='status'){
        await links.survey();
        if(window.studioSession.signedIn&&!signal.aborted)return say(summary());
        return;
      }
      if(['remember','forget','reconnect'].includes(action))return await reviewScreen(action,target);
      if(action==='match'&&approved?.screenAction==='remember'){
        await links.connectHome(approved.target,'remember',approved.tag);
        return say('Connecting '+name[approved.target]+'.');
      }
      if(action==='revoke'&&approved?.screenAction==='forget'){
        await links.forget(approved.target);
        return say(name[approved.target]+' forgotten.');
      }
      if(action==='match'||action==='revoke')return say('No matching connection request.');
      if(action==='layout'){
        if(!syncBoard())return say('Expand the campaign to both screens first.');
        editorFirst=intent.focus;
        syncBoard();
        return editorFirst?'Editor in focus.':'Full board on the laptop.';
      }
      if(action==='spread')return openingSpread.stopped?say('Sharing stopped.'):
        await prepareSpread(intent,signal,openingSpread);
      if(action==='gather')return await gatherSpread(intent.key);
      if(action==='approve'&&approved?.entries)return await shareSpread(approved);
      if(action==='approve')return approved?.dest?await transfer(approved,true):say('No view is waiting for approval.');
      if(action==='cancel')return say(approved?.screenAction?'Connection change canceled.':'Sharing canceled.');
      if(action==='disconnect'){
        for(const z of selected)links.disconnect(z);
        return say('Disconnected.');
      }
      if(action==='clear'){
        const targets=selected.map(links.get).filter(l=>l?.ready);
        if(!targets.length)return say('No connected display to clear.');
        if(targets.includes(parked))unpark();
        const results=await Promise.allSettled(targets.map(l=>links.send(l,'clear')));
        const missing=targets.filter((_,i)=>results[i].status==='rejected').map(l=>name[l.zone]);
        return say(missing.length?'Clear not confirmed on '+missing.join(' and ')+'.':
          targets.length===1?'Display cleared.':'Both displays cleared.');
      }
      if(action==='page'){
        const l=links.get(target);
        if(!l?.frame)return say('That screen has no open view.');
        await links.send(l,'page',intent.delta);
        return 'Reading position updated.';
      }
      if(action==='back')return await bring(intent);
      return await prepare(intent,signal,requested);
    }catch(e){if(!signal.aborted)return say(e.message);}
    finally{openingSpread=null;busy=false;scheduleCampaign();}
  }
  async function rotate(){
    if(document.hidden||busy||pending||panel.open)return;
    const candidates=paired().filter(l=>l.frame?.kind==='radar'&&l.context&&!l.sending);
    if(!candidates.length)return;
    // Only the same live Radar can advance on a timer.
    const classList=document.body.classList;
    if(parked)classList.remove('sc-park');
    let frame,context;
    try{context=content.context('radar');frame=context&&content.capture('radar');}
    finally{if(parked)classList.add('sc-park');}
    if(!frame)return;
    for(const l of candidates){
      if(context!==l.context||JSON.stringify(frame)===JSON.stringify(l.frame))continue;
      try{await links.send(l,'show',frame);l.context=context;}catch(e){say(e.message);}
    }
  }

  function act(event){
    const b=event.target.closest('button');
    if(!b)return;
    if(b.dataset.zone){zone=b.dataset.zone;hint.textContent='';draw();return;}
    const op=b.dataset.sc,l=links.get(zone);
    hint.textContent='';
    if(op==='close')panel.close();
    if(op==='local')links.local();
    if(op==='place')links.position().catch(e=>say(e.message));
    if(op==='pair')links.pair(zone).catch(e=>say(e.message));
    if(op==='approve'&&l)links.approve(l);
    if(op==='match'&&b.offer)links.connectHome(zone,'remember',b.offer.tag).catch(e=>say(e.message));
    if(op==='reconnect'||op==='forget')run({action:op,target:zone});
    if(op==='disconnect'&&l)links.disconnect(zone);
    if(op==='end')run({action:'disconnect',target:'all'});
    if(op==='back')run({action:'back',kind:'current',from:zone});
    if(op==='clear')run({action:'clear',target:zone});
    if(op==='move')run({action:'move',kind:'current',target:zone});
    if(op==='spread')run({action:'spread',name:''});
    if(op==='share')run({action:pending?.screenAction==='remember'?'match':pending?.screenAction==='forget'?'revoke':'approve'});
    if(op==='cancel')run({action:'cancel'});
    if(op==='return-close')closeReader();
  }
  for(const root of [panel,reader,prompt])root.addEventListener('click',act);
  // Native dialogs make the desk inert. Keep the same mic, keyboard and
  // confirmation controls available in an open contact list or agenda.
  const tool=el('mail-tool'),controls=el('voice-control');
  const anchors=[controls,prompt,notice].map(node=>{
    const anchor=document.createComment('screen control');
    node.before(anchor);return {anchor,node};
  });
  function toolControls(){
    const inside=tool.open&&connected()&&tool.querySelector('#mail-contacts,.mail-times');
    tool.classList.toggle('sc-readable',!!inside);
    for(const {anchor,node} of anchors){
      if(inside&&!tool.contains(node))tool.append(node);
      if(!inside&&tool.contains(node))anchor.after(node);
    }
  }
  tool.addEventListener('toggle',toolControls);
  tool.addEventListener('close',toolControls);
  new MutationObserver(toolControls).observe(el('mail-tool-content'),{childList:true});
  window.addEventListener('studio-screens',toolControls);
  panel.addEventListener('close',()=>{info.replaceChildren();hint.textContent='';});
  el('screens-open').onclick=()=>open();
  lights.onclick=event=>{
    const b=event.target.closest('[data-light]');
    if(b)open(b.dataset.light);
  };
  badge.onclick=()=>parked?run({action:'back',kind:'current',from:parked.zone}):open();
  window.addEventListener('studio-screens',draw);
  window.addEventListener('studio-presence',()=>{
    syncBoard();
    for(const z of zones){
      const link=links.get(z);
      if(link?.ready&&!links.usable(link)){
        link.allow=false;link.context=null;
        if(link===parked)unpark();
      }
    }
    if(pending?.screenAction){
      const offer=links.home(pending.target);
      if(pending.screenAction==='remember'?offer?.tag!==pending.tag:!offer?.saved)cancel();
    }else if(pending?.entries){
      if(!pending.entries.every(validDestination))cancel();
    }else if(pending&&(!links.usable(pending.dest)||pending.source&&!links.usable(pending.source)))cancel();
    const before=panel.querySelector('[data-zone="'+zone+'"] .sc-state').textContent;
    updateLights();
    if(panel.open&&before!==describe(zone,links.status(zone)))draw();
  });
  window.addEventListener('studio-screen-ended',({detail})=>{
    if(parked?.zone===detail.zone)unpark();
    if([pending?.dest?.zone,pending?.source?.zone].includes(detail.zone)||
       pending?.entries?.some(e=>e.dest.zone===detail.zone))cancel();
    if(detail.message)say(detail.message);
  });
  window.addEventListener('workspace-page',()=>{resume();syncBoard();campaignChanged();});
  window.addEventListener('studio-campaign-change',campaignChanged);
  document.addEventListener('visibilitychange',scheduleCampaign);
  document.addEventListener('close',scheduleCampaign,true);
  window.addEventListener('studio-board-gather',({detail})=>{
    if(!detail?.key)return;
    if(sendingSpread?.key===detail.key)sendingSpread.gather=true;
    else{
      if(pending?.key===detail.key)cancel();
      void gatherSpread(detail.key);
    }
  });
  window.addEventListener('studio-session',({detail})=>{
    if(!detail.signedIn){clearTimeout(changeTimer);spreads.clear();syncBoard();resume();panel.close();notice.hidden=true;}
    updateLights();
  });
  updateLights();
  window.addEventListener('pagehide',()=>{clearTimeout(changeTimer);spreads.clear();resume();panel.close();});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||panel.open||!el('desktop-voice-menu').hidden||window.desktopVoice.isAsking())return;
    if(pending||returned||parked){e.stopImmediatePropagation();resume();}
  },true);
  return {open,run,connected,resume,syncBoard,canLaunchRoy,launchRoy};
})();
