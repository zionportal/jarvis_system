// Transient, read-only desktop results. No provider data is stored outside the current view.
window.desktopCards=(()=>{
  const el=id=>document.getElementById(id);
  const deck=el('desktop-results'), grid=el('cards-grid'), restore=el('cards-restore');
  const microphone=el('desktop-voice'), title=el('cards-title'), source=el('cards-source');
  const mailRow=el('result-mail'), envelopes=el('result-envelopes'), pill=el('result-pill');
  let selected=null;
  const sections=[];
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
  function closePill(){
    if(!selected)return;
    selected.setAttribute('aria-expanded','false');
    selected=null;
    window.mailUI.fill(pill,null);
  }
  function clear(){
    closePill();
    sections.length=0;
    envelopes.replaceChildren();
    mailRow.hidden=true;
    deck.hidden=restore.hidden=true;
    grid.replaceChildren();
    title.textContent=source.textContent=restore.textContent='';
  }
  function layout(){
    if(deck.hidden)return;
    const count=grid.childElementCount, total=envelopes.childElementCount;
    mailRow.hidden=!total;
    deck.classList.toggle('mail-only',!!total&&!count);
    [...envelopes.children].forEach((button,i)=>{
      button.style.top=(-4*i*(total-1-i))+'px';
      const label=button.classList.contains('unread')?'Unread email ':'Email ';
      button.setAttribute('aria-label',label+(i+1)+' of '+total);
    });
    const columns=Math.min(count||1,deck.clientWidth>=940?3:deck.clientWidth>=610?2:1);
    deck.style.setProperty('--columns',columns);
    // Match the shallow arc and stagger of the original desktop inbox.
    [...grid.children].forEach((card,index)=>{
      card.classList.toggle('arc-peak',columns===3 && index%3===1 && index+1<count);
    });
    if(selected){
      const bubble=selected.getBoundingClientRect(), bounds=deck.getBoundingClientRect();
      const center=bubble.left+bubble.width/2;
      const left=Math.max(bounds.left+8,Math.min(center-pill.offsetWidth/2,bounds.right-8-pill.offsetWidth));
      pill.style.left=(left-mailRow.getBoundingClientRect().left)+'px';
      window.mailUI.fit(pill);
    }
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
    const cards=[...envelopes.children,...grid.children].map(card=>({card,box:card.getBoundingClientRect()}));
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
    caption();
    const target=next||envelopes.firstElementChild||grid.firstElementChild;
    if(!target){clear();microphone.focus();return;}
    layout();
    (target.querySelector('.card-dismiss')||target).focus({preventScroll:true});
  }
  function makeCard(service,label,heading,description,detail){
    const card=node('article','result-card '+service);
    card.setAttribute('role','listitem');
    const tag=node('div','card-tag');
    tag.append(icon(service),node('span','',label));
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
  // Keep older Jupiter connectors usable during an independent web rollout.
  function legacyHeader(row){
    const line=row.replace(/^Unread · /,'');
    const divider=line.indexOf(' — ');
    const from=divider<0?'':line.slice(0,divider);
    const email=from.match(/<([^<>]+)>$/)?.[1]||(/^[^\s@]+@[^\s@]+$/.test(from)?from:'');
    const name=from===email?'':from.replace(/\s*<[^>]*>$/,'').replace(/^"|"$/g,'').trim();
    return {name,email,subject:divider<0?line:line.slice(divider+3),unread:row.startsWith('Unread · ')};
  }
  function message(header){
    const button=window.mailUI.envelope(pill,header.unread);
    button.classList.add('result-envelope');
    button.onclick=()=>{
      const collapse=selected===button;
      closePill();
      if(!collapse){
        selected=button;
        button.setAttribute('aria-expanded','true');
        window.mailUI.fill(pill,header);
      }
      layout();
      if(!selected)return;
      pill.scrollIntoView({block:'nearest'});
      window.mailUI.reveal(pill,button);
    };
    return button;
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
  function caption(){
    const labels=new Set(), sources=new Set();
    for(const section of sections){
      section.nodes=section.nodes.filter(node=>node.parentNode);
      const {label,account,mail,period,empty,nodes}=section;
      if(!nodes.length)continue;
      labels.add(label);
      if(account)sources.add(account);
      if(!mail)sources.add(period);
      if(!empty){
        const noun=mail?'message':'event';
        const prefix=nodes.length===(mail?5:10)?(mail?'Latest ':'First '):'';
        sources.add(prefix+nodes.length+' '+noun+(nodes.length===1?'':'s'));
      }
    }
    title.textContent=[...labels].join(' & ');
    source.textContent=[...sources].join('  ·  ');
  }
  function show(groups){
    clear();
    for(const group of groups){
      const {service,query,items=[],error}=group;
      const mail=service==='inbox';
      if(!mail&&service!=='calendar')continue;
      const label=mail?(query==='is:unread'?'Unread mail':'Inbox'):'Calendar';
      const period=query==='tomorrow'?'Tomorrow':query==='today'?'Today':'Next 7 days';
      let nodes;
      if(error){
        nodes=[makeCard(service,label,'Couldn’t check '+(mail?'Gmail':'Calendar'),error)];
      }else if(!items.length){
        const empty=mail?(query==='is:unread'?'No unread mail':'No matching mail'):'No events';
        nodes=[makeCard(service,label,empty,mail?'No messages matched this inbox check.':period+' · Primary calendar')];
      }else{
        nodes=items.map((item,i)=>mail?message(group.headers?.[i]||legacyHeader(item)):event(item));
      }
      const empty=!!error||!items.length;
      (mail&&!empty?envelopes:grid).append(...nodes);
      sections.push({nodes,mail,label,empty,period,account:group.source?.split(' · ')[0]});
    }
    if(!grid.childElementCount&&!envelopes.childElementCount)return;
    caption();
    spread();
  }
  el('result-dismiss').onclick=()=>{
    const button=selected;
    closePill();
    if(button)remove(button);
  };
  function outside(e){
    if(selected&&!mailRow.contains(e.target)){closePill();layout();}
  }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
  el('cards-close').onclick=()=>{clear();microphone.focus();};
  el('cards-gather').onclick=()=>{
    closePill();
    deck.hidden=true;
    const count=grid.childElementCount+envelopes.childElementCount;
    const noun=mailRow.hidden?'card':grid.childElementCount?'result':'email';
    restore.textContent='Show '+count+' '+noun+(count===1?'':'s');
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
    if(selected){
      const button=selected;
      closePill();
      layout();
      button.focus();
      return;
    }
    clear();
    microphone.focus();
  },true);
  return {show,clear};
})();
