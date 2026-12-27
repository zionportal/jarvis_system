// Local extended windows use a MessagePort. Standalone displays use an expiring
// read-only grant. Neither path receives a Studio session or a remote control API.
window.StudioScreenLinks=(()=>{
  'use strict';
  const names={tv:'TV',tablet:'Tablet'};
  const links=new Map();
  const current=l=>links.get(l.zone)===l;
  const publish=()=>window.dispatchEvent(new Event('studio-screens'));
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
  function init(zone,local){
    if(!window.studioSession.signedIn)throw Error('Sign in to Studio before connecting a display.');
    if(!names[zone]||links.has(zone))throw Error('Disconnect this screen before pairing again.');
    const l={zone,local,phase:'starting',page:0,version:0,ready:false};
    links.set(zone,l);
    l.expiry=setTimeout(()=>drop(l,'Pairing expired. Start again when the display is ready.'),180000);
    publish();
    return l;
  }
  async function check(l){
    if(!current(l))return;
    try{
      const info=await rpc(l,'check');
      if(!current(l))return;
      if(info.verify&&!l.ready&&l.phase==='code'){
        l.phase='verify';l.verify=info.verify;l.code=l.qr=null;publish();
      }
      if(l.ready&&!info.connected)return drop(l,names[l.zone]+' lost its connection.');
    }catch{
      if(l.phase!=='approving')return drop(l,names[l.zone]+' disconnected. Pair again to continue.');
    }
    if(current(l))l.timer=setTimeout(()=>check(l),l.ready?16000:2500);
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
  async function approve(l){
    if(!current(l)||l.phase!=='verify')return;
    l.phase='approving';publish();
    try{
      if(l.local)await localSend(l,'ready');
      else await rpc(l,'approve',{verify:l.verify});
      if(!current(l))return;
      l.phase='connected';l.ready=true;l.verify=null;
      clearTimeout(l.expiry);
      if(!l.local)l.expiry=setTimeout(()=>drop(l,'Display session ended.'),8*3600000);
      publish();
    }catch{drop(l,'Could not verify the display. Pair it again.');}
  }
  async function send(l,op,value){
    if(!l||!current(l)||!l.ready)throw Error('The screen is disconnected.');
    if(l.sending)throw Error('A display update is in progress. Please try again.');
    l.sending=true;
    const frame=op==='show'?value:op==='page'?l.frame:null;
    const page=op==='page'?Math.max(0,Math.min(100,l.page+value)):0;
    try{
      if(l.local)await localSend(l,frame?'show':'clear',frame,page);
      else await rpc(l,op,op==='show'?{frame}:op==='page'?{delta:value}:{});
      if(!current(l))throw Error();
      l.frame=frame;l.page=page;
      if(op!=='page')l.context=null;
      publish();
    }catch{
      drop(l);
      throw Error(names[l.zone]+' did not confirm receipt. Check the display and pair again.');
    }finally{l.sending=false;}
  }
  function endAll(){
    for(const l of links.values())drop(l,'',true);
  }
  window.addEventListener('pagehide',endAll);
  window.addEventListener('studio-session',({detail})=>{if(!detail.signedIn)endAll();});
  return {get:zone=>links.get(zone),pair,local,approve,position,send,drop,endAll};
})();
