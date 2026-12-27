// Hosted Studio runs in AI BOX and the tablet's External browser. Use the
// release stamp on ordinary responses first. Never accept an update URL.
window.studioUpdates=(()=>{
  'use strict';
  const idleMs=90000, quietCheckMs=15*60000, retryMs=30000;
  const stampKey='ava:last-idle-refresh';
  let started='',candidate='',lastCheck=performance.now(),touched=lastCheck;
  let refreshing=false, checking=false, revision=0;
  function stamp(response){
    if(!response?.ok||response.redirected)return '';
    const value=response.headers?.get?.('X-AVA-Release');
    return /^[a-f0-9]{24}$/.test(value)?value:'';
  }
  function observe(response){
    const id=stamp(response);
    if(!id)return;
    if(!started)started=id;
    lastCheck=performance.now();
    candidate=id===started?'':id;
  }
  function activity(){
    touched=performance.now();
    revision++;
  }
  for(const type of ['pointerdown','pointermove','keydown','wheel','touchstart','input','focusin',
    'visibilitychange','pageshow','pagehide','offline','online','studio-session']){
    window.addEventListener(type,activity,{capture:true,passive:true});
  }
  function idle(){
    return !document.hidden&&navigator.onLine&&!location.hash&&
      performance.now()-touched>=idleMs&&window.studioSession?.canRefresh===true&&
      window.studioWorkIsIdle?.()===true;
  }
  async function check(){
    if(checking||refreshing||!started||document.hidden||
       (!candidate&&performance.now()-lastCheck<quietCheckMs))return;
    let timeout;
    try{
      if(!idle())return;
      // No durable state is required for normal startup. If the reload guard
      // is unavailable, defer to the next ordinary launch.
      const last=Number(sessionStorage.getItem(stampKey));
      if(last>0&&Date.now()-last<quietCheckMs&&Date.now()>=last)return;
      const attempt=revision,expected=candidate;
      checking=true;
      const controller=new AbortController();
      timeout=setTimeout(()=>controller.abort(),8000);
      const response=await fetch('/api/display',{method:'HEAD',cache:'no-store',credentials:'omit',
        redirect:'error',signal:controller.signal});
      const id=stamp(response);
      if(response.status!==204||!id)return;
      // The web browser can be entirely quiet between requests. Its first
      // new stamp starts a candidate. A second distinct check must confirm it.
      if(candidate!==expected)return;
      observe(response);
      if(!expected||expected!==id||attempt!==revision||!idle())return;
      sessionStorage.setItem(stampKey,String(Date.now()));
      refreshing=true;
      location.reload();
    }catch{
      // Missing signals, offline transitions or blocked storage must leave
      // the current workspace usable. A normal launch always revalidates it.
    }finally{
      clearTimeout(timeout);
      checking=false;
    }
  }
  setInterval(check,retryMs);
  return {observe};
})();
