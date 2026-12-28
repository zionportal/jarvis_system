window.jupiter = (() => {
  const el=id=>document.getElementById(id);
  const dialog=el('jupiter'), profile=el('j-profile'), service=el('j-service');
  const query=el('j-query'), voice=el('j-voice'), results=el('j-results');
  const state=el('j-state'), access=el('j-access'), note=el('j-note');
  const connect=el('j-google'), cancel=el('j-cancel'), check=el('j-read');
  const ask=el('j-ask'),voiceNotice=el('j-voice-note').textContent;
  let question=null;
  const options = {
    calendar:['Calendar','Today, tomorrow or week','calendar events'],
    drive:['Drive','Filename or leave blank for recent files','Drive file metadata'],
    contacts:['Google Contacts','','saved contacts'],
    inbox:['Gmail','Inbox filter, e.g. is:unread','Gmail read access for inbox searches'],
    youtube:['YouTube','Recent uploads','YouTube channel data'],
    images:['Shared images','Object prefix, e.g. roofing/']
  };
  const statusLabels={
    connected:'Connected', renew:'Sign-in needed', check:'Check account',
    unavailable:'Unavailable', pending:'Checking…', unknown:'Not checked'
  };
  const outcomes={
    connected:'Google connection verified.', cancelled:'Sign-in cancelled.',
    expired:'Sign-in expired. Please try again.', denied:'Google access declined.',
    mismatch:'Wrong account or channel. Select the Google account for this profile.',
    missing:'Google did not grant the requested read permission.',
    failed:'Sign-in failed. Check Google access and try again.',
    busy:'Another Google sign-in is open on Jupiter. Finish it first.'
  };
  let api,active=false,local=false,resumeAfterLogin=false;
  let version=0, statuses={}, pending=null, reading=false, checking=false;
  const cancelled=new Set();
  const account=()=>profile.value||'workspace';

  function available(name) {
    return Object.hasOwn(options,name) && (!['inbox','contacts'].includes(name) || account()==='workspace') &&
      (name!=='youtube' || account()!=='stacks');
  }

  async function request(params,signal,oauth=false) {
    const action=oauth?'jupiter-oauth':params.service==='speech'?'jupiter-speech':params.service==='dictate'?'jupiter-dictate':local?'jupiter-read':'jupiter-remote';
    const direct=local;
    const data=await api(action,{...params,mode:direct?'local':'remote'},{signal});
    if(!direct) return data;
    let response;
    try {
      response=await fetch('http://127.0.0.1:47631/read',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
        credentials:'omit',redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(35000),...(signal?[signal]:[])])
      });
    } catch {
      throw Error('Open this page on Jupiter, allow local network access and check the connector.');
    }
    const result=await response.json();
    if(!response.ok) throw Error(result.error||'Jupiter is unavailable.');
    return result;
  }

  function render() {
    const name=service.value;
    const running=window.vibeIsActive();
    const busy=reading||!!pending||!!question;
    profile.disabled=running||busy;
    service.disabled=query.disabled=check.disabled=busy;
    voice.disabled=running||busy;
    el('j-talk').hidden=!voice.checked||running||busy;
    ask.disabled=running||reading||!!pending;
    el('j-clip').disabled=running||busy;
    ask.dataset.active=String(!!question);
    el('j-ask-label').textContent=question?'Cancel':'Ask Jupiter';
    el('j-ask-note').textContent=running?'Stop live voice first.':
      (account()==='workspace'?'Ask about your calendar or inbox. ':'Ask about your calendar. ')+
      'Studio sends up to 6 seconds of audio to Jupiter. Answers appear on screen without using AI credits.';
    el('j-voice-note').textContent=running?'Stop voice before changing the profile or voice permissions.':voiceNotice;
    if(!name)return;
    const storage=name==='images';
    const status=statuses[name]||(checking&&!storage?'pending':'unknown');
    access.dataset.state=status;
    access.textContent=pending?'Waiting for Google':statusLabels[status]||statusLabels.unknown;
    connect.hidden=storage||!!pending;
    connect.disabled=checking||busy||running;
    connect.textContent=status==='connected'?'Reconnect with Google':'Connect with Google';
    cancel.hidden=!pending;
    cancel.disabled=!pending?.id;
    if(pending)note.textContent='Complete Google sign-in in the browser on Jupiter. This panel updates automatically.';
    else if(storage)note.textContent='Search the shared Cloud Storage image library by prefix. This uses the Vault connection.';
    else if(running)note.textContent='Stop voice before reconnecting a Google account.';
    else if(status==='connected')note.textContent='Using the saved Google connection. Reconnecting opens Google on Jupiter.';
    else if(checking)note.textContent='Verifying your saved Google permissions…';
    else note.textContent='Opens Google on Jupiter for read-only access to '+options[name][2]+'.';
  }

  function changeService() {
    query.value='';query.placeholder=options[service.value][1];
    query.hidden=['youtube','contacts'].includes(service.value);results.textContent='';
    render();
  }

  async function changeProfile() {
    window.desktopCards.clear();
    window.dispatchEvent(new Event('studio-profile'));
    const current=++version;
    const selected=service.value;
    statuses={};checking=true;
    el('j-retry').hidden=true;
    state.textContent=local?'Jupiter online · This computer':'Jupiter online · Encrypted connection';
    service.replaceChildren(...Object.keys(options).filter(available).map(k=>new Option(options[k][0],k)));
    if(available(selected))service.value=selected;
    changeService();
    try {
      const {items}=await request({service:'verify',account:account()});
      if(current!==version)return;
      statuses={...items,...statuses};
    } catch(e) {
      if(current===version){
        state.textContent=e.message;
        el('j-retry').hidden=false;
        el('j-local').hidden=local;
      }
    } finally {
      if(current===version){checking=false;render();}
    }
  }

  function signIn() {
    resumeAfterLogin=true;
    if(dialog.open)dialog.close();
    window.workspaceNavigate('vibe');
    el('vibe-login-status').textContent='Sign in as the owner to open Connections.';
  }

  async function open() {
    if(question)return;
    window.desktopVoice?.cancelQuick();
    if(window.workspacePage()!=='account')window.workspaceNavigate('account');
    try{
      if(!await window.studioSession.ready())return signIn();
    }catch{
      el('account-status').textContent='Studio is offline. Check your connection and try again.';
      return;
    }
    if(window.workspacePage()!=='account')return;
    resumeAfterLogin=false;
    if(!dialog.open)dialog.showModal();
    if(pending){render();return;}
    const current=++version;
    state.textContent='Checking Jupiter…';el('j-controls').hidden=el('j-retry').hidden=true;
    try {
      const {items}=await request({service:'profiles',account:'local'});
      if(current!==version)return;
      const selected=account();
      profile.replaceChildren(...Object.entries(items).map(([k,label])=>new Option(label,k)));
      profile.value=selected;
      el('j-controls').hidden=false;
      await changeProfile();
    } catch(e) {
      if(current!==version)return;
      state.textContent=e.message;
      el('j-retry').hidden=false;
      el('j-local').hidden=local;
    }
  }

  profile.onchange=changeProfile;
  service.onchange=changeService;
  el('jupiter-open').onclick=open;
  function deepLink(){
    if(location.hash==='#connections'){
      history.replaceState(null,'',location.pathname+location.search);
      open();
    }
  }
  window.addEventListener('DOMContentLoaded',deepLink,{once:true});
  window.addEventListener('hashchange',deepLink);
  el('j-again').onclick=()=>{local=false;open();};
  el('j-local').onclick=()=>{local=true;open();};
  el('j-talk').onclick=()=>{dialog.close();window.desktopVoice.startLive();};
  voice.onchange=render;
  window.addEventListener('vibe-state',()=>{if(dialog.open)render();});

  async function authorize(operation) {
    const flow=pending;
    if(!flow)return;
    clearTimeout(flow.timer);
    const seq=++flow.seq;
    try {
      const result=await request({service:'oauth-'+operation,account:flow.account,query:flow.id||flow.target},undefined,true);
      if(flow!==pending||seq!==flow.seq)return;
      if(['pending','checking'].includes(result.status)){
        flow.id=result.id;render();
        if(Date.now()<flow.deadline){
          flow.timer=setTimeout(()=>authorize('status'),3500);
          return;
        }
        result.status='expired';
      }
      if(result.status==='connected')statuses[flow.target]='connected';
      results.textContent=outcomes[result.status]||outcomes.failed;
    } catch(e) {
      if(flow!==pending||seq!==flow.seq)return;
      results.textContent=e.message+' Reopen Connections to check the current grant.';
    }
    pending=null;render();
  }
  connect.onclick=()=>{
    if(pending||connect.disabled||service.value==='images')return;
    pending={account:account(),target:service.value,seq:0,deadline:Date.now()+310000};
    results.textContent='';render();authorize('start');
  };
  cancel.onclick=()=>{if(pending?.id)authorize('cancel');};
  async function read({service,query='',limit},signal,onResult){
    if(service==='contacts'||!available(service)) throw Error('This profile does not support that read. Choose another in Connections.');
    if(typeof query!=='string')throw Error('Use a short text query.');
    if(service==='calendar'){
      query=query.toLowerCase().trim();
      if(['this week','next seven days','the next 7 days','the next seven days'].includes(query))query='week';
      if(!['','today','tomorrow','week','next 7 days'].includes(query)) throw Error('Choose today, tomorrow or week.');
    }
    const selected=account();
    let data;
    try {
      data=await request({service,query,account:service==='images'?'vault':selected},signal);
    } catch(e) {
      if(selected===account()&&!signal?.aborted){statuses[service]='unknown';render();}
      throw e;
    }
    const items=service==='inbox'&&Number.isInteger(limit)&&limit>0?data.items.slice(0,limit):data.items;
    if(selected===account()&&!signal?.aborted){
      statuses[service]='connected';render();
      onResult?.({service,query,source:data.source,items,headers:data.headers?.slice(0,items.length)});
    }
    const empty=service==='calendar'?'No events in this range.':service==='inbox'?'No matching emails.':'No results.';
    return data.source+'\n'+(items.length?items.join('\n'):empty);
  }
  async function answer(reads,signal,onResult) {
    const current=account();
    const output=[];
    for(const item of reads){
      if(signal?.aborted || current!==account())break;
      try{
        if(item.service==='inbox'&&!available('inbox')){
          const workspace=profile.querySelector('option[value=workspace]')?.textContent||'the workspace profile';
          throw Error('For Gmail, select '+workspace+' in Connections.');
        }
        output.push(await read(item,signal,onResult));
      }catch(e){
        output.push(e.message);
        if(!signal?.aborted)onResult?.({...item,error:e.message});
      }
    }
    return output.join('\n\n');
  }
  function cancelQuestion(){
    if(!question)return;
    question.abort();
    question=null;
    results.textContent='';
    render();
  }
  dialog.addEventListener('close',cancelQuestion);
  window.addEventListener('pagehide',cancelQuestion);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelQuestion();});
  ask.onclick=()=>question?cancelQuestion():askQuestion();
  el('j-clip').onclick=()=>el('j-recording').click();
  el('j-recording').onchange=event=>{
    const [file]=event.target.files;
    event.target.value='';
    if(file)askQuestion(file);
  };
  async function recognize(file,signal,progress,onLevel,campaignToken=null){
    progress(file?'file':'permission',file?'Checking recording…':'Waiting for microphone access…');
    const extended=!!campaignToken;
    const clips=extended ? (file?await window.quickVoice.fromFile(file,{long:true}):
      await window.quickVoice.recordLong(signal,()=>progress('listening','Listening to your campaign question…'),onLevel)) :
      [file?await window.quickVoice.fromFile(file):await window.quickVoice.record(signal,()=>{
        progress('listening','Listening… Try “What’s on my calendar today?”');
      },onLevel)];
    signal.throwIfAborted();
    progress('recognizing','Recognizing on Jupiter…');
    const parts=[];
    for(const clip of clips){
      if(extended && window.studioCabinet?.activeCampaign?.()!==campaignToken)throw Error('Campaign changed. Please ask again.');
      const {text}=await request({service:'dictate',account:'local',query:clip},signal);
      signal.throwIfAborted();
      if(extended && (typeof text!=='string'||!text.trim()))throw Error('The full question could not be recognized. Please try again.');
      parts.push(text||'');
    }
    if(extended && window.studioCabinet?.activeCampaign?.()!==campaignToken)throw Error('Campaign changed. Please ask again.');
    const text=parts.map(s=>s.trim()).filter(Boolean).join(' ');
    return {text,reads:window.quickVoice.parse(text||''),campaignMulti:extended&&clips.length>1};
  }
  async function desktopQuestion(input,signal,progress,onLevel){
    // Context takes priority for overlapping commands such as “Open audio”.
    // Wait for the same session check on typed and transcribed campaign requests.
    if(typeof input==='string' && window.workspacePage()!=='cabinet' && !window.StudioScreenIntent?.parse(input) && window.audioStudio.command(input))return true;
    if(pending||question||dialog.open||(window.vibeIsActive()&&typeof input!=='string'))throw Error('Finish the other voice or sign-in request first.');
    if(!await window.studioSession.ready())return false;
    signal.throwIfAborted();
    await api('session',{},{signal});
    signal.throwIfAborted();
    const campaignToken=typeof input==='string'?null:window.studioCabinet?.activeCampaign?.();
    // The day overview and notebook also read aloud, without an active
    // campaign. Stop local readback before capturing the next question.
    if(typeof input!=='string')window.studioInquiry?.quiet();
    const {text,reads,campaignMulti}=typeof input==='string'?{text:input,reads:window.quickVoice.parse(input)}:
      await recognize(input,signal,progress,onLevel,campaignToken);
    if(window.studioPersonality?.command(text))return true;
    const localReply=window.studioPersonality?.localReply(text);
    if(localReply)return {localReply};
    if(window.studioResting?.command(text))return true;
    if(window.studioScreens){
      const intent=window.StudioScreenIntent.parse(text);
      if(intent){await window.studioScreens.run(intent,signal);return true;}
      window.studioScreens.resume();
      if(window.studioScreens.connected())window.desktopCards.clear();
    }
    if(window.studioCabinet?.campaignCommand?.(text,typeof input!=='string'))return true;
    if(campaignMulti)throw Error('The campaign question was not recognized. Please try again or type it.');
    if((typeof input!=='string'||window.workspacePage()==='cabinet') && window.audioStudio.command(text))return true;
    const action=window.quickVoice.field(text||'',window.mailCenter.active);
    if(!action&&!reads&&window.studioCabinet?.command(text))return true;
    if((action||reads) && ['studio','cabinet'].includes(window.workspacePage()))window.desktopVoice.showDesktop();
    if(action&&available('inbox')&&(window.workspacePage()==='overview'||window.mailCenter.active)){
      progress('reading',action.kind==='contacts'?'Opening contacts…':action.kind==='navigate'?'Opening email…':'Checking unread mail…');
      await window.mailCenter.run(action,signal);
      return true;
    }
    if(action?.kind==='contacts')throw Error(available('contacts')?'Open Home to see your contacts.':'Select the Workspace profile in Connections to see contacts.');
    if(action&&!reads)throw Error(available('inbox')?'Open Home to check unread mail.':'For Gmail, select the workspace profile in Connections.');
    if(!reads)throw Error(window.workspacePage()==='studio'?
      'Try “Open library,” “New story” or “Audio commands.”':'Try “Open audio,” “Check my calendar” or “Check my emails.”');
    progress('reading',reads.length===2?'Checking Calendar and Gmail…':reads[0].service==='inbox'?'Checking Gmail…':'Checking Calendar…');
    const groups=[];
    await answer(reads,signal,group=>groups.push(group));
    if(!signal.aborted && !document.hidden)await window.desktopCards.show(groups,signal);
    return true;
  }
  async function askQuestion(file){
    if(ask.disabled||!dialog.open||question)return;
    const controller=question=new AbortController();
    const {signal}=controller;
    render();
    try{
      const {text,reads}=await recognize(file,signal,(_,message)=>{results.textContent=message;});
      if(signal.aborted)return;
      if(!reads){
        results.textContent=(text?'I heard “'+text+'”\n':'')+
          'Try “What’s on my calendar tomorrow?”'+(available('inbox')?' or “Check my emails.”':'');
        return;
      }
      const first=reads.find(item=>available(item.service));
      if(first){
        service.value=first.service;
        changeService();
        query.value=first.query;
      }
      results.textContent='Checking…';
      const output=await answer(reads,signal);
      if(!signal.aborted)results.textContent=output;
    }catch(e){
      if(!signal.aborted)results.textContent=e.message;
    }finally{
      if(question===controller){question=null;render();}
    }
  }
  el('j-read').onclick=async()=>{
    const current=version;
    reading=true;render();
    results.textContent='Checking…';
    try {
      if(service.value==='contacts'){
        const page=await contacts('');
        if(current===version){
          statuses.contacts='connected';
          const total=page.total??page.contacts.length;
          results.textContent=total+' saved contact'+(total===1?'':'s')+'. Open Email to see the list.';
        }
        return;
      }
      const output=await read({service:service.value,query:query.value.trim()});
      if(current===version)results.textContent=output;
    } catch(e) {
      if(current===version)results.textContent=e.message;
    } finally {
      reading=false;render();
    }
  };
  query.onkeydown=e=>{if(e.key==='Enter')el('j-read').click();};
  function command(text){
    const natural=window.quickVoice.parse(text);
    if(natural)return natural;
    const match=/^\/?(calendar|drive|inbox|gmail|youtube|images)(?:\s+(.+))?$/i.exec(text);
    if(!match)return null;
    const name=match[1].toLowerCase();
    return [{service:name==='gmail'?'inbox':name,query:match[2]||''}];
  }
  async function respond(calls,signal,reads){
    const replies=[],groups=[];
    for(const {name,id,args} of calls){
      if(signal.aborted || cancelled.has(id))continue;
      let response;
      try{
        if(name==='read_clock'&&window.AvaPersonality){
          const time=window.AvaPersonality.clock();
          replies.push({name,id,response:{result:time.stamp,period:time.period}});
          continue;
        }
        if(name!=='read_jupiter'||!reads||!voice.checked||active)throw Error('Only one approved read at a time is available.');
        active=true;
        try {
          response={result:await read(args,signal,group=>{
            if(['inbox','calendar'].includes(group.service))groups.push({id,group});
          })};
        } finally {active=false;}
      }catch(e){response={error:e.message};}
      if(!cancelled.has(id)&&!signal.aborted)replies.push({name,id,response});
    }
    const visible=groups.filter(item=>!cancelled.has(item.id)).map(item=>item.group);
    if(!signal.aborted && !document.hidden && visible.length){
      if(window.workspacePage()==='studio')window.desktopVoice.showDesktop();
      await window.desktopCards.show(visible,signal,true);
    }
    return replies;
  }
  function reset(){
    cancelQuestion();
    window.desktopCards.clear();
    window.mailCenter?.clear();
    window.desktopVoice?.cancelQuick();
    ++version;
    clearTimeout(pending?.timer);
    pending=null;statuses={};checking=reading=local=resumeAfterLogin=false;
    voice.checked=false;profile.replaceChildren();service.replaceChildren();results.textContent='';
    cancelled.clear();dialog.close();
  }
  function contacts(page,signal){
    if(!available('contacts'))throw Error('Choose the Workspace profile for Google Contacts.');
    return request({service:'contacts',account:'workspace',query:page},signal);
  }
  function fieldRead(service,query,signal,prepared){
    if(!available('inbox'))throw Error('Gmail is unavailable on this profile.');
    return request({service,account:'workspace',query,prepared},signal);
  }
  return {bind:fn=>{api=fn;},contacts,read,command,answer,respond,desktopQuestion,enabled:()=>voice.checked,
    speak:(params,signal)=>request({service:'speech',account:'local',query:JSON.stringify(params)},signal),
    unreadList:(filters,page,signal,revision=0)=>fieldRead('unread-list',JSON.stringify({filters,page}),signal,revision),
    mailFocus:(id,ahead,unread,signal)=>fieldRead('mail-focus',JSON.stringify({id,ahead,unread}),signal),
    hasInbox:()=>available('inbox'),
    cancel:ids=>ids?.forEach(id=>cancelled.add(id)),reset,
    expired:()=>{
      const showing=dialog.open,asking=window.desktopVoice?.isAsking();
      reset();
      if(showing)signIn();
      else if(asking)window.desktopVoice.signIn();
    },
    resume:()=>{if(resumeAfterLogin)open();}};
})();
