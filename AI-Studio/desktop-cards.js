// Transient, read-only cards. No provider data is stored outside the current view.
window.desktopCards=(()=>{
  const el=id=>document.getElementById(id);
  const deck=el('desktop-results'), grid=el('cards-grid'), restore=el('cards-restore');
  const microphone=el('desktop-voice'), title=el('cards-title'), source=el('cards-source');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const icons={
    inbox:'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm0 2 8 6 8-6',
    calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18M8 15h2m4 0h2',
    close:'m6 6 12 12M18 6 6 18',
    expand:'m6 9 6 6 6-6'
  };
  function node(tag,cls,text){
    const item=document.createElement(tag);
    item.className=cls;
    if(text!==undefined)item.textContent=text;
    return item;
  }
  function icon(name){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',icons[name]);
    svg.append(path);
    return svg;
  }
  function clear(){
    deck.hidden=restore.hidden=true;
    grid.replaceChildren();
    title.textContent=source.textContent=restore.textContent='';
  }
  function layout(){
    if(deck.hidden)return;
    const count=grid.childElementCount;
    const columns=Math.min(count,deck.clientWidth>=940?3:deck.clientWidth>=610?2:1);
    deck.style.setProperty('--columns',columns);
    // Match the shallow arc and stagger of the original desktop inbox.
    [...grid.children].forEach((card,index)=>{
      card.classList.toggle('arc-peak',columns===3 && index%3===1 && index+1<count);
    });
    deck.classList.toggle('scroll-cards',deck.scrollHeight>deck.clientHeight+1);
  }
  function spread(){
    restore.hidden=true;
    deck.hidden=false;
    layout();
    deck.scrollTop=0;
    if(reduced.matches)return;
    const origin=microphone.getBoundingClientRect();
    const bounds=deck.getBoundingClientRect();
    const cards=[...grid.children].map(card=>({card,box:card.getBoundingClientRect()}));
    cards.forEach(({card,box},i)=>{
      if(box.top>bounds.bottom || !card.animate)return;
      const dx=origin.left+origin.width/2-box.left-box.width/2;
      const dy=origin.top+origin.height/2-box.top-box.height/2;
      const tilt=Math.max(-9,Math.min(9,dx/45));
      card.animate([
        {transform:'translate('+dx+'px,'+dy+'px) scale(.15) rotate('+tilt+'deg)',opacity:0},
        {transform:'translate('+dx*.46+'px,'+(dy*.45-40)+'px) scale(.73) rotate('+tilt*.65+'deg)',opacity:1,offset:.44},
        {transform:'translateY(-4px) scale(1.01)',opacity:1,offset:.85},
        {transform:'none',opacity:1}
      ],{duration:460,delay:i*42,easing:'cubic-bezier(.25,.65,.3,1)',fill:'backwards'});
    });
  }
  function remove(card){
    const next=card.nextElementSibling||card.previousElementSibling;
    card.remove();
    if(!next){clear();microphone.focus();return;}
    layout();
    next.querySelector('.card-dismiss').focus({preventScroll:true});
  }
  function makeCard(service,label,heading,description,detail,unread=false){
    const card=node('article','result-card '+service);
    card.setAttribute('role','listitem');
    const tag=node('div','card-tag');
    tag.append(icon(service),node('span','',label));
    if(unread)tag.append(node('span','card-unread','Unread'));
    const close=node('button','card-dismiss');
    close.type='button';
    close.setAttribute('aria-label','Dismiss '+(service==='inbox'?'email':'calendar')+' card');
    close.title='Dismiss card';
    close.append(icon('close'));
    close.onclick=()=>remove(card);
    const content=node(detail?'button':'div','card-body');
    content.append(node('strong','card-heading',heading),node('span','card-description',description));
    if(detail){
      content.type='button';
      content.setAttribute('aria-expanded','false');
      const more=node('span','card-detail',detail);
      const arrow=node('span','card-expand');
      arrow.append(icon('expand'));
      more.hidden=true;
      content.append(more,arrow);
      content.onclick=()=>{
        more.hidden=!more.hidden;
        content.setAttribute('aria-expanded',String(!more.hidden));
        layout();
        if(!more.hidden)card.scrollIntoView({block:'nearest'});
      };
    }
    card.append(tag,content,close);
    return card;
  }
  function message(row){
    const unread=row.startsWith('Unread · ');
    const line=row.replace(/^Unread · /,'');
    const divider=line.indexOf(' — ');
    if(divider<0)return makeCard('inbox','Gmail','Inbox',line,'',unread);
    const from=line.slice(0,divider), subject=line.slice(divider+3);
    const sender=from.replace(/\s*<[^>]*>$/,'').replace(/^"|"$/g,'').trim()||from||'Unknown sender';
    return makeCard('inbox','Gmail',sender,subject||'(no subject)',from?'From '+from:'Inbox header',unread);
  }
  function event(row){
    const divider=row.indexOf(' · ');
    const stamp=divider<0?'Calendar':row.slice(0,divider);
    const name=divider<0?row:row.slice(divider+3);
    const match=/^(.+) (\d\d:\d\d [AP]M|all day)$/.exec(stamp);
    const day=match?match[1]:stamp;
    const time=match?match[2].replace(/^0/,'').replace('all day','All day'):'Event';
    return makeCard('calendar',day,time,name,'Primary calendar · Jupiter local time');
  }
  function show(groups){
    clear();
    const labels=[],sources=new Set();
    for(const group of groups){
      const {service,query,items=[],error}=group;
      const mail=service==='inbox';
      if(!mail&&service!=='calendar')continue;
      const label=mail?(query==='is:unread'?'Unread mail':'Inbox'):'Calendar';
      labels.push(label);
      if(group.source)sources.add(group.source.split(' · ')[0]);
      const period=query==='tomorrow'?'Tomorrow':query==='today'?'Today':'Next 7 days';
      if(!mail)sources.add(period);
      if(items.length){
        const noun=mail?'message':'event';
        const prefix=items.length===(mail?5:10)?(mail?'Latest ':'First '):'';
        sources.add(prefix+items.length+' '+noun+(items.length===1?'':'s'));
      }
      if(error){
        grid.append(makeCard(service,label,'Couldn’t check '+(mail?'Gmail':'Calendar'),error));
      }else if(!items.length){
        const empty=mail?(query==='is:unread'?'No unread mail':'No matching mail'):'No events';
        grid.append(makeCard(service,label,empty,mail?'No messages matched this inbox check.':period+' · Primary calendar'));
      }else{
        for(const item of items)grid.append(mail?message(item):event(item));
      }
    }
    if(!grid.childElementCount)return;
    title.textContent=labels.join(' & ');
    source.textContent=[...sources].join('  ·  ');
    spread();
  }
  el('cards-close').onclick=()=>{clear();microphone.focus();};
  el('cards-gather').onclick=()=>{
    deck.hidden=true;
    restore.textContent='Show '+grid.childElementCount+(grid.childElementCount===1?' card':' cards');
    restore.hidden=false;
    restore.focus();
  };
  restore.onclick=()=>{spread();el('cards-gather').focus({preventScroll:true});};
  window.addEventListener('resize',layout);
  window.addEventListener('pagehide',clear);
  window.addEventListener('workspace-page',clear);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.querySelector('dialog[open]')||!el('desktop-voice-menu').hidden)return;
    if(deck.hidden&&restore.hidden)return;
    e.stopImmediatePropagation();
    clear();
    microphone.focus();
  },true);
  return {show,clear};
})();
