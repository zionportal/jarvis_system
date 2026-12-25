// Read-only Gmail headers live in this view only. No background service,
// saved mail cache or conversation history is involved.
window.mailUI=(()=>{
  const details=document.querySelector('#mail-pill dl').cloneNode(true);
  for(const field of details.querySelectorAll('dd'))field.removeAttribute('id');
  details.querySelector('.mail-name').append(document.createElement('span'),document.getElementById('result-dismiss'));
  document.getElementById('result-pill').append(details);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');

  function envelope(pill,unread){
    const button=document.createElement('button');
    button.type='button';
    button.className='envelope';
    button.classList.toggle('unread',unread);
    button.setAttribute('aria-expanded','false');
    button.setAttribute('aria-controls',pill.id);
    button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="3"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>';
    return button;
  }
  function fill(pill,mail){
    const lines=mail?[mail.name||'Unknown sender',mail.email||'Address unavailable',mail.subject||'(no subject)']:[];
    pill.querySelectorAll('dd').forEach((field,i)=>{
      for(const animation of field.getAnimations())animation.cancel();
      (field.querySelector('span')||field).textContent=lines[i]||'';
    });
    pill.classList.remove('mail-overflow');
    pill.hidden=!mail;
    pill.scrollTop=0;
  }
  function fit(pill){
    pill.classList.toggle('mail-overflow',pill.querySelector('dl').offsetHeight>pill.clientHeight+1);
  }
  function reveal(pill,button){
    if(reduced.matches)return;
    const origin=button.getBoundingClientRect();
    const fields=[...pill.querySelectorAll('dd')].map(field=>({field,box:field.getBoundingClientRect()}));
    fields.forEach(({field,box},i)=>{
      const x=origin.left+origin.width/2-box.left-box.width/2;
      const y=origin.top+origin.height/2-box.top-box.height/2;
      field.animate([
        {transform:'translate('+x+'px,'+y+'px) scale(.16)',opacity:0},
        {transform:'none',opacity:1}
      ],{duration:265,delay:i*48,easing:'cubic-bezier(.18,.78,.24,1)',fill:'backwards'});
    });
  }
  return {envelope,fill,fit,reveal};
})();

(()=>{
  const el=id=>document.getElementById(id);
  const root=el('mail-bubbles'),icons=el('mail-icons'),pill=el('mail-pill');
  const setting=el('mail-bubbles-enabled'),pref='studio.mailBubbles';
  const interval=60000;
  let timer,controller,version='',selected=null,failures=0,shown=true;
  try{setting.checked=localStorage.getItem(pref)!=='off';}catch{}

  function close(){
    if(!selected)return;
    selected.setAttribute('aria-expanded','false');
    selected=null;
    window.mailUI.fill(pill,null);
  }
  function position(){
    if(!selected)return;
    const box=selected.getBoundingClientRect();
    window.mailUI.fit(pill);
    const address=el('mail-address');
    const middle=address.offsetTop+address.offsetHeight/2;
    const top=Math.min(box.top+box.height/2-middle,innerHeight-pill.offsetHeight-108);
    pill.style.top=Math.max(12,top)+'px';
  }
  function toggle(button,mail){
    const collapse=selected===button;
    close();
    if(collapse)return;
    selected=button;
    button.setAttribute('aria-expanded','true');
    window.mailUI.fill(pill,mail);
    position();
    window.mailUI.reveal(pill,button);
  }
  function render(items){
    const buttons=new Map([...icons.children].map(button=>[button.dataset.id,button]));
    const next=items.map((mail,index)=>{
      const button=buttons.get(mail.id)||window.mailUI.envelope(pill,true);
      if(!buttons.has(mail.id)){
        button.dataset.id=mail.id;
        button.onclick=()=>toggle(button,mail);
      }
      button.setAttribute('aria-label','Unread email '+(index+1)+' of '+items.length);
      return button;
    });
    if(selected&&!next.includes(selected))close();
    // Keep focus, the selected message and animation state on unchanged icons.
    for(const button of buttons.values())if(!next.includes(button))button.remove();
    next.forEach((button,index)=>{
      if(icons.children[index]!==button)icons.insertBefore(button,icons.children[index]||null);
    });
    root.hidden=!next.length;
    position();
  }
  function clear(){
    close();
    root.hidden=true;
    icons.replaceChildren();
    version='';
  }
  function visible(){
    return shown && !document.hidden && navigator.onLine && setting.checked &&
      window.studioSession.signedIn && window.jupiter.hasInbox() && window.workspacePage()==='overview';
  }
  async function check(){
    if(controller||!visible())return;
    const current=controller=new AbortController();
    try{
      const data=await window.jupiter.unreadHeaders(version,current.signal);
      if(current.signal.aborted||!visible())return;
      if(!data.unchanged){
        render(data.items.slice(0,5));
        version=data.version;
      }
      failures=0;
    }catch{
      if(current.signal.aborted)return;
      clear();
      failures=Math.min(failures+1,3);
    }finally{
      if(controller===current){
        controller=null;
        if(visible())timer=setTimeout(check,interval*2**failures);
      }
    }
  }
  function sync(){
    clearTimeout(timer);
    if(!visible()){
      controller?.abort();controller=null;
      clear();failures=0;
      return;
    }
    if(!controller)timer=setTimeout(check,450);
  }
  setting.onchange=()=>{
    try{localStorage.setItem(pref,setting.checked?'on':'off');}catch{}
    sync();
  };
  window.addEventListener('storage',e=>{
    if(e.key===pref){setting.checked=e.newValue!=='off';sync();}
  });
  for(const event of ['workspace-page','studio-profile','studio-session','online','offline']){
    window.addEventListener(event,sync);
  }
  window.addEventListener('pagehide',()=>{shown=false;sync();});
  window.addEventListener('pageshow',()=>{shown=true;sync();});
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('resize',position);
  document.addEventListener('pointerdown',e=>{if(!root.contains(e.target))close();});
  document.addEventListener('focusin',e=>{if(!root.contains(e.target))close();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&selected){
      const button=selected;
      close();button.focus();
      e.stopImmediatePropagation();
    }
  },true);
  // Don't reveal an old preview again when another desktop overlay closes.
  const observer=new MutationObserver(changes=>{
    if(selected&&changes.some(change=>!change.target.hidden))close();
  });
  for(const id of ['desktop-results','vibe-page','desktop-voice-menu']){
    observer.observe(el(id),{attributes:true,attributeFilter:['hidden']});
  }
  sync();
})();
