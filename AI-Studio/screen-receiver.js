// This is a separate, display-only entry point. It never loads a Studio session.
(() => {
  'use strict';
  let initial=location.hash.slice(1);
  const tv=initial==='tv';
  if (initial && !tv) history.replaceState(null,'',location.pathname);
  if (window.top!==window) return;

  document.addEventListener('DOMContentLoaded', () => {
    const view=window.StudioScreenView, el=id=>document.getElementById(id);
    const screen=el('screen'), form=el('pair'), code=el('code'), verify=el('verify');
    const full=el('fullscreen'), disconnect=el('disconnect'), standby=el('standby');
    const zone=tv?'tv':'tablet';
    const host=tv?window.opener:null;
    let current=null, controlsTimer;
    document.body.dataset.zone=zone;

    function blank(status='') {
      view.clear(screen);
      verify.textContent=code.value='';
      verify.hidden=form.hidden=standby.hidden=true;
      document.body.classList.remove('pairing-open','revealed');
      el('status').textContent=status;
    }
    function prompt(title, detail, error='') {
      blank();
      el('heading').textContent=title;
      el('instruction').textContent=detail;
      el('error').textContent=error;
      standby.hidden=false;
      document.body.classList.add('pairing-open');
    }
    function pairing(error='') {
      prompt('Connect this tablet','On your laptop, open Screens and choose Tablet.',error);
      form.hidden=false;
    }
    function reveal() {
      if (standby.hidden && current) {
        document.body.classList.add('revealed');
        clearTimeout(controlsTimer);
        controlsTimer=setTimeout(()=>document.body.classList.remove('revealed'),2700);
      }
    }
    document.addEventListener('pointerdown',reveal,{passive:true});
    document.addEventListener('pointermove',e=>{if (e.pointerType==='mouse') reveal();},{passive:true});
    document.addEventListener('fullscreenchange',()=>{
      full.title=document.fullscreenElement?'Exit full screen':'Full screen';
      full.setAttribute('aria-label',full.title);
    });
    full.hidden=!document.fullscreenEnabled;
    full.onclick=async()=>{
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { el('status').textContent='Full screen is unavailable.'; }
    };

    const options=body=>({
      method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    // The visible code-entry page can announce availability, never an identity
    // or pairing code. This request is independent of the session and its polls.
    let hints=!tv && !initial, nextHint=0, hintTimer, hintRequest;
    // Only a fresh availability reply can trigger a refresh. Keep the baseline
    // for this page, and discard confirmations across activity or failed polls.
    let baseline='', candidate='', quietSince=performance.now(), activity=0, attempted=false;
    function deferRefresh() {
      quietSince=performance.now();
      candidate='';
      activity++;
    }
    function observeRelease(response,started) {
      const tag=response.headers.get('X-AVA-Release') || '';
      if (response.status!==204 || !/^[a-f0-9]{24}$/.test(tag)) return deferRefresh();
      if (attempted || tv || !hints || current || standby.hidden || form.hidden ||
          document.hidden || !navigator.onLine || location.hash) return;
      if (!baseline) baseline=tag;
      if (started!==activity || code.value || form.contains(document.activeElement) ||
          el('error').textContent || el('status').textContent) return deferRefresh();
      if (tag===baseline) { candidate=''; return; }
      if (tag!==candidate) { candidate=tag; return; }
      if (performance.now()-quietSince<60000) return;
      attempted=true;
      try { window.location.reload(); } catch { /* Home may block navigation. */ }
    }
    function pauseHints() {
      clearTimeout(hintTimer);
      if (hintRequest) {
        hintRequest.abort();
        deferRefresh();
      }
      hintRequest=null;
    }
    function available() {
      pauseHints();
      if (!hints || current || form.hidden || document.hidden || !navigator.onLine) return;
      const now=performance.now();
      if (now>=nextHint) {
        nextHint=now+20000;
        const request=hintRequest=new AbortController(), started=activity;
        fetch('/api/display',{...options({op:'available',zone:'tablet'}),signal:request.signal})
          .then(response=>{
            if (hintRequest===request) observeRelease(response,started);
          })
          .catch(()=>{if (hintRequest===request) deferRefresh();})
          .finally(()=>{if (hintRequest===request) hintRequest=null;});
      }
      hintTimer=setTimeout(available,Math.ceil(nextHint-now));
    }
    function end(reason='Disconnected.',notify=true) {
      const session=current;
      if (!session) return;
      current=null;
      blank(reason);
      disconnect.hidden=true;
      session.request?.abort();
      clearTimeout(session.expiry);
      clearInterval(session.watch);
      if (session.port) {
        if (notify) session.port.postMessage({type:'leave'});
        session.port.close();
      }
      if (notify && session.access) {
        const request=options({op:'leave',access:session.access});
        fetch('/api/display',{...request,keepalive:true}).catch(()=>{});
      }
      session.access='';
      if (!tv) {
        pairing(reason);
        available();
      }
    }
    function leave() {
      hints=false;
      pauseHints();
      end();
    }
    disconnect.onclick=leave;
    window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',()=>{
      deferRefresh();
      if (document.hidden) { pauseHints(); end(); }
      else if (!tv) available();
    });
    if (!tv) {
      for (const event of ['pointerdown','pointermove','pointerup','keydown','input','focusin','focusout']) {
        document.addEventListener(event,deferRefresh,{passive:true});
      }
      window.addEventListener('offline',()=>{deferRefresh(); pauseHints(); end('Offline. Reconnect and pair again.');});
      window.addEventListener('online',()=>{deferRefresh(); available();});
    }

    function receive(session, message) {
      const {state,revision,frame,page=0}=message||{};
      if (state==='closed') {
        hints=false;
        return end('Screen disconnected.',false);
      }
      if (state==='idle') return;
      if (!Number.isSafeInteger(revision) || revision<0 || revision<session.after) throw Error();
      if (state==='waiting') {
        if (session.approved) throw Error();
      } else if (state==='ready' || state==='clear') {
        if (tv && state!=='ready' && !session.approved) throw Error();
        blank('Screen connected.');
        session.page=0;
        session.approved=true;
      } else if (state==='show') {
        if ((tv && !session.approved) || !Number.isSafeInteger(page) || page<0 || document.hidden) throw Error();
        if (!standby.hidden) blank();
        if (!view.render(screen,frame,zone)) throw Error();
        if (page!==session.page) view.page(screen,page-session.page);
        session.page=page;
        session.approved=true;
      } else throw Error();
      session.after=revision;
      if (state!=='waiting') session.port?.postMessage({type:'ack',revision});
    }

    async function post(session, body) {
      const request=session.request=new AbortController();
      const timer=setTimeout(()=>request.abort(),22000);
      try {
        const response=await fetch('/api/display',{...options(body),signal:request.signal});
        if (!response.ok) throw Object.assign(Error(),{expired:response.status<500});
        return await response.json();
      } finally {
        clearTimeout(timer);
        session.request=null;
      }
    }
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    async function listen(session) {
      let retries=0;
      while (session===current) {
        const started=performance.now();
        let data;
        try {
          data=await post(session,{op:'listen',access:session.access,after:session.after});
        } catch (error) {
          if (session!==current) return;
          if (error.expired || !navigator.onLine || !session.approved || ++retries>2) {
            return end('Connection ended. Pair again with a new code.');
          }
          blank('Reconnecting.');
          session.after=session.page=0;
          await delay(650*retries);
          continue;
        }
        if (session!==current) return;
        const unchanged=data?.revision===session.after;
        try { receive(session,data); } catch { return end('Cannot display this view. Pair again.'); }
        if (session!==current) return;
        retries=0;
        // Acknowledge a changed revision immediately. Prevent a fast empty
        // provider response from creating an unbounded request loop.
        if (unchanged || data.state==='idle') {
          const wait=1200-(performance.now()-started);
          if (wait>0) await delay(wait);
        }
      }
    }
    async function join(value) {
      if (current || document.hidden) return;
      let digits=value.replace(/[\s-]+/g,'');
      if (!/^\d{8}$/.test(digits)) {
        el('error').textContent='Enter the eight digits shown on your laptop.';
        code.focus();
        return;
      }
      pauseHints();
      const session=current={after:0,page:0};
      prompt('Connecting','Keep Screens open on your laptop.');
      disconnect.hidden=false;
      try {
        const pending=post(session,{op:'join',code:digits,zone});
        digits=value='';
        const reply=await pending;
        if (typeof reply?.access!=='string' || !reply.access || typeof reply.verify!=='string' || !/^\d{4}$/.test(reply.verify)) throw Error();
        if (session!==current) {
          fetch('/api/display',{...options({op:'leave',access:reply.access}),keepalive:true}).catch(()=>{});
          return;
        }
        session.access=reply.access;
        prompt('Check the numbers','Confirm on your laptop only if the numbers match.');
        verify.textContent=reply.verify;
        verify.hidden=false;
        listen(session);
      } catch {
        if (session===current) end('Couldn’t connect. Check the code or get a new one.');
      }
    }
    form.onsubmit=e=>{e.preventDefault();join(code.value);};

    function localHost() {
      try { return host && !host.closed && host.location.origin===location.origin; }
      catch { return false; }
    }
    function television() {
      if (!localHost()) return blank('Open this display from the laptop.');
      prompt('TV above','Check that this window is on the TV, then confirm its position on your laptop.');
      const session=current={after:0,page:0};
      disconnect.hidden=false;
      const pulse=()=>{
        clearTimeout(session.expiry);
        session.expiry=setTimeout(()=>end('Laptop disconnected.'),22000);
      };
      pulse();
      session.watch=setInterval(()=>{if (!localHost()) end('Laptop disconnected.');},1500);
      window.addEventListener('message', event=>{
        if (session!==current || session.port || event.origin!==location.origin || event.source!==host ||
            event.data?.type!=='ava-screen-link' || event.ports.length!==1 || !localHost()) return;
        const port=session.port=event.ports[0];
        port.onmessage=({data})=>{
          if (current!==session) return;
          if (!localHost()) return end('Laptop disconnected.');
          try { receive(session,data); if (session===current) pulse(); }
          catch { end('Cannot display this view.'); }
        };
        port.onmessageerror=()=>end('Laptop disconnected.');
        port.postMessage({type:'linked'});
      });
      host.postMessage({type:'ava-screen-ready'},location.origin);
    }
    if (tv) television();
    else {
      pairing();
      // A QR link can also navigate an already-open standalone display.
      window.addEventListener('hashchange',()=>{
        deferRefresh();
        const value=location.hash.slice(1);
        history.replaceState(null,'',location.pathname);
        if (/^\d{8}$/.test(value)) {
          hints=false;
          pauseHints();
          join(value);
        }
      });
      if (/^\d{8}$/.test(initial)) join(initial);
      else available();
    }
    initial='';
  },{once:true});
})();
