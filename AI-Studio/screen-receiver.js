// This is a separate, display-only entry point. It never loads a Studio session.
(() => {
  'use strict';
  let initial=location.hash.slice(1);
  const tv=initial==='tv';
  if (initial && !tv) history.replaceState(null,'',location.pathname);
  if (window.top!==window) return;

  document.addEventListener('DOMContentLoaded', () => {
    const el=id=>document.getElementById(id);
    let view=window.StudioScreenView;
    const screen=el('screen'), form=el('pair'), code=el('code'), verify=el('verify');
    const codeToggle=el('code-toggle'), beacon=el('jupiter-link');
    const full=el('fullscreen'), disconnect=el('disconnect'), standby=el('standby');
    const tablet=el('resting-tablet');
    // WebView distinguishes the Home surface from the external browser.
    // Trust still requires a server grant for the same durable Home ticket.
    const homeViewer=!tv && /\bAndroid\b.*;\s*wv\b/i.test(navigator.userAgent);
    const zone=tv?'tv':'tablet';
    const host=tv?window.opener:null;
    let current=null, controlsTimer;
    document.body.dataset.zone=zone;

    // Keep the native status probe, release checks and frame receipts tied to
    // the empty main. The optional public cards only own their sibling.
    let emptySince=null, restTimer=null, resting=null;
    function stopResting() {
      clearTimeout(restTimer);
      restTimer=emptySince=null;
      if (!tablet) return;
      tablet.hidden=true;
      try { resting?.destroy(); } catch { /* Keep the reader available. */ }
      resting=null;
      tablet.replaceChildren();
    }
    function idleReceipt(session,revision) {
      const eligible=()=>tablet && homeViewer && session===current && session.remembered &&
        session.approved && !session.resumeAt && revision===session.after && emptySince!==null &&
        !temporary && hints && !location.hash && !location.search && !document.hidden && navigator.onLine &&
        standby.hidden && form.hidden && !disconnect.hidden && !screen.hasChildNodes();
      if (!eligible()) return stopResting();
      if (resting || restTimer!==null || !window.StudioRestingCards?.mount) return;
      restTimer=setTimeout(()=>{
        restTimer=null;
        if (!eligible()) return;
        try {
          tablet.hidden=false;
          resting=window.StudioRestingCards.mount(tablet,'tablet');
          if (typeof resting?.destroy!=='function') stopResting();
        } catch { stopResting(); }
      },Math.max(0,12000-(performance.now()-emptySince)));
    }
    function blank(status='',connected=false) {
      stopResting();
      view.clear(screen);
      // The Android status probe and idle reader updates require an empty main.
      if (beacon) beacon.hidden=!connected;
      verify.textContent=code.value='';
      verify.hidden=form.hidden=codeToggle.hidden=standby.hidden=true;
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
    const defaultTitle=el('heading').textContent, defaultDetail=el('instruction').textContent;
    function pairing(error='',manual=false) {
      if (manual) prompt('Connect with a code','On your laptop, open Screens and get a code for this tablet.',error);
      else if (!hints) prompt('Tablet disconnected',error || 'Reopen Home to reconnect automatically.');
      else if (!navigator.onLine) prompt('You’re offline','Connect to your home Wi-Fi to look for Jupiter.');
      else prompt(defaultTitle,defaultDetail,error);
      form.hidden=!manual;
      codeToggle.hidden=false;
      codeToggle.textContent=manual?'Back to Home':'Use a code instead';
      codeToggle.setAttribute('aria-expanded',String(manual));
    }
    codeToggle.onclick=()=>{
      if (tv || current || standby.hidden) return;
      pairing('',form.hidden);
      if (!form.hidden) code.focus();
      else codeToggle.focus();
    };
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
    // The only durable value is the revocable Home ticket. A blocked or
    // unavailable database leaves it in memory for this page only.
    function homeStorage(value) {
      return new Promise((resolve,reject)=>{
        let db, transaction, done=false;
        function finish(ok,result) {
          if (done) return;
          done=true;
          clearTimeout(timeout);
          if (!ok) {
            try { transaction?.abort(); } catch { /* Already finished. */ }
          }
          db?.close();
          if (ok) resolve(result);
          else reject(Error());
        }
        const timeout=setTimeout(()=>finish(false),1200);
        try {
          const open=indexedDB.open('ava-display-home',1);
          open.onerror=open.onblocked=()=>finish(false);
          open.onupgradeneeded=()=>{
            if (done) return open.transaction.abort();
            open.result.createObjectStore('home');
          };
          open.onsuccess=()=>{
            db=open.result;
            if (done) return db.close();
            try {
              transaction=db.transaction('home','readwrite');
              const store=transaction.objectStore('home');
              const req=value===undefined ? store.get('ticket') : store.put(value,'ticket');
              transaction.onabort=()=>finish(false);
              transaction.oncomplete=()=>finish(true,req.result);
            } catch { finish(false); }
          };
        } catch { finish(false); }
      });
    }
    const validTicket=value=>typeof value==='string' && value.length<=320 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(value);
    let ticket='', storedTicket='', temporary=false, storageReady;
    let hints=!tv && !initial, nextHint=0, hintTimer, hintRequest;
    const waiting=()=>hints && !current && !standby.hidden && !document.hidden && navigator.onLine && !location.hash;
    const homeIdle=()=>waiting() && form.hidden && !el('error').textContent;
    function homeReply(reply,response) {
      const {state,ticket:issued,phrase,access}=reply||{};
      if (!validTicket(issued) || !['manual','match','remembered','connect'].includes(state) ||
          (state==='match' && (typeof phrase!=='string' || !/^[A-Z][a-z]{2,6}(?: [A-Z][a-z]{2,6}){2}$/.test(phrase))) ||
          (state==='connect' && (typeof access!=='string' || !access || access.length>512 || access===issued))) throw Error();
      if (!homeIdle()) {
        if (state==='connect') release(access);
        return;
      }
      if (issued!==ticket) {
        ticket=issued;
        if (!temporary) homeStorage(ticket).then(()=>{storedTicket=issued;}).catch(()=>{temporary=true;});
      }
      if (state==='connect') {
        // A valid connect consumes this hint before available() can observe it.
        baseline ||= releaseTag(response);
        pauseHints();
        const session=current={automatic:true,remembered:!temporary && storedTicket===issued,access,after:0,page:0};
        prompt('Connecting to Jupiter','Checking the display connection.');
        disconnect.hidden=false;
        listen(session);
        return;
      }
      const title=state==='match' ? phrase : state==='remembered' ? 'Tablet remembered' : defaultTitle;
      if (el('heading').textContent!==title) {
        el('heading').textContent=title;
        el('instruction').textContent=state==='match' ? 'Compare these three words in AI BOX under Screens.' :
          state==='remembered' ? 'Waiting for Jupiter to open a display connection.' : defaultDetail;
      }
    }
    // Keep the original shell stamp even if the reader can update independently.
    // A full page reload is only safe between sessions.
    let baseline='', candidate='', quietSince=performance.now(), activity=0, attempted=false;
    const triedReaders=new Set();
    let loadingReader=false;
    function deferRefresh() {
      quietSince=performance.now();
      candidate='';
      activity++;
    }
    function releaseTag(response) {
      const tag=response.headers.get('X-AVA-Release') || '';
      return /^[a-f0-9]{24}$/.test(tag) ? tag : '';
    }
    function observeRelease(response,started,listening=false) {
      const tag=releaseTag(response);
      if (!tag) return deferRefresh();
      if (tv || (!listening && (attempted || !waiting()))) return;
      if (!baseline) baseline=tag;
      if (listening) {
        const next=started===activity && tag!==baseline ? tag : '';
        if (next===candidate) return next;
        candidate=next;
        activity++; // Invalidate an in-flight reader, including on rollback.
        return;
      }
      if (started!==activity || !form.hidden || code.value || form.contains(document.activeElement) ||
          el('error').textContent || el('status').textContent) return deferRefresh();
      if (tag===baseline) { candidate=''; return; }
      if (tag!==candidate) { candidate=tag; return; }
      if (performance.now()-quietSince<60000) return;
      attempted=true;
      try { window.location.reload(); } catch { /* Home may block navigation. */ }
    }
    // The APK permits only these exact asset paths. Stage without blocking the
    // next listen or applying new styles to a view that arrives during the load.
    async function updateReader(session,tag) {
      const revision=session.after, start=activity;
      const safe=()=>session===current && session.automatic && session.approved && !session.resumeAt &&
        session.after===revision && start===activity && tag===candidate && performance.now()-quietSince>=60000 &&
        hints && !location.hash && !document.hidden && navigator.onLine && standby.hidden && form.hidden &&
        !code.value && !screen.hasChildNodes();
      if (loadingReader || triedReaders.has(tag) || !safe()) return;
      const previous=document.querySelector('link[rel="stylesheet"][href="/screen-view.css"]');
      if (!previous) return;
      triedReaders.add(tag);
      loadingReader=true;
      const link=document.createElement('link'), script=document.createElement('script');
      link.rel='stylesheet';
      link.media='not all';
      link.href='/screen-view.css';
      script.dataset.stage='reader';
      script.src='/screen-view.js';
      function load(node) {
        return new Promise((resolve,reject)=>{
          const timeout=setTimeout(reject,12000);
          node.onload=node.onerror=event=>{
            clearTimeout(timeout);
            // Older scripts write the global, even when a late load was discarded.
            if (node===script && window.StudioScreenView!==view) {
              window.StudioScreenView=view;
              return reject();
            }
            if (event.type==='load') resolve();
            else reject();
          };
          document.head.append(node);
        });
      }
      try {
        await load(link);
        const layout=link.sheet.cssRules[0].style.getPropertyValue('--ava-layout').trim();
        if (!/^campaign-[1-9]\d{0,4}$/.test(layout) || !safe()) return;
        await load(script);
        const next=script.avaView;
        if (!safe() || next?.layout!==layout || !['render','clear','page'].every(k=>typeof next[k]==='function')) return;
        link.media='all';
        previous.remove();
        view=window.StudioScreenView=next;
      } catch { /* A failed pair leaves the original reader active. */ }
      finally {
        script.remove();
        if (link.media!=='all') link.remove();
        loadingReader=false;
      }
    }
    function pauseHints() {
      clearTimeout(hintTimer);
      if (hintRequest) {
        hintRequest.abort();
        deferRefresh();
      }
      hintRequest=null;
    }
    async function available() {
      pauseHints();
      if (!waiting()) return;
      const remaining=nextHint-performance.now();
      if (remaining>0) {
        hintTimer=setTimeout(available,Math.ceil(remaining));
        return;
      }
      const request=hintRequest=new AbortController(), started=activity;
      try {
        storageReady ||= homeStorage().then(saved=>{
          if (validTicket(saved)) ticket=storedTicket=saved;
        }).catch(()=>{temporary=true;});
        await storageReady;
        if (hintRequest!==request || !waiting()) return;
        const home=homeIdle(), body={op:'available',zone:'tablet'};
        if (home && ticket) body.ticket=ticket;
        if (home && temporary) body.temporary=true;
        const init=options(body);
        if (home) init.headers['X-AVA-Home']='1';
        nextHint=performance.now()+20000;
        hintTimer=setTimeout(available,20000);
        const response=await fetch('/api/display',{...init,signal:request.signal});
        if (response.status===200 && home) {
          const reply=await response.json();
          if (hintRequest===request) homeReply(reply,response);
        } else if (response.status!==204) throw Error();
        else if (hintRequest===request && homeIdle()) {
          el('heading').textContent=defaultTitle;
          el('instruction').textContent=defaultDetail;
        }
        if (hintRequest===request) observeRelease(response,started);
      } catch { if (hintRequest===request) deferRefresh(); }
      finally { if (hintRequest===request) hintRequest=null; }
    }
    function release(access) {
      fetch('/api/display',{...options({op:'leave',access}),keepalive:true}).catch(()=>{});
    }
    function end(reason='',notify=true) {
      const session=current;
      if (!session) return;
      current=null;
      blank(reason || 'Disconnected.');
      disconnect.hidden=true;
      session.request?.abort();
      clearTimeout(session.expiry);
      clearInterval(session.watch);
      if (session.port) {
        if (notify) session.port.postMessage({type:'leave'});
        session.port.close();
      }
      if (notify && session.access) release(session.access);
      session.access='';
      if (!tv) {
        pairing(session.automatic ? '' : reason,!session.automatic && hints);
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
      window.addEventListener('offline',()=>{
        deferRefresh();
        pauseHints();
        if (current) end('Offline. Reconnect and pair again.');
        else if (hints && form.hidden) pairing();
      });
      window.addEventListener('online',()=>{
        deferRefresh();
        if (hints && !current && form.hidden) pairing();
        available();
      });
    }

    function receive(session, message) {
      const {state,revision,frame,page=0}=message||{};
      if (state==='closed') {
        if (!session.automatic) hints=false;
        return end(tv?'Screen disconnected.':'',false);
      }
      // A Home grant must begin with a fresh, blank connection. No frame
      // may be rendered until we have acknowledged its ready revision.
      if (session.automatic && !session.approved && (state!=='ready' || revision!==2)) throw Error();
      if (session.resumeAt && (revision<session.resumeAt ||
          !(state==='ready' && revision===2 || state==='clear' && revision>2))) throw Error();
      if (state==='idle') {
        if (session.remembered) idleReceipt(session,revision);
        return;
      }
      if (!Number.isSafeInteger(revision) || revision<0 || revision<session.after) throw Error();
      if (session.automatic && revision===session.after) throw Error();
      if (state==='waiting') {
        if (session.approved) throw Error();
      } else if (state==='ready' || state==='clear') {
        if (tv && state!=='ready' && !session.approved) throw Error();
        blank('Screen connected.',session.automatic===true);
        session.review=false;
        if (session.remembered && homeViewer) emptySince=performance.now();
        session.page=0;
        session.approved=true;
      } else if (state==='show') {
        if ((tv && !session.approved) || !Number.isSafeInteger(page) || page<0 || document.hidden) throw Error();
        stopResting();
        if (beacon) beacon.hidden=true;
        if (!standby.hidden) blank();
        if (!view.render(screen,frame,zone)) throw Error();
        session.review=Array.isArray(frame.reviewClock)&&!!screen.querySelector('[data-review="tablet"]');
        if (page!==session.page) view.page(screen,page-session.page);
        session.page=page;
        session.approved=true;
      } else throw Error();
      session.after=revision;
      if (state!=='waiting') session.port?.postMessage({type:'ack',revision});
    }

    async function post(session, body) {
      const request=session.request=new AbortController();
      const started=activity;
      const timer=setTimeout(()=>request.abort(),22000);
      try {
        const response=await fetch('/api/display',{...options(body),signal:request.signal});
        if (!response.ok) throw Object.assign(Error(),{
          expired:response.status<500, transient:response.status===503 || response.status===504
        });
        const reply=await response.json();
        if (session===current && session.automatic && body.op==='listen') {
          const tag=observeRelease(response,started,true);
          if (tag && reply?.state==='idle' && reply.revision===session.after) void updateReader(session,tag);
        }
        return reply;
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
          const request={op:'listen',access:session.access,after:session.after};
          // Piggyback a few measured integers on an existing Home poll.
          if(homeViewer&&session.remembered&&session.review){
            const info=view.reviewGeometry?.(screen);
            if(info)request.geometry=info;
          }
          data=await post(session,request);
        } catch (error) {
          if (session!==current) return;
          if (session.automatic) deferRefresh();
          // One retry for an already blank Home display. Never restore a
          // visible view or accept a frame as the resynchronization reply.
          if (session.automatic && (retries || screen.hasChildNodes() ||
              !(error.transient || error.name==='AbortError'))) return end();
          if (error.expired || !navigator.onLine || !session.approved || ++retries>2) {
            return end('Connection ended. Pair again with a new code.');
          }
          blank('Reconnecting.');
          if (session.automatic) session.resumeAt=session.after;
          session.after=session.page=0;
          await delay(650*retries);
          continue;
        }
        if (session!==current) return;
        const unchanged=data?.revision===session.after;
        try { receive(session,data); } catch { return end('Cannot display this view. Pair again.'); }
        if (session!==current) return;
        if (session.resumeAt) session.resumeAt=0;
        else retries=0;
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
          release(reply.access);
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
        stopResting();
        deferRefresh();
        const value=location.hash.slice(1);
        history.replaceState(null,'',location.pathname);
        if (/^\d{8}$/.test(value)) {
          hints=false;
          pauseHints();
          if (current?.automatic) end();
          join(value);
        }
      });
      if (/^\d{8}$/.test(initial)) join(initial);
      else available();
    }
    initial='';
  },{once:true});
})();
