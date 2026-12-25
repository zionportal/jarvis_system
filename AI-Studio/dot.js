(() => {
  const $ = id => document.getElementById(id);
  const anchor=$('dot-anchor'), orb=$('dot-orb'), panel=$('vibe-page'), bar=$('dot-card-bar');
  let floating=false, visible=false, drag=null, suppressClick=false;
  const names={idle:'READY',connecting:'CONNECTING',thinking:'THINKING',listening:'LISTENING',responding:'RESPONDING',attention:'ATTENTION',error:'ERROR'};
  function clamp(value,min,max){return Math.min(Math.max(value,min),Math.max(min,max));}
  function bounds(x,y){const width=anchor.offsetWidth||82,height=anchor.offsetHeight||95;const bottom=innerWidth<=760?85:12;return {x:clamp(x,12,innerWidth-width-12),y:clamp(y,12,innerHeight-height-bottom)};}
  function move(x,y,remember=false){const p=bounds(x,y);anchor.style.left=p.x+'px';anchor.style.top=p.y+'px';anchor.style.right='auto';anchor.style.bottom='auto';if(remember){try{localStorage.setItem('aiStudioDotPosition',JSON.stringify({x:p.x/innerWidth,y:p.y/innerHeight}));}catch(_){}}if(visible)placeCard();}
  function placeCard(){
    if(!visible)return;
    const dot=anchor.getBoundingClientRect(),w=panel.offsetWidth,h=panel.offsetHeight;let left,top;
    if(innerWidth<=760){left=10;top=innerHeight-145-h;}
    else {left=clamp(dot.right-w,Math.min(96,innerWidth-w-12),innerWidth-w-12);const above=dot.top-h-12,below=dot.bottom+12;top=above>=12?above:(below+h<=innerHeight-12?below:clamp(dot.top-h/2,12,innerHeight-h-12));panel.style.left=left+'px';panel.style.top=top+'px';panel.style.right='auto';panel.style.bottom='auto';}
    panel.style.setProperty('--dot-fly-x',(dot.left+dot.width/2-left-w/2)+'px');panel.style.setProperty('--dot-fly-y',(dot.top+dot.height/2-top-h/2)+'px');
  }
  function refreshButton(){document.body.classList.toggle('dot-available',floating);orb.setAttribute('aria-expanded',String(visible));orb.setAttribute('aria-label',visible?'Minimize DOT conversation':'Open DOT conversation');orb.title=visible?'Minimize DOT conversation':'Open DOT conversation';}
  function openFloat(force=false){
    if(!force&&window.workspacePage?.()==='vibe'&&!floating){$('vibe-text')?.focus();return;}
    floating=true;visible=true;panel.classList.add('vibe-floating');panel.hidden=false;refreshButton();placeCard();
    window.vibeOpen?.();requestAnimationFrame(placeCard);
  }
  function minimize(){if(!floating)return;visible=false;panel.hidden=true;refreshButton();}
  function close(){window.voiceCancelPendingStart?.();if(floating){visible=false;floating=false;panel.hidden=true;panel.classList.remove('vibe-floating');}window.vibeStop?.();refreshButton();}
  function full(){floating=false;visible=false;panel.classList.remove('vibe-floating');panel.style.removeProperty('left');panel.style.removeProperty('top');panel.style.removeProperty('right');panel.style.removeProperty('bottom');refreshButton();}
  window.dotIsVisible=()=>floating&&visible;
  window.dotShowConversation=()=>openFloat();
  window.dotBeforeNavigate=next=>{if(next==='vibe')full();};
  orb.addEventListener('click',event=>{if(suppressClick){suppressClick=false;event.preventDefault();return;}if(floating&&visible)minimize();else openFloat();});
  $('dot-minimize').addEventListener('click',minimize);$('dot-close').addEventListener('click',close);
  $('dot-full').addEventListener('click',()=>window.workspaceNavigate('vibe'));
  document.querySelectorAll('[data-dot-open]').forEach(button=>button.addEventListener('click',()=>openFloat()));
  function begin(event,fromBar=false){if(event.button!==0||innerWidth<=760)return;if(fromBar&&event.target.closest('button'))return;const r=anchor.getBoundingClientRect();drag={x:event.clientX,y:event.clientY,left:r.left,top:r.top,moved:false,target:event.currentTarget,fromBar};event.currentTarget.setPointerCapture(event.pointerId);}
  function moving(event){if(!drag||!drag.target.hasPointerCapture(event.pointerId))return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;if(drag.moved)move(drag.left+dx,drag.top+dy);}
  function end(event){if(!drag)return;if(drag.target.hasPointerCapture(event.pointerId))drag.target.releasePointerCapture(event.pointerId);if(drag.moved){move(drag.left+event.clientX-drag.x,drag.top+event.clientY-drag.y,true);if(!drag.fromBar)suppressClick=true;}drag=null;}
  orb.addEventListener('pointerdown',event=>begin(event));orb.addEventListener('pointermove',moving);orb.addEventListener('pointerup',end);orb.addEventListener('pointercancel',()=>{drag=null;});
  bar.addEventListener('pointerdown',event=>begin(event,true));bar.addEventListener('pointermove',moving);bar.addEventListener('pointerup',end);bar.addEventListener('pointercancel',()=>{drag=null;});
  orb.addEventListener('keydown',event=>{const delta={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];if(!delta)return;event.preventDefault();const r=anchor.getBoundingClientRect();move(r.left+delta[0],r.top+delta[1],true);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&floating&&visible){close();orb.focus();}});
  window.addEventListener('resize',()=>{if(innerWidth<=760){['left','top','right','bottom'].forEach(k=>anchor.style.removeProperty(k));}else if(anchor.style.left){const r=anchor.getBoundingClientRect();move(r.left,r.top);}else if(visible)placeCard();});
  window.addEventListener('vibe-state',event=>{const {state,microphone}=event.detail||{};anchor.dataset.state=names[state]?state:'idle';$('dot-state-label').replaceChildren(document.createTextNode('DOT '));const small=document.createElement('span');small.textContent=names[state]||'READY';$('dot-state-label').append(small);$('dot-mic-indicator').hidden=!microphone;});
  window.addEventListener('vibe-level',event=>anchor.style.setProperty('--dot-level',String(Math.max(0,Math.min(1,Number(event.detail)||0)))));
  function syncViewport(){const v=window.visualViewport;if(!v)return;const overlap=Math.max(0,window.innerHeight-(v.height+v.offsetTop));document.documentElement.style.setProperty('--keyboard-inset',overlap+'px');document.body.classList.toggle('keyboard-open',innerWidth<=760&&overlap>120);}
  if(window.visualViewport){window.visualViewport.addEventListener('resize',syncViewport);window.visualViewport.addEventListener('scroll',syncViewport);syncViewport();}
  try{const saved=JSON.parse(localStorage.getItem('aiStudioDotPosition')||'null');if(innerWidth>760&&saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y))move(saved.x*innerWidth,saved.y*innerHeight);}catch(_){}
})();
