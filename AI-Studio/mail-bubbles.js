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

// One view for automatic arrivals and explicit desktop requests. IDs, cursor
// and the selected header live only until the tab, account or page changes.
window.mailField=(()=>{
  const el=id=>document.getElementById(id);
  const root=el('mail-bubbles'),field=el('mail-field'),icons=el('mail-icons'),pill=el('mail-pill');
  const scroll=el('field-scroll'),restore=el('mail-restore'),status=el('field-status');
  const setting=el('mail-bubbles-enabled'),pref='studio.mailBubbles';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const buttons=new Map(),history=[];
  let spotlight=null,hint='';
  let ids=[],filters={},pages=[''],next='',lastSender='',selected=null;
  let pending=null,detail=null,timer,failures=0,shown=true,requested=false,collapsed=false;
  try{setting.checked=localStorage.getItem(pref)!=='off';}catch{}

  function allowed(){
    return shown&&!document.hidden&&window.studioSession.signedIn&&
      window.jupiter.hasInbox()&&window.workspacePage()==='overview'&&(setting.checked||requested);
  }
  function close(){
    detail?.abort();detail=null;
    if(!selected)return;
    selected.setAttribute('aria-expanded','false');
    selected.removeAttribute('aria-busy');
    selected=null;
    field.classList.remove('previewing');
    if(!spotlight)status.textContent=hint;
    window.mailUI.fill(pill,null);
  }
  function clear(){
    clearTimeout(timer);
    pending?.abort();pending=null;
    field.removeAttribute('aria-busy');
    geometry='';sky.width=0;sky.height=0;
    close();
    root.hidden=true;
    icons.replaceChildren();
    buttons.clear();history.length=0;
    spotlight=null;hint='';
    field.classList.remove('spotlight');
    ids=[];filters={};pages=[''];next=lastSender='';
    requested=collapsed=false;failures=0;
    el('field-filters').replaceChildren();
    status.textContent=el('field-count').textContent=restore.querySelector('span').textContent='';
  }
  function position(){
    if(!selected||pill.hidden||root.hidden||field.hidden)return;
    const box=selected.getBoundingClientRect(),bounds=scroll.getBoundingClientRect();
    if(box.bottom<=bounds.top||box.top>=bounds.bottom){close();return;}
    const left=box.left-bounds.left-12,right=bounds.right-box.right-12;
    const above=box.top-bounds.top,below=bounds.bottom-box.bottom;
    const sparse=icons.classList.contains('small-orbit');
    const stack=Math.max(left,right)<285||(sparse&&below>=180);
    const side=sparse&&Math.min(left,right)>=285?right<left:right>left;
    const width=stack?Math.min(400,bounds.width-8):Math.min(396,side?right:left);
    pill.classList.toggle('right',side&&!stack);
    pill.classList.toggle('stacked',stack);
    pill.style.width=width+'px';
    const x=stack?Math.max(bounds.left+4,Math.min(box.left+box.width/2-width/2,bounds.right-width-4)):
      side?box.right+12:box.left-width-12;
    pill.style.left=x+'px';
    pill.style.maxHeight=(stack?Math.max(72,Math.max(above,below)-12):bounds.height-8)+'px';
    window.mailUI.fit(pill);
    const address=el('mail-address');
    const middle=address.offsetTop+address.offsetHeight/2;
    const y=stack?(below>=above||below>=pill.offsetHeight+12?box.bottom+8:box.top-pill.offsetHeight-8):box.top+box.height/2-middle;
    pill.style.top=Math.max(bounds.top+3,Math.min(y,bounds.bottom-pill.offsetHeight-3))+'px';
  }
  async function toggle(button,id){
    const collapse=selected===button;
    close();
    if(collapse)return;
    for(const effect of button.getAnimations())effect.finish();
    lastSender='';
    selected=button;
    button.setAttribute('aria-busy','true');
    const current=detail=new AbortController();
    try{
      const {header}=await window.jupiter.unreadHeader(id,current.signal);
      if(current!==detail||!allowed()||!button.isConnected)return;
      if(!header){
        close();
        display(ids.filter(value=>value!==id),false);
        status.textContent='That email is no longer unread in your inbox.';
        return;
      }
      lastSender=header.email||header.name||'';
      button.setAttribute('aria-expanded','true');
      window.mailUI.fill(pill,header);
      field.classList.add('previewing');
      if(!spotlight&&lastSender)status.textContent='Try “Light up this sender” or “Only this sender”';
      position();
      if(selected)window.mailUI.reveal(pill,button);
    }catch{
      if(current===detail){
        close();status.textContent='Couldn’t open this email. Select it to retry.';
      }
    }finally{
      if(current===detail){detail=null;button.removeAttribute('aria-busy');}
    }
  }

  // Use arc length so the projected orbits have no bunching at their tips.
  // The front of each orbit gets more space than its far side.
  function orbit(width,height,count,min){
    const span=Math.min(width,Math.sqrt(count)*202+102);
    const tall=Math.min(height,Math.sqrt(count)*110+132);
    const max=Math.min(100,span*.31,tall*.32,Math.max(min+8,Math.sqrt(span*tall/count)*.96));
    const a=span/2-max/2-10,b=tall/2-max/2-10;
    if(count===1)return {points:[{x:0,y:0,d:1,size:max}],rings:[]};
    const wide=a>b,tilt=Math.min(a,b)*.25;
    const rx=wide?a:a*.968,ry=wide?b*.968:b;
    const sx=wide?0:tilt,sy=wide?-tilt:0;
    const steps=360,arc=[0];
    for(let j=1;j<=steps;j++){
      const t=(j-.5)*2*Math.PI/steps,s=Math.sin(t),c=Math.cos(t);
      const speed=Math.hypot(-rx*s+sx*c,ry*c-sy*s);
      arc.push(arc[j-1]+speed/(1+.135*s));
    }
    const ratio=Math.max(a/b,b/a);
    const ideal=Math.ceil(Math.sqrt(count/(3*(ratio+1))));
    for(const n of [ideal,ideal-1,ideal+1]){
      if(n<1)continue;
      const points=[],rings=[],bias=.28;
      const weights=n*((n+1)/2+bias);
      for(let r=1;r<=n;r++){
        const f=(r+bias)/(n+bias);
        const slots=Math.round(count*r*((r+1)/2+bias)/weights)-points.length;
        rings.push([rx*f,sy*f,sx*f,ry*f]);
        let j=1;
        for(let i=0;i<slots;i++){
          const stop=arc[steps]*(i+(r*.618)%1)/slots;
          while(arc[j]<stop)j++;
          const t=(j-1+(stop-arc[j-1])/(arc[j]-arc[j-1]))*2*Math.PI/steps;
          const s=Math.sin(t),c=Math.cos(t);
          const x=(rx*c+sx*s)*f,y=(ry*s+sy*c)*f;
          points.push({x,y,d:(1+s*f)/2,space:Infinity});
        }
      }
      let gap=Infinity;
      points.forEach((p,i)=>{
        for(let j=0;j<i;j++){
          const q=points[j],dist=Math.hypot(p.x-q.x,p.y-q.y);
          gap=Math.min(gap,dist);
          p.space=Math.min(p.space,dist);
          q.space=Math.min(q.space,dist);
        }
      });
      if(gap>=min+6){
        for(const p of points)p.size=Math.max(min,Math.min(p.space-9,max*(.49+.51*p.d)));
        return {points,rings};
      }
    }
  }

  // On small screens let the galaxy scroll in sections. Keep the envelopes
  // big enough to select, including on a crowded page of 500 messages.
  function galaxy(width,height,count){
    const min=width<640?44:37;
    const h=Math.max(220,height);
    let limit=Math.min(count,Math.max(2,Math.floor(width*h*.49/(min+8)**2)));
    let scene;
    while(!(scene=orbit(width,h,limit,min))&&limit>1)limit=Math.floor(limit*.9);
    const points=[],sections=[];
    for(let start=0;start<count;){
      let size=Math.min(limit,count-start);
      let ring=size===limit?scene:orbit(width,h,size,min);
      while(!ring)ring=orbit(width,h,--size,min);
      const cy=(sections.length+.5)*h;
      sections.push({cy,rings:ring.rings});
      for(const p of ring.points)points.push({...p,y:p.y+cy});
      start+=size;
    }
    return {points,sections,height:h*sections.length};
  }

  // Draw the sky once per layout. It contains no mail data or event targets.
  const sky=el('mail-sky');
  function paint(width,scene,filtered){
    const {height,sections}=scene;
    const scale=Math.min(devicePixelRatio,1.75,8192/height,Math.sqrt(4000000/(width*height)));
    sky.width=Math.ceil(width*scale);
    sky.height=Math.ceil(height*scale);
    sky.style.height=height+'px';
    const ctx=sky.getContext('2d');
    if(!ctx)return;
    ctx.scale(scale,scale);
    const tau=Math.PI*2;
    let seed=781;
    const random=()=>((seed=seed*16807%2147483647)/2147483647);
    function glow(rx,ry,colors){
      ctx.save();
      ctx.scale(rx,ry);
      const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
      for(const [stop,color] of colors)gradient.addColorStop(stop,color);
      ctx.fillStyle=gradient;
      ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    }
    for(const {cy,rings} of sections){
      if(!rings.length)continue;
      const [rx,sy,sx,ry]=rings.at(-1);
      ctx.save();
      ctx.translate(width/2,cy);
      ctx.save();
      ctx.transform(1,sy/rx,sx/ry,1,0,0);
      glow(rx*1.08,ry*1.08,[[0,'#598c8259'],[.38,'#34736b37'],[.83,'#1c515228'],[1,'#12343800']]);
      // Spiral arms of stardust recede towards the tilted rim.
      const stars=Math.min(4400,Math.round(rx*ry*.035));
      for(let i=0;i<stars;i++){
        const r=random(),t=r*5.8+(i%3)*tau/3+(random()+random()-1)*1.05;
        const x=Math.cos(t)*r*rx,y=Math.sin(t)*r*ry;
        const radius=i%47===0?1.65:random()*.96+.34;
        ctx.globalAlpha=random()*.56*(1-r*.72);
        ctx.fillStyle=i%5?'#9beedb':'#ffdfa2';
        ctx.fillRect(x,y,radius,radius);
      }
      ctx.restore();
      ctx.lineWidth=.95;
      for(const [a,b,c,d] of rings){
        ctx.beginPath();
        ctx.save();
        ctx.transform(a,b,c,d,0,0);
        ctx.arc(0,0,1,0,tau);
        ctx.restore();
        const band=ctx.createLinearGradient(0,-d,0,d);
        band.addColorStop(0,filtered?'#75efd048':'#99dfda22');
        band.addColorStop(.67,filtered?'#75efd083':'#a4eddb52');
        band.addColorStop(1,filtered?'#8af6ceac':'#90d6c673');
        ctx.strokeStyle=band;
        ctx.stroke();
      }
      const sun=Math.min(11,Math.min(rx,ry)*.105);
      glow(sun*9,sun*7,[[0,'#ffd380c0'],[.35,'#ffba4f38'],[1,'#ffa75200']]);
      glow(sun*6,sun*.2,[[0,'#fff4c6'],[1,'#ffc37100']]);
      glow(sun*.16,sun*3,[[0,'#fff3bb'],[1,'#ffc37100']]);
      glow(sun,sun,[[0,'#fffffa'],[.52,'#fff6d6'],[.81,'#ffd27a'],[.92,'#ffab3780'],[1,'#ffab3700']]);
      ctx.restore();
    }
  }

  // Project a button's world position and depth through a perspective camera.
  // Use the exact projected center for pill placement and input hit testing.
  function project(x,y,size,base){
    const zoom=size/base,z=900*(1-1/zoom);
    return 'perspective(900px) translate3d('+x/zoom+'px,'+y/zoom+'px,'+z+'px)';
  }
  let geometry='';
  function layout(animate=[],previous=new Map()){
    if(root.hidden||field.hidden||!scroll.clientWidth||!ids.length)return;
    const width=scroll.clientWidth,height=scroll.clientHeight;
    const filtered=Object.keys(filters).length>0;
    const key=[width,height,ids.length,filtered].join(':');
    if(key===geometry&&!animate.length){position();return;}
    geometry=key;
    const scene=galaxy(width,height,ids.length);
    icons.classList.toggle('small-orbit',ids.length<=5);
    scroll.classList.toggle('scrollable',scene.height>height);
    field.classList.toggle('matched',filtered);
    icons.style.height=scene.height+'px';
    paint(width,scene,filtered);
    const origin=el('desktop-voice').getBoundingClientRect();
    const bounds=scroll.getBoundingClientRect();
    const cx=bounds.left+width/2,cy=bounds.top+scene.height/2-scroll.scrollTop;
    const flying=new Set(animate),flights=[];
    ids.forEach((id,i)=>{
      const button=buttons.get(id),p=scene.points[i];
      const x=p.x,y=p.y-scene.height/2,size=p.size;
      // At rest, rasterize at the projected size to keep icons crisp.
      button.style.width=button.style.height=size+'px';
      button.style.left=(width/2+x-size/2)+'px';
      button.style.top=(p.y-size/2)+'px';
      button.style.setProperty('--depth',p.d.toFixed(3));
      if(reduced.matches||!flying.has(button)||cy+y+size/2<bounds.top||cy+y-size/2>bounds.bottom)return;
      const box=previous.get(button);
      const start=box||origin;
      const ox=start.left+start.width/2-cx,oy=start.top+start.height/2-cy;
      const curve=box ? .12 : .21;
      const mid=project((ox-x)/2+(y-oy)*curve,(oy-y)/2-(x-ox)*curve,box?(size+box.width)/2:size*.7,size);
      flights.push({button,box,mid,finish:project(0,0,size,size),start:project(ox-x,oy-y,box?box.width:12,size)});
    });
    position();
    flights.forEach(({button,box,start,mid,finish},i)=>{
      button.animate([
        {transform:start,opacity:box?1:0},
        {transform:mid,opacity:box?1:.72,offset:.48},
        {transform:finish,opacity:1}
      ],{duration:box?510:760,delay:i*Math.min(55,(box?100:460)/flights.length),
        easing:'cubic-bezier(.19,.64,.22,1)',fill:'backwards'});
    });
  }
  async function illuminate(matches){
    if(reduced.matches||field.hidden||root.hidden||!buttons.size)return;
    const keep=new Set(matches),bounds=scroll.getBoundingClientRect();
    const effects=[];
    field.removeAttribute('aria-busy');
    for(const [id,button] of buttons){
      const box=button.getBoundingClientRect();
      if(box.bottom<bounds.top||box.top>bounds.bottom)continue;
      const frames=keep.has(id)?[
        {boxShadow:'0 0 0 0 #69fdd500'},
        {boxShadow:'0 0 0 3px #9dffe7,0 0 24px 7px #6afdd75e',offset:.52},
        {boxShadow:'0 0 0 1px #9dffe7,0 0 15px 4px #6afdd74a'}
      ]:[{opacity:1},{opacity:0}];
      effects.push(button.animate(frames,{duration:305,easing:'ease-in-out'}).finished.catch(()=>{}));
    }
    await Promise.all(effects);
  }
  function light(action,data){
    spotlight=action;
    const matches=new Set(data?.ids);
    let lit=0;
    for(const [id,button] of buttons){
      const match=matches.has(id);
      button.classList.toggle('lit',match);
      if(match){
        lit++;
        button.setAttribute('aria-description','Matches your request');
      }else button.removeAttribute('aria-description');
    }
    field.classList.toggle('spotlight',!!action);
    el('field-keep').hidden=!lit;
    el('field-unlight').hidden=!action;
    status.textContent=action?lit+' lit'+(data.next?' · first 500 matches':''):hint;
  }
  function caption(){
    const count=ids.length+(next?'+':'');
    const tags=el('field-filters');
    const labels={today:'Today',yesterday:'Yesterday',week:'This week','7d':'Last 7 days','10d':'Last 10 days','30d':'Last 30 days'};
    tags.replaceChildren();
    function tag(key,value,label){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label+' ×';
      button.setAttribute('aria-label','Clear '+label);
      button.onclick=()=>command({kind:'clear',key,value});
      tags.append(button);
    }
    for(const [key,value] of Object.entries(filters)){
      if(key==='hide')value.forEach(category=>tag(key,category,'No '+category));
      else tag(key,value,key==='during'?labels[value]:key==='from'?'From '+value:
        key==='exclude'?'Except '+value:key==='subject'?'Subject: '+value:
        key==='category'?value[0].toUpperCase()+value.slice(1):key[0].toUpperCase()+key.slice(1));
    }
    el('field-count').textContent=count;
    restore.querySelector('span').textContent=count;
    el('field-undo').hidden=!history.length;
    el('field-reset').hidden=!tags.childElementCount;
    el('field-prev').hidden=pages.length===1;
    el('field-next').hidden=!next;
    const prompt=tags.childElementCount?'Try “Undo” or “Show all unread”':'Try “Just today” or “Hide promotions”';
    hint=pages.length>1?'Page '+pages.length:!ids.length?
      (tags.childElementCount?'No unread messages match.':'No unread messages in your inbox.'):prompt;
    light(null);
    icons.setAttribute('aria-label',count+' unread emails, newest first');
  }
  function display(values,fly){
    const incoming=new Set(values),added=[],previous=new Map();
    if(fly&&!reduced.matches&&!field.hidden){
      const bounds=scroll.getBoundingClientRect();
      for(const button of buttons.values()){
        const box=button.getBoundingClientRect();
        if(box.top<bounds.bottom&&box.bottom>bounds.top)previous.set(button,box);
      }
    }
    for(const effect of icons.getAnimations({subtree:true}))effect.cancel();
    for(const [id,button] of buttons){
      if(incoming.has(id))continue;
      if(selected===button)close();
      button.remove();buttons.delete(id);
    }
    ids=[...incoming];
    ids.forEach((id,i)=>{
      let button=buttons.get(id);
      if(!button){
        button=window.mailUI.envelope(pill,true);
        button.onclick=()=>toggle(button,id);
        buttons.set(id,button);
        added.push(button);
      }
      button.setAttribute('aria-label','Unread email '+(i+1)+' of '+ids.length);
      if(icons.children[i]!==button)icons.insertBefore(button,icons.children[i]||null);
    });
    const entry=icons.contains(document.activeElement)?document.activeElement:icons.firstElementChild;
    for(const button of buttons.values())button.tabIndex=button===entry?0:-1;
    root.hidden=!ids.length&&!requested&&!Object.keys(filters).length;
    field.hidden=collapsed;
    restore.hidden=!collapsed;
    caption();
    if(fly)scroll.scrollTop=0;
    geometry='';
    sky.hidden=!ids.length;
    layout(fly?[...icons.children]:added,previous);
  }
  function schedule(){
    clearTimeout(timer);
    if(allowed()&&navigator.onLine&&pages.length===1&&!pending){
      timer=setTimeout(()=>load(),60000*2**failures);
    }
  }
  async function load(action,signal){
    if(!allowed())return;
    if(!action&&(pending||!el('desktop-results').hidden||!el('vibe-page').hidden||el('jupiter').open)){
      schedule();return;
    }
    let updated={...filters},cursor=[''],record=false;
    if(action){
      const {kind,key,value}=action;
      if(kind==='unlight'||(kind==='undo'&&spotlight)){light(null);return;}
      if(kind==='keep'){
        if(!spotlight)throw Error('First try “Light up important emails”.');
        return load({...spotlight,highlight:false},signal);
      }
      if(kind==='sender'){
        if(!lastSender)throw Error('Open an email first to choose its sender.');
        return load({kind:'filter',key:action.exclude?'exclude':'from',value:lastSender,highlight:action.highlight},signal);
      }
      if(kind==='gather'){gather();return;}
      if(kind==='undo'){
        if(!history.length)throw Error('There’s no earlier filter.');
        updated=history.at(-1);
      }else if(kind==='filter'){
        updated[key]=key==='hide'?[...new Set([...(filters.hide||[]),value])]:value;
        if(key==='category'&&updated.hide){
          updated.hide=updated.hide.filter(item=>item!==value);
          if(!updated.hide.length)delete updated.hide;
        }
        if(key==='hide'&&updated.category===value)delete updated.category;
        if(key==='from'&&updated.exclude===value)delete updated.exclude;
        if(key==='exclude'&&updated.from===value)delete updated.from;
        record=JSON.stringify(updated)!==JSON.stringify(filters);
      }else if(kind==='clear'){
        if(key==='hide'&&filters.hide?.length>1)updated.hide=filters.hide.filter(item=>item!==value);
        else delete updated[key];
        record=true;
      }else if(kind==='next'){
        if(!next)throw Error('No more unread emails on this page.');
        cursor=[...pages,next];
      }else if(kind==='prev'){
        if(pages.length===1)throw Error('This is the first page.');
        cursor=pages.slice(0,-1);
      }else if(kind==='all')updated={};
      else throw Error('Try “Show all unread”.');
      close();
      lastSender='';
    }
    clearTimeout(timer);
    pending?.abort();
    const current=pending=new AbortController();
    const abort=()=>current.abort();
    signal?.addEventListener('abort',abort,{once:true});
    if(action)field.setAttribute('aria-busy','true');
    try{
      const data=await window.jupiter.unreadList(updated,cursor.at(-1),current.signal);
      if(current!==pending||current.signal.aborted||!allowed())return;
      if(!Array.isArray(data.ids))throw Error('Unread mail is unavailable.');
      const unchanged=!action&&data.ids.length===ids.length&&data.ids.every((id,i)=>id===ids[i])&&next===(data.next||'');
      if(action){
        if(action.highlight){light(action,data);failures=0;return;}
        if(record&&action.kind==='filter'){
          await illuminate(data.ids);
          if(current!==pending||current.signal.aborted||!allowed())return;
        }
        if(record){history.push(filters);if(history.length>24)history.shift();}
        if(action.kind==='undo')history.pop();
        if(action.kind==='all')history.length=0;
        collapsed=false;
      }
      filters=updated;pages=cursor;next=data.next||'';
      if(!unchanged)display(data.ids,!!action);
      else if(failures)caption();
      failures=0;
    }catch(error){
      if(current.signal.aborted||current!==pending)return;
      failures=Math.min(failures+1,3);
      if(action)throw error;
      if(!root.hidden)status.textContent='Couldn’t refresh. Showing the previous check.';
    }finally{
      signal?.removeEventListener('abort',abort);
      if(current===pending){
        pending=null;field.removeAttribute('aria-busy');schedule();
      }
    }
  }
  function gather(){
    close();lastSender='';
    if(!setting.checked){clear();return;}
    collapsed=true;requested=false;
    field.hidden=true;restore.hidden=false;
    restore.focus({preventScroll:true});
  }
  async function run(action,signal){
    signal?.throwIfAborted();
    const alreadyRequested=requested;
    requested=true;
    try{
      if(!allowed())throw Error('Open Home with your Workspace profile to see unread mail.');
      if(action.highlight&&!active()){
        await load({kind:'all'},signal);
        signal?.throwIfAborted();
      }
      await load(action,signal);
    }finally{
      if(!alreadyRequested&&root.hidden&&!pending){
        requested=false;
        if(!setting.checked)clearTimeout(timer);
      }
    }
  }
  function command(action){
    run(action).catch(()=>{status.textContent='Couldn’t load this view. Try again.';});
  }
  restore.onclick=()=>{
    collapsed=false;requested=true;field.hidden=false;restore.hidden=true;caption();
    layout([...icons.children]);el('field-gather').focus({preventScroll:true});
  };
  el('field-gather').onclick=gather;
  for(const [id,kind] of [['undo','undo'],['reset','all'],['prev','prev'],['next','next'],['keep','keep'],['unlight','unlight']]){
    el('field-'+id).onclick=()=>command({kind});
  }
  icons.addEventListener('keydown',event=>{
    const key=event.key;
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(key))return;
    event.preventDefault();
    const buttons=[...icons.children],i=buttons.indexOf(event.target);
    let target;
    if(key==='Home'||key==='End')target=key==='Home'?buttons[0]:buttons.at(-1);
    else if(key==='ArrowLeft'||key==='ArrowRight')target=buttons[i+(key==='ArrowLeft'?-1:1)];
    else{
      const origin=event.target.getBoundingClientRect(),dir=key==='ArrowUp'?-1:1;
      let closest=Infinity;
      for(const b of buttons){
        const box=b.getBoundingClientRect();
        const dy=(box.y+box.height/2-origin.y-origin.height/2)*dir;
        const dx=box.x+box.width/2-origin.x-origin.width/2;
        const distance=Math.hypot(dx*1.5,dy);
        if(dy>12&&distance<closest){target=b;closest=distance;}
      }
    }
    if(target){close();target.focus();target.scrollIntoView({block:'nearest'});}
  });
  icons.addEventListener('focusin',event=>{
    for(const b of buttons.values())b.tabIndex=event.target===b?0:-1;
  });
  function sync(){
    clearTimeout(timer);
    if(!allowed()){clear();return;}
    if(!navigator.onLine){
      failures=Math.max(1,failures);
      if(!root.hidden)status.textContent='Offline. Showing the previous check.';
      return;
    }
    if(!pending)timer=setTimeout(()=>load(),450);
  }
  setting.onchange=()=>{
    try{localStorage.setItem(pref,setting.checked?'on':'off');}catch{}
    clear();sync();
  };
  window.addEventListener('storage',e=>{
    if(e.key===pref){setting.checked=e.newValue!=='off';clear();sync();}
  });
  for(const event of ['workspace-page','studio-profile','studio-session','online','offline']){
    window.addEventListener(event,sync);
  }
  window.addEventListener('pagehide',()=>{shown=false;sync();});
  window.addEventListener('pageshow',()=>{shown=true;sync();});
  document.addEventListener('visibilitychange',sync);
  const observer=new ResizeObserver(()=>layout());
  observer.observe(scroll);
  scroll.addEventListener('scroll',position,{passive:true});
  document.addEventListener('pointerdown',e=>{if(!pill.contains(e.target)&&!e.target.closest('#mail-icons button'))close();});
  document.addEventListener('focusin',e=>{if(!root.contains(e.target))close();});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!active()||!el('desktop-voice-menu').hidden||window.desktopVoice?.isAsking())return;
    if(selected){const button=selected;close();button.focus({preventScroll:true});}
    else if(spotlight)light(null);
    else gather();
    e.stopImmediatePropagation();
  },true);
  const overlay=new MutationObserver(changes=>{
    if(selected&&changes.some(change=>!change.target.hidden))close();
    if(active())layout();
  });
  for(const id of ['desktop-results','vibe-page','desktop-voice-menu']){
    overlay.observe(el(id),{attributes:true,attributeFilter:['hidden']});
  }
  function active(){
    return !root.hidden&&!collapsed&&el('desktop-results').hidden&&el('vibe-page').hidden&&!document.querySelector('dialog[open]');
  }
  sync();
  return {run,get active(){return active();}};
})();
