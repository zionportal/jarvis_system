window.jupiter = (() => {
  const el = id => document.getElementById(id);
  const dialog=el('jupiter'), profile=el('j-profile'), service=el('j-service');
  const query=el('j-query'), voice=el('j-voice'), results=el('j-results');
  const options = {
    calendar:['Calendar','Today, tomorrow or next 7 days'],
    drive:['Drive','Filename or leave blank for recent files'],
    inbox:['Gmail','Inbox filter, e.g. is:unread'],
    youtube:['YouTube','Recent uploads'],
    images:['Cloud Storage · shared images','Object prefix, e.g. roofing/']
  };
  let api, active=false;
  const cancelled = new Set();
  const account = () => profile.value || 'workspace';
  function available(name) {
    return Object.hasOwn(options,name) && (name!=='inbox' || account()==='workspace') &&
      (name!=='youtube' || account()!=='stacks');
  }
  async function request(params,signal) {
    const ticket=await api('jupiter-read',params,{signal});
    let response;
    try {
      response=await fetch('http://127.0.0.1:47631/read',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(ticket),
        credentials:'omit',redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(35000),...(signal?[signal]:[])])
      });
    } catch {
      throw Error('Open AI Studio on Jupiter, allow local network access and check the Jupiter connector.');
    }
    const data=await response.json();
    if(!response.ok) throw Error(data.error || 'Jupiter is unavailable.');
    return data;
  }
  function changeService(){
    query.value='';query.placeholder=options[service.value][1];
    query.hidden=service.value==='youtube';results.textContent='';
  }
  function changeProfile(){
    service.replaceChildren(...Object.keys(options).filter(available).map(k=>new Option(options[k][0],k)));
    changeService();
  }
  profile.onchange=changeProfile;
  service.onchange=changeService;
  el('jupiter-open').onclick=async()=>{
    if(!sessionStorage.getItem('aiStudioSession')){window.workspaceNavigate('vibe');return;}
    dialog.showModal();
    const state=el('j-state');
    state.textContent='Checking Jupiter…';el('j-controls').hidden=true;
    try{
      const {items}=await request({service:'profiles',account:'local'});
      const selected=account();
      profile.replaceChildren(...Object.entries(items).map(([k,label])=>new Option(label,k)));
      profile.value=selected;
      changeProfile();
      state.textContent='Jupiter online · Choose a service to check its access.';
      profile.disabled=voice.disabled=window.vibeIsActive();
      el('j-controls').hidden=false;
    }catch(e){state.textContent=e.message;}
  };
  async function read({service,query=''},signal){
    if(!available(service)) throw Error('This profile does not support that read. Choose another in Connections.');
    if(service==='calendar'){
      query=query.toLowerCase().trim();
      if(!['','today','tomorrow','week','next 7 days'].includes(query)) throw Error('Choose today, tomorrow or week.');
    }
    const data=await request({service,query,account:service==='images'?'vault':account()},signal);
    return data.source+'\n'+(data.items.length?data.items.join('\n'):'No results.');
  }
  el('j-read').onclick=async()=>{
    const button=el('j-read');
    service.disabled=profile.disabled=button.disabled=true;
    results.textContent='Checking…';
    try{ results.textContent=await read({service:service.value,query:query.value.trim()}); }
    catch(e){results.textContent=e.message;}
    finally{button.disabled=service.disabled=false;profile.disabled=window.vibeIsActive();}
  };
  query.onkeydown=e=>{if(e.key==='Enter')el('j-read').click();};
  function command(text){
    const match=/^\/?(calendar|drive|inbox|gmail|youtube|images)(?:\s+(.+))?$/i.exec(text);
    if(!match)return null;
    const name=match[1].toLowerCase();
    return {service:name==='gmail'?'inbox':name,query:match[2]||''};
  }
  async function respond(calls,signal){
    const replies=[];
    for(const {name,id,args} of calls){
      if(signal.aborted || cancelled.has(id))continue;
      let response;
      try{
        if(name!=='read_jupiter'||!voice.checked||active)throw Error('Only one approved read at a time is available.');
        active=true;
        try {response={result:await read(args,signal)};} finally {active=false;}
      }catch(e){response={error:e.message};}
      if(!cancelled.has(id)&&!signal.aborted)replies.push({name,id,response});
    }
    return replies;
  }
  return {bind:fn=>{api=fn;},read,command,respond,enabled:()=>voice.checked,
    cancel:ids=>ids?.forEach(id=>cancelled.add(id)),
    reset:()=>{voice.checked=false;profile.replaceChildren();results.textContent='';cancelled.clear();dialog.close();}};
})();
