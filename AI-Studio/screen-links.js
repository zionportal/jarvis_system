// Local extended windows use a MessagePort. Standalone displays use an expiring
// read-only grant. Neither path receives a Studio session or a remote control API.
window.StudioScreenLinks=(()=>{
  'use strict';
  const names={tv:'TV',tablet:'Tablet'};
  const links=new Map();
  const current=l=>links.get(l.zone)===l;
  const publish=()=>window.dispatchEvent(new Event('studio-screens'));
  // The desktop user agent selects the ambient UI only. Authorization and
  // ownership of each link are always checked on the server and by Jupiter.
  const desktop=/\bElectron\/\d/i.test(navigator.userAgent);
  const zones=Object.keys(names);
  const states=['offline','available','waiting','ready','quiet','elsewhere'];
  const suspended=new Set();
  let offers={};
  let snapshot={}, observed=0, probe, timer, failures=0, paused=false;
  const fresh=()=>observed>0&&Date.now()-observed<30000&&navigator.onLine;
  const home=zone=>desktop&&fresh()?offers[zone]:undefined;
  const usable=l=>!!l?.ready&&(l.local?!l.win.closed:!l.quiet&&!l.missed&&navigator.onLine&&(!desktop||fresh()));
  function status(zone){
    if(zone==='jupiter')return fresh()?'ready':failures||!navigator.onLine?'unknown':'checking';
    const l=links.get(zone);
    if(l){
      if(!l.ready)return l.phase;
      if(usable(l))return 'ready';
      return l.quiet?'quiet':'unknown';
    }
    return fresh()?snapshot[zone]||'offline':'unknown';
  }
  function changed(){window.dispatchEvent(new Event('studio-presence'));}
  function pause(){
    clearTimeout(timer);
    pendingEvents=null;
    probe?.controller.abort();probe=null;
    offers={};snapshot={};observed=failures=0;
    changed();
  }
  let lastRoy='', lastEvents='', pendingEvents;
  // Never carry a receipt across other work, even if the desk becomes idle again.
  const cancelEvents=()=>{pendingEvents=null;};
  // A refresh of Home can announce the same page. Preserve the original
  // panel across that notification only, never a user navigation or edit.
  window.addEventListener('workspace-page',e=>{
    if(e.detail!=='overview'||window.workspacePage?.()!=='overview')cancelEvents();
  });
  window.addEventListener('click',e=>{
    if(e.isTrusted&&e.target?.closest?.('[data-page],[data-go]'))cancelEvents();
  },true);
  window.addEventListener('input',e=>{
    if(!e.isTrusted&&e.target?.matches?.('input[type=range],input[type=hidden]')&&
       !e.target.getClientRects().length)return;
    cancelEvents();
  },true);
  // The tower can request one local, synthetic Events preview on an empty
  // desk. No frame, URL, workspace name or arbitrary command comes from it.
  async function receiveEvents(id,held,hosts,clock){
    if(id===lastEvents||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return;
    const versions=held.map(l=>l?.version);
    const stillHere=()=>desktop&&!paused&&!document.hidden&&window.studioSession?.signedIn&&
      held.every((l,i)=>l?.home&&current(l)&&l.host===hosts[l.zone]&&l.version===versions[i]&&usable(l)&&
        home(l.zone)?.saved&&!l.frame&&!l.sending);
    const desk=window.studioResting;
    if(!stillHere()||!window.studioScreens.canLaunchRoy()||!desk?.canReview())return;
    lastEvents=id;
    if(!desk.previewEvents(clock))return;
    const review=document.querySelector('.rd-review [data-review="laptop"]');
    const until=Date.now()+20000;
    const visible=()=>{
      if(!stillHere()||!desk.reviewing||!review?.isConnected||Date.now()>=until||
         window.workspacePage()!=='overview'||window.desktopVoice?.isAsking?.()||
         document.querySelector('dialog[open],body.sc-park,#desktop-voice-menu:not([hidden])'))return false;
      const boxes=review.querySelectorAll('.sv-ag-box');
      return boxes.length>0&&[...boxes].every(b=>{
        const r=b.getBoundingClientRect();
        return r.width>0&&r.height>0&&r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;
      });
    };
    const receipt=pendingEvents={id,visible,painted:false};
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(pendingEvents!==receipt)return;
    if(!visible()){
      pendingEvents=null;
      if(review?.isConnected)desk.endReview();
      return;
    }
    receipt.painted=true;
    const reply=await window.studioSession.request('screen-pair',{
      op:'presence',hosts,desk:'busy',events:id
    },{signal:AbortSignal.timeout(8500)});
    // Away from Home the API can return ordinary lights without forwarding
    // the owner-only receipt. A lost reply also leaves one guarded retry.
    if(pendingEvents===receipt&&zones.every(z=>reply?.[z]==='ready'&&reply.home?.[z]?.saved))
      pendingEvents=null;
  }
  async function receiveRoy(id,held,hosts){
    if(id===lastRoy||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return;
    const attached=()=>!paused&&window.studioSession?.signedIn&&zones.every((z,i)=>
      held[i]===links.get(z)&&(!held[i]||held[i].host===hosts[z]&&held[i].home));
    if(!attached())return;
    lastRoy=id;
    const state=await window.studioScreens.launchRoy(!hosts.tv);
    if(!attached())return;
    await window.studioSession.request('screen-pair',{
      op:'presence',hosts,desk:'busy',receipt:{id,state}
    },{signal:AbortSignal.timeout(8500)});
  }
  function survey(){
    if(paused||!window.studioSession?.signedIn)return Promise.resolve();
    if(probe)return probe.promise;
    clearTimeout(timer);
    if(!navigator.onLine){pause();return Promise.resolve();}
    const controller=new AbortController(), started=Date.now();
    const attempt=probe={controller};
    const held=zones.map(z=>links.get(z));
    const hosts={};
    for(const l of held)if(l?.host)hosts[l.zone]=l.host;
    const msg={op:'presence',hosts};
    if(desktop&&!document.hidden&&hosts.tablet&&held.every(l=>!l||l.home&&l.host)&&window.studioScreens?.canLaunchRoy)
      msg.desk=window.studioScreens.canLaunchRoy(!hosts.tv)?'ready':'busy';
    if(msg.desk==='ready'&&hosts.tv&&window.studioResting?.canReview())msg.events='ready';
    // A second survey can race the two animation frames. An ordinary busy
    // message revokes the outstanding offer. Observe the links only until
    // this same visible panel has painted, without acknowledging it early.
    if(msg.desk==='busy'&&pendingEvents&&!pendingEvents.painted&&pendingEvents.visible())
      delete msg.desk;
    // Reuse one normal heartbeat. Jupiter consumes the same offer only once.
    if(pendingEvents?.painted){
      if(msg.desk==='busy'&&pendingEvents.visible())msg.events=pendingEvents.id;
      pendingEvents=null;
    }
    // Report only a visible layout code, never DOM text, appointments or drafts.
    if(msg.desk==='busy'&&!msg.events&&!document.querySelector('dialog[open],body.sc-park')){
      const stage=document.querySelector('.rd-review [data-review="laptop"] .sv-ag-stage');
      const layout=stage?.dataset.variant;
      if(window.studioResting?.reviewing&&stage?.getClientRects().length&&
          ['focus','timeline','stack','columns'].includes(layout)){
        msg.view='events-'+layout;
        const geometry=window.StudioScreenView?.reviewGeometry?.(document.querySelector('.rd-review'));
        if(geometry)msg.geometry=geometry;
      }
      else if(document.querySelector('.cp-surface.cp-board')?.getClientRects().length)msg.view='campaign';
    }
    const timeout=setTimeout(()=>controller.abort(),8500);
    attempt.promise=(async()=>{
      try{
        const data=await window.studioSession.request('screen-pair',msg,{signal:controller.signal});
        if(probe!==attempt)return;
        if(controller.signal.aborted||Date.now()-started>9000||!zones.every(z=>states.includes(data?.[z])))throw Error();
        const previous=JSON.stringify(offers);
        offers=desktop&&data.home||{};
        snapshot={};observed=started;failures=0;
        for(const [i,z] of zones.entries()){
          const l=links.get(z);
          // Never transfer readiness across a disconnect, another window or
          // an approval racing a snapshot that was taken before it.
          if(l!==held[i]||l?.local)continue;
          if(!l){
            if(['offline','available','elsewhere'].includes(data[z]))snapshot[z]=data[z];
            const offer=home(z);
            if(offer?.saved&&offer.tag&&data[z]==='available'&&!suspended.has(z)&&!document.hidden)
              connectHome(z,'resume',offer.tag).catch(()=>{});
          }else if(l.ready&&hosts[z]===l.host&&l.approvedAt<started){
            if(data[z]==='ready'||data[z]==='quiet')l.quiet=data[z]==='quiet';
            else drop(l,names[z]+' disconnected.');
          }
        }
        if(previous!==JSON.stringify(offers))publish();
        if(msg.desk==='ready'&&data.roy&&Object.keys(hosts).every(z=>data[z]==='ready'&&home(z)?.saved))
          receiveRoy(data.roy,held,hosts).catch(()=>{});
        else if(msg.events==='ready'&&data.events&&!data.roy)
          receiveEvents(data.events,held,hosts,data.reviewClock).catch(()=>{});
      }catch{
        if(probe!==attempt)return;
        observed=0;snapshot={};offers={};failures++;
      }finally{
        clearTimeout(timeout);
        if(probe===attempt){
          probe=null;changed();
          if(desktop&&!document.hidden&&!paused&&window.studioSession.signedIn)
            timer=setTimeout(survey,failures?Math.min(60000,5000*2**Math.min(4,failures-1)):12000);
        }
      }
    })();
    return attempt.promise;
  }
  function watch(){
    if(desktop&&!document.hidden&&window.studioSession?.signedIn)survey();
  }
  window.addEventListener('online',watch);
  window.addEventListener('offline',pause);
  window.addEventListener('focus',()=>{if(!fresh()||Date.now()-observed>5000)watch();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){clearTimeout(timer);cancelEvents();}
    else{changed();watch();}
  });
  window.addEventListener('pageshow',()=>{paused=false;if(!fresh())watch();});
  const rpc=(l,op,extra={})=>window.studioSession.request('screen-pair',
    {op,zone:l.zone,...(l.host?{host:l.host}:{}),...extra});
  const stop=(l,leaving)=>{
    if(!l.host)return;
    if(leaving){
      fetch('/api/workspace',{method:'POST',cache:'no-store',credentials:'same-origin',keepalive:true,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'screen-pair',op:'stop',zone:l.zone,host:l.host})}).catch(()=>{});
    }else rpc(l,'stop').catch(()=>{});
  };
  function drop(l,message='',leaving=false){
    if(!current(l))return;
    links.delete(l.zone);
    delete snapshot[l.zone];
    if(offers[l.zone]?.tag)offers[l.zone]={saved:offers[l.zone].saved};
    clearTimeout(l.timer);
    clearTimeout(l.expiry);
    clearInterval(l.beat);
    l.cleanup?.();
    try{l.port?.postMessage({state:'closed'});l.port?.close();}catch{}
    l.fail?.();
    if(l.win&&!l.win.closed)try{l.win.close();}catch{}
    stop(l,leaving);
    l.frame=l.verify=l.code=l.qr=l.host=l.context=null;
    window.dispatchEvent(new CustomEvent('studio-screen-ended',{detail:{zone:l.zone,message}}));
    publish();
  }
  function init(zone,local,homeLink=false){
    if(!window.studioSession.signedIn)throw Error('Sign in to Studio before connecting a display.');
    if(!names[zone]||links.has(zone))throw Error('Disconnect this screen before pairing again.');
    const l={zone,local,home:homeLink,phase:homeLink?'connecting':'starting',page:0,version:0,ready:false};
    links.set(zone,l);
    l.expiry=homeLink?setTimeout(()=>drop(l,names[zone]+' did not reconnect.'),60000)
      :setTimeout(()=>drop(l,'Pairing expired. Start again when the display is ready.'),180000);
    publish();
    return l;
  }
  function resetView(l){
    // A browser reload can replace the reader without replacing its host link.
    // Invalidate requests that started before this blank connection.
    l.resetAt=++l.version;
    l.frame=l.context=null;l.page=0;l.allow=false;
    const message=names[l.zone]+' reconnected. Choose a view to share again.';
    window.dispatchEvent(new CustomEvent('studio-screen-ended',{detail:{zone:l.zone,message}}));
    publish();
    return message;
  }
  async function check(l){
    if(!current(l))return;
    const ready=l.ready,version=l.version;
    try{
      const info=await rpc(l,'check');
      if(!current(l))return;
      if(l.home&&!l.ready&&info.connected)connected(l);
      if(info.verify&&!l.ready&&l.phase==='code'){
        l.phase='verify';l.verify=info.verify;l.code=l.qr=null;publish();
      }
      if(ready&&!info.connected)return drop(l,names[l.zone]+' lost its connection.');
      if(l.missed){l.missed=false;changed();}
      if(ready&&info.reset&&l.frame&&!l.sending&&version===l.version)resetView(l);
    }catch{
      if(!current(l))return;
      if(ready&&!l.missed){
        l.missed=true;changed();
        l.timer=setTimeout(()=>check(l),3500);
        return;
      }
      if(l.phase!=='approving'&&ready===l.ready)return drop(l,names[l.zone]+' disconnected.'+
        (l.home?'':' Pair again to continue.'));
    }
    if(current(l))l.timer=setTimeout(()=>check(l),l.ready?16000:2500);
  }
  // This window only ever claims a fresh, blank link. Returning receivers
  // acknowledge it before the controller can request a view.
  async function connectHome(zone,op,tag){
    const offer=home(zone);
    if(!tag||offer?.tag!==tag||offer.saved!==(op==='resume')||document.hidden)
      throw Error('The display changed. Check the screen again.');
    const l=init(zone,false,true);
    try{
      const result=await rpc(l,op,{tag});
      l.host=result.host;
      if(!current(l)){stop(l);return;}
      if(!/^[a-f0-9]{32}$/.test(l.host))throw Error('Check your display and try again.');
      suspended.delete(zone);
      offers[zone]={saved:!offer.temporary};
      l.timer=setTimeout(()=>check(l),2500);
      publish();
    }catch(error){
      drop(l);
      throw error;
    }
  }
  function disconnect(zone){
    suspended.add(zone);
    const l=links.get(zone);
    if(l)drop(l);
    else publish();
  }
  async function reconnect(zone){
    suspended.delete(zone);
    const offer=home(zone);
    if(offer?.saved&&offer.tag)await connectHome(zone,'resume',offer.tag);
    else publish();
  }
  async function forget(zone){
    if(!home(zone)?.saved)throw Error('Check your Home connection before forgetting this screen.');
    const result=await rpc({zone},'forget');
    if(!result.ok)throw Error('Could not forget this display.');
    suspended.add(zone);
    delete offers[zone];
    const l=links.get(zone);
    if(l?.home)drop(l);
    else publish();
    watch();
  }
  async function pair(zone){
    const l=init(zone,false);
    try{
      const result=await rpc(l,'start');
      l.host=result.host;
      if(!current(l)){stop(l);return;}
      l.code=result.code;l.qr=result.qr;l.phase='code';
      publish();
      l.timer=setTimeout(()=>check(l),2500);
    }catch(e){drop(l,e.message);}
  }

  function local(){
    const l=init('tv',true);
    try{
      const child=window.open('/screen.html#tv','_blank','popup,width=1100,height=680');
      if(!child)throw Error('Allow pop-ups for Studio, then open the TV window again.');
      l.win=child;
      const link=event=>{
        if(!current(l)||event.source!==child||event.origin!==location.origin||event.data?.type!=='ava-screen-ready'||l.port)return;
        const channel=new MessageChannel();
        l.port=channel.port1;
        l.port.onmessage=({data})=>{
          if(!current(l))return;
          if(data?.type==='linked'&&l.phase==='starting'){
            l.phase='verify';publish();
          }else if(data?.type==='leave')drop(l,'The TV window closed.');
          else if(data?.type==='ack'&&data.revision===l.version)l.receipt?.();
        };
        child.postMessage({type:'ava-screen-link'},location.origin,[channel.port2]);
      };
      window.addEventListener('message',link);
      l.cleanup=()=>window.removeEventListener('message',link);
      l.beat=setInterval(()=>{
        if(child.closed)return drop(l,'The TV window closed.');
        if(l.automatic&&screen.isExtended===false)return drop(l,'Windows is no longer extending the TV.');
        l.port?.postMessage({state:'idle'});
      },4500);
    }catch(e){drop(l,e.message);}
  }
  async function position(){
    const l=links.get('tv');
    if(!l?.win||l.win.closed)throw Error('Open the TV window first.');
    if(!window.getScreenDetails)throw Error('Drag the empty TV window onto the extended display.');
    let screens;
    try{screens=await window.getScreenDetails();}
    catch{throw Error('Drag the empty window onto the TV or allow window management for this site.');}
    if(!current(l))return;
    const others=screens.screens.filter(s=>s!==screens.currentScreen);
    const above=others.filter(s=>s.top<screens.currentScreen.top);
    const tv=above.length===1?above[0]:others.length===1?others[0]:null;
    if(!tv)throw Error('Check Windows + P → Extend, then drag the empty window to your TV.');
    l.win.moveTo(tv.availLeft,tv.availTop);
    l.win.resizeTo(tv.availWidth,tv.availHeight);
    l.automatic=true;
    l.win.focus();
  }
  function localSend(l,state,frame,page){
    if(!l.port||l.win.closed)return Promise.reject(Error('The TV window closed.'));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>l.fail?.(),3500);
      const finish=()=>{clearTimeout(timer);l.fail=l.receipt=null;};
      l.fail=()=>{finish();reject(Error('The TV did not confirm receipt.'));};
      l.receipt=()=>{finish();resolve();};
      l.port.postMessage({state,revision:++l.version,frame,page});
    });
  }
  function connected(l){
    l.phase='connected';l.ready=true;l.verify=null;l.approvedAt=Date.now();
    clearTimeout(l.expiry);
    if(!l.local)l.expiry=setTimeout(()=>drop(l,'Display session ended.'),8*3600000);
    publish();
    if(!l.local)watch();
  }
  async function approve(l){
    if(!current(l)||l.phase!=='verify')return;
    l.phase='approving';publish();
    try{
      if(l.local)await localSend(l,'ready');
      else await rpc(l,'approve',{verify:l.verify});
      if(!current(l))return;
      connected(l);
    }catch{drop(l,'Could not verify the display. Pair it again.');}
  }
  async function send(l,op,value,reviewed=false){
    if(!l||!current(l)||!l.ready||(op!=='clear'&&!usable(l)))throw Error('The screen is disconnected.');
    if(l.sending)throw Error('A display update is in progress. Please try again.');
    l.sending=true;
    const frame=op==='show'?value:op==='page'?l.frame:null;
    const page=op==='page'?Math.max(0,Math.min(100,l.page+value)):0;
    let reset=false;
    try{
      if(l.local)await localSend(l,frame?'show':'clear',frame,page);
      else{
        l.version++;
        const extra=op==='show'?{frame,reviewed}:op==='page'?{delta:value}:{};
        const result=await rpc(l,op,extra);
        if(result?.reset){reset=true;throw Error();}
      }
      if(!current(l))throw Error();
      l.frame=frame;l.page=page;
      if(op!=='page')l.context=null;
      publish();
    }catch{
      if(reset&&current(l))throw Error(resetView(l));
      drop(l);
      throw Error(names[l.zone]+' did not confirm receipt. Check the display and try again.');
    }finally{l.sending=false;}
  }
  function endAll(){
    pause();
    for(const l of links.values())drop(l,'',true);
  }
  window.addEventListener('pagehide',()=>{paused=true;endAll();});
  window.addEventListener('studio-session',({detail})=>{if(!detail.signedIn)endAll();else watch();});
  return {get:zone=>links.get(zone),pair,local,approve,position,send,drop,endAll,desktop,status,survey,usable,
    home,connectHome,reconnect,disconnect,forget,isPaused:zone=>suspended.has(zone)};
})();
