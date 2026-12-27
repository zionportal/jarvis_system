// A browser never needs a Supabase grant to call Studio. The server owns the
// cookies. The only exception is a one-time email callback or a legacy tab.
window.studioSession=(()=>{
  function takeLink(){
    const hash=new URLSearchParams(location.hash.slice(1));
    if(!hash.has('access_token')&&!hash.has('refresh_token'))return null;
    history.replaceState(null,'',location.pathname+location.search);
    return {renewal:hash.get('refresh_token')};
  }
  let previous=null;
  try{previous=sessionStorage.getItem('aiStudioSession');}catch{}
  let signedIn=false,known=false,restoring=null,generation=0;
  let requests=0;
  const tracked=fn=>async(...args)=>{
    requests++;
    try{return await fn(...args);}
    finally{requests--;}
  };
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('studio-session'):null;
  const exclusive=run=>navigator.locks?navigator.locks.request('studio-sign-in',run):run();
  const send=async(action,params={},signal,bearer)=>{
    const response=await fetch('/api/workspace',{
      method:'POST',credentials:'same-origin',cache:'no-store',signal,
      headers:{'Content-Type':'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{})},
      body:JSON.stringify({...params,action})
    });
    window.studioUpdates?.observe(response);
    return response;
  };
  async function json(response){
    const data=await response.json().catch(()=>null);
    if(!data)throw Error('Could not reach Studio. Please try again.');
    if(!response.ok)throw Error(data.error||'Could not reach Studio. Please try again.');
    return data;
  }
  function state(value,reason){
    const wasSignedIn=signedIn;
    const startup=!known;
    const changed=startup||value!==signedIn;
    signedIn=value;known=true;
    if(!changed)return;
    generation++;
    window.dispatchEvent(new CustomEvent('studio-session',{detail:{signedIn,wasSignedIn,reason,startup}}));
  }
  function forgetLegacy(){
    previous=null;
    try{sessionStorage.removeItem('aiStudioSession');}catch{}
  }
  // Serialize renewal across tabs. The server checks the current access cookie
  // inside the lock before exchanging a single-use renewal grant.
  function restore(){
    if(restoring)return restoring;
    restoring=exclusive(async()=>{
      const data=await json(await send('restore',{},undefined,previous));
      forgetLegacy();
      state(data.signedIn===true,'restore');
      return signedIn;
    }).finally(()=>{restoring=null;});
    return restoring;
  }
  async function login(params){
    return exclusive(async()=>{
      const data=await json(await send('renewal' in params?'link-session':'password-login',params));
      if(!data.signedIn)throw Error('Please sign in again.');
      forgetLegacy();
      // The password or link can be valid even if the browser discarded the
      // Set-Cookie response. Confirm persistence before reporting success.
      const saved=await json(await send('restore'));
      if(!saved.signedIn||saved.renewable===false){
        state(false,'missing-cookie');
        throw Error('This browser didn’t save your sign-in. Allow site data for AI Studio and sign in again.');
      }
      state(true,'login');
      channel?.postMessage('login');
    });
  }
  async function logout(){
    window.StudioScreenLinks?.endAll();
    await exclusive(async()=>{
      await json(await send('logout'));
      forgetLegacy();state(false,'logout');
      channel?.postMessage('logout');
    });
  }
  if(channel)channel.onmessage=({data})=>{
    if(data==='logout'){forgetLegacy();state(false,'logout');}
    if(data==='login')restore().catch(()=>{known=false;});
  };
  function begin(link){
    return (link?tracked(login)(link):restore()).catch(error=>{
      if(link){
        const status=document.getElementById('vibe-login-status');
        if(status)status.textContent=error.message;
      }
    });
  }
  let initial=begin(takeLink());
  window.addEventListener('hashchange',()=>{
    const link=takeLink();
    if(link)initial=begin(link);
  });
  async function ready(recheck=true){
    // A suspended tab can miss another tab's login. Recheck a cached negative
    // on user entry, without an extra request on the signed-in path.
    const wasOut=known&&!signedIn;
    await initial;
    if(restoring)return restoring;
    if(!known||(recheck&&wasOut&&!signedIn))return restore();
    return signedIn;
  }
  async function post(action,params={},options={}){
    if(action==='login')return send(action);
    if(!await ready(false))throw Error('Please sign in to use your account.');
    const version=generation;
    const media = /^audio-(generate|write|transcribe)$/.exec(action);
    const attempt=()=> media ? fetch('/api/'+media[1], {
      method:'POST',credentials:'same-origin',cache:'no-store',signal:options.signal,
      headers:{'Content-Type':'application/json'}, body:JSON.stringify(params)
    }) : send(action,params,options.signal);
    let response=await attempt();
    // The API returns 401 before dispatch. Never replay a provider failure,
    // a timeout or an interrupted write.
    if(response.status===401 && version===generation && await restore() && version===generation){
      options.signal?.throwIfAborted();
      response=await attempt();
      if(response.status===401 && version===generation)state(false,'expired');
    }
    if(version!==generation)throw Error('Please sign in to use your account.');
    return response;
  }
  const request=async(...args)=>json(await post(...args));
  window.addEventListener('online',()=>{
    if(!known)restore().catch(()=>{});
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&(!known||!signedIn||!channel))restore().catch(()=>{known=false;});
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted)restore().catch(()=>{known=false;});
  });
  return {ready,post:tracked(post),request:tracked(request),login:tracked(login),logout:tracked(logout),
    get signedIn(){return signedIn;},
    get canRefresh(){return known&&signedIn&&!restoring&&!requests;}};
})();
