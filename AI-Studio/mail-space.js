// The field is projected onto native buttons so the hit areas, focus ring
// and header pills follow the same camera as the artwork. No mailbox access.
window.createMailSpace=({viewport,layer,sky,active,close,position})=>{
  const el=id=>document.getElementById(id);
  const controls=el('mail-camera'),toggle=el('drift-toggle'),scaleText=el('view-scale');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const pref='studio.mailDrift';
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const minZoom=.55,maxZoom=4;
  const home=()=>({x:0,y:0,zoom:1});
  let paused=false,frame=0,last=0,seconds=0;
  let view=home(),goal=home(),nodes=[],pairs=[],width=0,height=0,limit=0;
  let selected=null,hover=null,focus=null,ready=false;
  const touches=new Map();
  let press=null,gesture=null,drag=false,blockClick=false;
  try{paused=localStorage.getItem(pref)==='off';}catch{}
  const still=()=>paused||reduced.matches;
  const visible=()=>ready&&active()&&!document.hidden&&el('desktop-voice-menu').hidden;
  const moving=()=>Math.abs(goal.x-view.x)+Math.abs(goal.y-view.y)+Math.abs(goal.zoom-view.zoom)*200>.1;
  function labels(){
    const text=reduced.matches?'Reduced motion is on':paused?'Resume floating':'Pause floating';
    toggle.title=text;
    toggle.setAttribute('aria-label',text);
    toggle.setAttribute('aria-pressed',String(still()));
    toggle.disabled=reduced.matches;
    const percent=Math.round(goal.zoom*100)+'%';
    if(scaleText.textContent!==percent)scaleText.textContent=percent;
    el('zoom-out').disabled=goal.zoom<=minZoom;
    el('zoom-in').disabled=goal.zoom>=maxZoom;
  }

  // Base positions come from the existing collision-free layout. Vary all
  // three coordinates slowly, then separate neighbours at the home view.
  function drift(elapsed){
    for(const p of nodes){
      p.fixed=p.button===hover||p.button===focus;
      if(p.fixed){p.born+=elapsed;continue;}
      const age=Math.max(0,seconds-p.born);
      const t=age*p.speed+p.phase;
      const ramp=Math.min(1,age/2);
      const r=p.size/2+7;
      const amplitude=(9+14*p.d)*ramp;
      const swell=.026*ramp*Math.sin(.72*t+p.phase);
      p.z=p.distance/(1+swell);
      p.x=clamp(p.baseX+amplitude*Math.sin(t),r-width/2,width/2-r);
      p.y=clamp(p.baseY+amplitude*.81*Math.cos(.83*t+p.phase),r,height+limit-r);
    }
    for(let pass=0;pass<5;pass++){
      let settled=true;
      for(const [a,b,gap] of pairs){
        const dx=a.x-b.x,dy=a.y-b.y;
        if(dx*dx+dy*dy>=gap*gap)continue;
        const push=(gap+.4)/Math.max(.001,Math.hypot(dx,dy))-1;
        const left=a.fixed?0:b.fixed?1:.5,right=b.fixed?0:a.fixed?1:.5;
        a.x+=dx*push*left;a.y+=dy*push*left;
        b.x-=dx*push*right;b.y-=dy*push*right;
        settled=false;
      }
      if(settled)break;
      for(const p of nodes){
        if(p.fixed)continue;
        const r=p.size/2+5;
        p.x=clamp(p.x,r-width/2,width/2-r);
        p.y=clamp(p.y,r,height+limit-r);
      }
    }
  }
  // Perspective dolly with a modest lens change. A near envelope passes
  // the viewer faster than a far one during both travel and lateral motion.
  function lens(zoom,z){
    const travel=.68*(1-1/zoom);
    return zoom*(1-travel)/(z-travel);
  }
  function draw(){
    if(!ready)return;
    const top=clamp(Math.round(view.y),0,limit);
    if(Math.abs(viewport.scrollTop-top)>.6)viewport.scrollTop=top;
    const cy=top+height/2;
    for(const p of nodes){
      const magnify=lens(view.zoom,p.z);
      let x=(p.x*p.z-view.x)*magnify;
      let y=((p.y-cy)*p.z-(view.y-top))*magnify;
      // Keep a foreground bubble from filling a narrow phone. At high zoom
      // make space for the three header pills, leaving the camera unchanged.
      let diameter=Math.min(p.size*magnify*p.distance,Math.max(94,width*.54));
      if(p.button===selected&&width/2+Math.abs(x)-diameter/2<300&&height>220){
        const room=Math.min(180,height-88);
        diameter=Math.min(diameter,height-room-12);
        const radius=diameter/2;
        const shift=room+radius-height/2;
        x=clamp(x,radius+9-width/2,width/2-radius-9);
        if(Math.abs(y)<shift)y=y>0?shift:-shift;
      }
      const scale=diameter/p.size;
      // The browser handles clipping. Avoid repainting distant pages.
      const away=Math.abs(y)>height/2+p.size*scale+65;
      if(away&&p.away)continue;
      p.away=away;
      const style=p.button.style;
      style.transform='translate3d('+(x-p.baseX).toFixed(2)+'px,'+
        (y+cy-p.baseY).toFixed(2)+'px,0) scale('+scale.toFixed(4)+')';
    }
    const skyScale=1+.19*(view.zoom-1);
    sky.style.transformOrigin='50% '+cy+'px';
    sky.style.transform='translate('+(-view.x*.15)+'px,'+((top-view.y)*.15)+'px) scale('+skyScale+')';
  }
  function stop(){
    cancelAnimationFrame(frame);frame=last=0;
  }
  function tick(now){
    frame=0;
    if(!visible()){last=0;return;}
    const dt=Math.min(70,now-(last||now));
    const travel=moving();
    const floating=!still()&&!selected&&!touches.size;
    if(!travel&&!floating){last=0;return;}
    if(!travel&&last&&dt<31){wake();return;}
    last=now;
    if(travel){
      const pace=1-Math.exp(-dt/68);
      for(const key of ['x','y','zoom'])view[key]+=(goal[key]-view[key])*pace;
      if(!moving())view={...goal};
    }
    if(floating){
      seconds+=dt/1000;
      drift(dt/1000);
    }
    draw();
    wake();
  }
  function wake(){
    if(!frame&&visible()&&(moving()||(!still()&&!selected&&!touches.size)))frame=requestAnimationFrame(tick);
  }
  function set(next,snap=false){
    const reach=.55-.25/next.zoom;
    const x=Math.min(width*reach,width*.5),y=Math.min(height*reach,height*.5);
    goal={x:clamp(next.x,-x,x),y:clamp(next.y,-y,limit+y),zoom:next.zoom};
    if(snap||reduced.matches||!moving()){
      view={...goal};
      draw();
    }
    labels();wake();
  }
  function center(e){
    const box=viewport.getBoundingClientRect();
    return {x:e.clientX-box.left-width/2,y:e.clientY-box.top-height/2};
  }
  function depth(element){
    const target=element?.closest('#mail-icons button');
    return target?nodes.find(p=>p.button===target)?.z||1:1;
  }
  // Keep the point underneath the cursor or pinch center in place.
  function zoom(factor,point={x:0,y:0},z=1){
    close();
    const level=clamp(goal.zoom*factor,minZoom,maxZoom);
    const shift=1/lens(goal.zoom,z)-1/lens(level,z);
    set({zoom:level,x:goal.x+point.x*shift,y:goal.y+point.y*shift});
  }
  function command(name){
    if(!ready)return;
    if(name==='pause'||name==='play'){
      paused=name==='pause';
      try{localStorage.setItem(pref,paused?'off':'on');}catch{}
      labels();wake();return;
    }
    close();
    if(name==='in'||name==='out')zoom(name==='in'?1.3:1/1.3);
    else if(name==='fit')set(home());
    else{
      const step=Math.min(height,width)*.28/goal.zoom;
      set({...goal,x:goal.x+step*((name==='right')-(name==='left')),
        y:goal.y+step*((name==='down')-(name==='up'))});
    }
  }

  // Capture the original hit target. A drag or pinch must never open mail.
  function metrics(){
    const [a,b]=touches.values();
    if(!b)return {...a,span:1};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function resetPointers(){
    touches.clear();press=gesture=null;drag=false;
    viewport.classList.remove('travelling');
  }
  viewport.addEventListener('pointerdown',e=>{
    if(e.button!==0||!ready||touches.size>=2)return;
    if(e.clientX-viewport.getBoundingClientRect().left>=viewport.clientWidth)return;
    if(!touches.size){
      syncScroll();
      blockClick=false;press=center(e);
      goal={...view};stop();labels();
    }
    touches.set(e.pointerId,center(e));
    e.target.setPointerCapture(e.pointerId);
    gesture=metrics();
    if(touches.size===2)blockClick=drag=true;
  });
  viewport.addEventListener('pointermove',e=>{
    if(!touches.has(e.pointerId))return;
    touches.set(e.pointerId,center(e));
    const next=metrics();
    if(!drag&&Math.hypot(next.x-press.x,next.y-press.y)<5)return;
    blockClick=drag=true;
    viewport.classList.add('travelling');
    if(selected)close();
    const level=clamp(view.zoom*next.span/gesture.span,minZoom,maxZoom);
    set({zoom:level,x:view.x+gesture.x/view.zoom-next.x/level,
      y:view.y+gesture.y/view.zoom-next.y/level},true);
    gesture=next;
  });
  function release(e){
    if(!touches.delete(e.pointerId))return;
    if(touches.size)gesture=metrics();
    else{resetPointers();wake();}
  }
  for(const event of ['pointercancel','pointerup','lostpointercapture'])viewport.addEventListener(event,release);
  viewport.addEventListener('click',e=>{
    if(blockClick&&e.detail){e.preventDefault();e.stopPropagation();}
  },true);
  viewport.addEventListener('wheel',e=>{
    if(!ready||!e.cancelable||touches.size)return;
    e.preventDefault();
    const unit=e.deltaMode===1?16:e.deltaMode===2?height:1;
    if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){
      close();
      set({...goal,x:goal.x+unit*e.deltaX/goal.zoom,y:goal.y+unit*e.deltaY/goal.zoom});
    }else{
      const amount=clamp(-e.deltaY*unit*(e.ctrlKey ? .009 : .00185),-.49,.49);
      zoom(Math.exp(amount),center(e),depth(e.target));
    }
  },{passive:false});
  // The browser can bring an offscreen button into view and dispatch a
  // click before its scroll event. Adopt the new scroll position first.
  function syncScroll(){
    if(!ready||!limit||Math.abs(viewport.scrollTop-clamp(Math.round(view.y),0,limit))<1)return;
    set({...view,y:viewport.scrollTop},true);
    position();
  }
  viewport.addEventListener('scroll',syncScroll,{passive:true});
  layer.addEventListener('pointerover',e=>{
    if(e.pointerType==='mouse'&&!drag)hover=e.target.closest('button');
  });
  layer.addEventListener('pointerout',e=>{
    if(e.pointerType==='mouse')hover=e.relatedTarget?.closest?.('#mail-icons button')||null;
  });
  layer.addEventListener('focusin',e=>{
    focus=e.target;
    if(!ready||!focus.matches(':focus-visible'))return;
    const box=focus.getBoundingClientRect(),area=viewport.getBoundingClientRect();
    if(box.left<area.left||box.right>area.right||box.top<area.top||box.bottom>area.bottom){
      const p=nodes.find(p=>p.button===focus);
      if(p)set({x:0,y:clamp(p.y-height/2,0,limit),zoom:1},true);
    }
  });
  layer.addEventListener('focusout',()=>{focus=null;});
  for(const [id,name] of [['zoom-in','in'],['zoom-out','out'],['view-fit','fit']]){
    el(id).onclick=()=>command(name);
  }
  toggle.onclick=()=>command(paused?'play':'pause');
  viewport.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const action={'+':'in','=':'in','-':'out','0':'fit'}[e.key]||
      (e.target===viewport&&e.key.startsWith('Arrow')&&e.key.slice(5).toLowerCase());
    if(action){e.preventDefault();command(action);}
  });

  function clear(){
    stop();resetPointers();
    ready=false;nodes=[];pairs=[];view=home();goal=home();
    hover=focus=selected=null;
    controls.hidden=true;
    sky.style.transform='';
  }
  function place(scene,refresh){
    const same=refresh&&ready&&scene.width===width&&scene.height===height;
    stop();
    width=scene.width;height=scene.height;limit=scene.extent-height;
    if(!same){
      resetPointers();view=home();goal=home();
      viewport.scrollTop=0;
    }
    const old=new Map(nodes.map(p=>[p.button,p]));
    nodes=[];pairs=[];
    for(const [button,point] of scene.byButton){
      const i=nodes.length,previous=old.get(button);
      const phase=previous?.phase??i*2.39996;
      const distance=1.31-.55*point.d;
      const p={...point,button,baseX:point.x,baseY:point.y,distance,z:distance,
        born:same&&previous?previous.born:seconds+.6,phase,speed:.21+.14*(.5+.5*Math.sin(phase*3.2))};
      if(same&&previous&&previous.baseX===point.x&&previous.baseY===point.y){
        p.x=previous.x;p.y=previous.y;p.z=previous.z;
      }
      for(const q of nodes){
        const gap=(p.size+q.size)/2+9;
        if((p.baseX-q.baseX)**2+(p.baseY-q.baseY)**2<(gap+65)**2)pairs.push([p,q,gap]);
      }
      button.style.zIndex=String(1+Math.round(point.d*500));
      nodes.push(p);
    }
    ready=true;controls.hidden=false;
    set(view,true);wake();
  }
  reduced.addEventListener('change',()=>{
    if(reduced.matches){
      stop();
      for(const p of nodes){p.x=p.baseX;p.y=p.baseY;p.z=p.distance;}
      set(goal,true);
    }
    labels();wake();position();
  });
  return {place,clear,command,wake,stop,select(button){
    if(button)syncScroll();
    selected=button;
    if(selected){goal={...view};stop();labels();}else wake();
    draw();
  }};
};
