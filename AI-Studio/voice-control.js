(() => {
  const el=id=>document.getElementById(id);
  const button=el('desktop-voice'), chat=el('desktop-chat'), label=el('desktop-voice-label');
  const status=el('desktop-voice-status'), toggle=el('desktop-options'), menu=el('desktop-voice-menu');
  const question=el('desktop-question');
  // The label temporarily changes to "Listening…" or "Cancel" during a request.
  const assistantName=label.textContent.trim()||'Ava';
  function refreshHints(){
    const campaign=!!window.studioCabinet?.activeCampaign?.();
    const duration='Up to '+(campaign?24:6)+' seconds on Jupiter';
    button.title='Speak to '+assistantName+' · '+duration;
    el('desktop-clip').querySelector('small').textContent='WAV · '+duration;
    el('desktop-ask-form').querySelector('label span').textContent=campaign?'Campaign research':'Audio, Calendar or Gmail';
    question.placeholder=campaign?'Who is ahead of us?':'Show all unread emails';
  }
  window.addEventListener('workspace-page',refreshHints);
  let request=0, preparing=false, quick=null, typing=false, switching=false;

  const clock=el('ava-clock');
  let clockTimer;
  function desktopClock(){
    clearTimeout(clockTimer);
    if(document.hidden)return;
    window.studioPersonality?.updateGreeting();
    const now=new Date();
    clock.dateTime=now.toISOString();
    clock.textContent=now.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})+
      '  /  '+now.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
    clockTimer=setTimeout(desktopClock,60010-Date.now()%60000);
  }
  window.addEventListener('workspace-page',desktopClock);
  window.addEventListener('pageshow',desktopClock);
  window.addEventListener('focus',desktopClock);
  document.addEventListener('visibilitychange',desktopClock);
  desktopClock();

  function options(open){
    menu.hidden=!open;
    if(!open)question.value='';
    toggle.setAttribute('aria-expanded',String(open));
  }
  let localTimer;
  function reflect(state,microphone){
    clearTimeout(localTimer);
    const live=window.vibeIsActive();
    const active=live||!!quick;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active||preparing));
    button.setAttribute('aria-label',quick?'Cancel question':live||preparing?'Stop or cancel voice conversation':'Speak to '+assistantName);
    toggle.hidden=active||preparing;
    chat.hidden=!live;
    if(toggle.hidden)options(false);
    if(quick)return;
    delete button.dataset.stage;
    button.style.removeProperty('--voice-level');
    label.textContent=preparing?'Cancel':live?(state==='connecting'?'Cancel voice':'Stop voice'):assistantName;
    status.textContent=preparing?'Opening voice…':live&&microphone?'Microphone on':
      state==='error'?el('vibe-voice-status').textContent:'';
  }
  function cancelQuick(){
    if(!quick)return;
    quick.abort();
    quick=null;
    reflect();
  }
  function signIn(typed=typing){
    window.dotShowConversation?.();
    status.textContent=typed?'Sign in to ask Ava.':'Sign in to start voice.';
  }
  async function ask(input){
    if(quick||preparing||window.vibeIsActive()&&typeof input!=='string')return;
    typing=typeof input==='string';
    if(!typing)window.audioStudio.pause();
    const controller=quick=new AbortController();
    // Preserve the displayed Calendar until we know whether this is a screen move.
    if(!window.studioScreens?.connected())window.desktopCards.clear();
    reflect();
    function progress(stage,message){
      if(quick!==controller)return;
      button.dataset.stage=stage;
      label.textContent=stage==='listening'?'Listening…':'Cancel';
      status.textContent=stage==='listening'?'Listening… Tap to cancel':message;
    }
    progress('session','Checking sign-in…');
    try{
      const result=await window.jupiter.desktopQuestion(input,controller.signal,progress,level=>{
        if(quick===controller)button.style.setProperty('--voice-level',String(level));
      });
      if(quick!==controller)return;
      quick=null;
      reflect();
      if(!result)signIn();
      else if(result.localReply){
        const reply=result.localReply;
        status.textContent=reply;
        if(!typing)window.studioInquiry?.speak(reply,()=>{});
        localTimer=setTimeout(()=>{
          if(status.textContent===reply)reflect();
        },10000);
      }
    }catch(error){
      if(quick!==controller)return;
      quick=null;
      reflect();
      status.textContent=error.name==='TypeError'?'Could not reach Studio. Check your connection.':error.message;
    }
  }

  // Live conversation always starts explicitly. A failed short question never starts Gemini.
  async function startLive(){
    if(quick||preparing||window.vibeIsActive())return;
    typing=false;
    const pending=++request;
    window.desktopCards.clear();
    preparing=true;
    reflect();
    try{await window.vibeOpen();}
    catch(_){
      if(pending!==request)return;
      preparing=false;reflect();status.textContent='Could not open voice. Try again.';
      return;
    }
    if(pending!==request)return;
    preparing=false;
    if(el('vibe-workspace').hidden){
      reflect();
      if(!el('vibe-recovery').hidden)status.textContent='Couldn’t open Studio. Check your connection and try again.';
      else signIn();
      return;
    }
    if(!window.vibeIsActive())el('vibe-talk').click();
    else reflect();
  }
  window.voiceCancelPendingStart=()=>{
    request++;preparing=false;cancelQuick();reflect();
  };
  function switchPage(run){
    const previous=switching;
    switching=true;
    try{return run();}finally{switching=previous;}
  }
  function showDesktop(){switchPage(()=>window.workspaceNavigate('overview'));}
  window.desktopVoice={assistantName,refreshHints,startLive,cancelQuick,signIn,isAsking:()=>!!quick,ask,showDesktop,switchPage};
  window.addEventListener('studio-session',({detail})=>{
    if(!detail.signedIn){clearTimeout(localTimer);status.textContent='';}
    if(detail.signedIn&&!quick&&!preparing&&!window.vibeIsActive())status.textContent='';
  });
  window.addEventListener('vibe-state',event=>{
    if(window.vibeIsActive())cancelQuick();
    reflect(event.detail?.state,event.detail?.microphone);
  });
  el('vibe-logout').addEventListener('click',window.voiceCancelPendingStart);
  button.onclick=()=>{
    options(false);
    if(quick)return cancelQuick();
    if(preparing)return window.voiceCancelPendingStart();
    if(window.vibeIsActive()){
      window.vibeStop();
      el('vibe-voice-status').textContent='Voice session stopped.';
      return;
    }
    ask();
  };
  chat.onclick=()=>window.dotShowConversation?.();
  toggle.onclick=()=>{
    options(menu.hidden);
    if(!menu.hidden&&window.workspacePage()==='studio')el('desktop-history').focus();
    else if(!menu.hidden&&!matchMedia('(pointer: coarse)').matches)question.focus();
  };
  el('desktop-ask-form').onsubmit=event=>{
    event.preventDefault();
    const text=question.value.trim();
    if(!text){question.focus();return;}
    options(false);
    button.focus();
    ask(text);
  };
  el('desktop-history').onclick=()=>{options(false);window.dotShowConversation();};
  el('screens-menu').onclick=()=>{options(false);window.studioScreens?.open();};
  el('audio-help').addEventListener('click',()=>options(false));
  el('direction-form').onsubmit=event=>{
    event.preventDefault();
    const field=el('direction'),text=field.value.trim();
    if(!text||quick||preparing)return;
    field.value='';
    options(false);
    ask(text);
  };
  el('desktop-live').onclick=()=>{options(false);button.focus();startLive();};
  el('desktop-clip').onclick=()=>{options(false);button.focus();el('desktop-recording').click();};
  el('desktop-recording').onchange=event=>{
    const [file]=event.target.files;
    event.target.value='';
    if(file)ask(file);
  };
  function dismissOptions(e){if(!el('voice-control').contains(e.target))options(false);}
  document.addEventListener('pointerdown',dismissOptions);
  document.addEventListener('focusin',dismissOptions);
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||document.querySelector('dialog[open]'))return;
    if(!menu.hidden||quick||preparing){
      event.stopImmediatePropagation();
      options(false);
      window.voiceCancelPendingStart();
      button.focus();
    }
  },true);
  function leave(){options(false);if(!switching)cancelQuick();}
  window.addEventListener('workspace-page',leave);
  window.addEventListener('pagehide',leave);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)leave();});
})();
