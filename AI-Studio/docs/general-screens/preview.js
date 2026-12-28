'use strict';
const {sizes,boxes,screens,shapeOf,pack,snap,instruction}=window.StudioRestingLayout;

// Sample values only for this offline preview. No accounts or device links are used.
const samples={
  events: ['Today',['09:30   Editorial review','13:00   Recording session']],
  news: ['Winter market opens downtown'],
  latest: ['A walk along the shoreline',['Photo essay · 6 min read','Published Monday']],
  keywords: ['Brunswick',['In the top 3|08','Positions 4–10|05','Outside the top 10|04','Awaiting a check|03']],
  tasks: ['Today',['Review brief','Select cover','Edit audio','Draft post']],
  email: ['Inbox',['Editorial team|8:26','Photo selection|8:12','Studio update|7:45','Weekly digest|7:02']],
  youtube: ['18,720','Views'],
  notes: ['For the next cut',['Open on the bridge.','Let the ambient sound lead.']],
  comments: ['Recent',['New thread','2 replies','Feedback','1 mention']],
  journal: ['Morning pages',['Gather references','Outline the next chapter']],
  finance: ['Monthly review',['Cash flow · Sample only','2 categories to review']],
  travel: ['Milwaukee',['Northbound · Today','Arrival at 9:25 AM']],
  recipes: ['Winter soup',['Prep time|15 min','Cook time|35 min','Servings|4','Ingredients|8']],
  contacts: ['People',['Maya','James','Olivia','Daniel']],
  upwork: ['4 matches',['2 proposals in review','1 interview this week']],
  etsy: ['3 ideas',['Wall art · Planners','Printable gift tags']],
  reminders: ['Today',['Check audio','Review notes','Pack gear','Call back']],
  activity: ['12','Updates'],
  traffic: ['8,420','Visits'],
  rankings: ['Search results',['Guide|#2','Services|#4','Overview|#5','Local page|#9']],
  leads: ['Pipeline',['4 inquiries','2 replies','3 calls','1 review']],
  content: ['This week',['Photo essay|Mon','Short video|Tue','Voice-over|Wed','Blog post|Thu']],
  notifications: ['Updates',['Draft ready','New reply','Review due','File saved']],
  camera: ['Private',['Camera disabled','No feed in preview']],
  subs: ['Renewals',['Storage','Hosting','Design tools','Streaming']],
  scripture: ['Psalm 23','Morning reading']
};

const $ = selector => document.querySelector(selector);
const icon = name => {
  const image=window.StudioRestingCards.icon(name);
  image.setAttribute('class','icon');
  return image.outerHTML;
};
const label = (name, type) => `<span class="label">${icon(type)}${name}</span>`;
const dims = shape => sizes[shape].join('×');
const repeat = (n, draw) => Array.from({length:n}, (_,i) => draw(i)).join('');

// A fictional rail diagram, drawn locally. No location, tracking service or map tiles.
function shoreline(isTrain) {
  const coast='M613 -6 L603 13 610 20 605 35 608 43 603 49 613 54 629 60 622 67 622 77 633 92 642 104 641 127 654 146 649 160 655 167 651 176 664 186 682 194 683 211 691 216 686 230 698 254 706 260 701 273 707 304 731 333 729 348 740 371 749 374 761 395 757 409 766 415 775 446';
  const cityPaths=repeat(36,i=>`M${115+i*21} -20l${30+i*2} 480M100 ${i*14}l720 ${-72+i*1.25}`);
  const streets=repeat(30,i=>`M${200+i*18} -10l${30+i*3} 470M100 ${i*16}l720 ${-90+i}`);
  const links='M200 418L472 306 580 245 609 150 632 122M217 0L246 81 331 131 476 150 609 150M115 292L295 209 465 213 578 196 651 176M410 443L398 368 479 295 452 180 483 87 576 68 608 43M703 442L655 362 556 339 518 275 506 153 542 70 527 -6M345 410L368 309 317 252 400 208 396 164 466 83 438 2M88 359L437 336 580 359 732 328M108 59L237 107 362 76 496 66 590 80M475 433L569 332 613 290 621 230 614 163 585 100 564 -10';
  const station = (x,y,name,major=false)=>`<circle cx="${x}" cy="${y}" r="${major?10:7}" fill="#041729" stroke="${major?'#ffca7e':'#91fbff'}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="3" fill="#efffff"/>
    <text x="${x-20}" y="${y+7}" text-anchor="end" font-size="${major?24:20}" font-weight="600" fill="${major?'#ffd99d':'#e0f8ff'}" stroke="#061b2b" stroke-width="5" paint-order="stroke">${name}</text>`;
  const marker = isTrain?`<g transform="translate(625 241)">
    <circle r="46" fill="#ffad4a13" stroke="#ffcb8650"/><circle r="32" fill="#fbc7721c" stroke="#ffd291a0"/>
    <circle r="21" fill="#ffc46c" stroke="#ffedca" stroke-width="2"/><g transform="translate(-14 -14) scale(1.16)" stroke="#082237" stroke-linecap="round" fill="none" stroke-width="2"><path d="${window.StudioRestingCards.icon('train').firstChild.getAttribute('d')}"/></g></g>`:'';
  return `<svg class="map" aria-hidden="true" viewBox="0 0 900 440" preserveAspectRatio="xMidYMid slice">
   <defs>
    <radialGradient id="lake"><stop stop-color="#0a4963"/><stop offset="1" stop-color="#081d36"/></radialGradient>
    <linearGradient id="land"><stop stop-color="#05182b"/><stop offset="1" stop-color="#12354c"/></linearGradient>
    <linearGradient id="shade"><stop stop-color="#051827"/><stop offset=".31" stop-color="#061a2ee6"/><stop offset=".56" stop-color="#071c2c00"/></linearGradient>
    <clipPath id="inland"><path d="${coast}H0V-6Z"/></clipPath>
   </defs>
   <rect width="900" height="440" fill="url(#lake)"/>
   <g stroke="#489abc" stroke-width=".9" fill="none" opacity=".31">${repeat(13,i=>`<path d="${coast}" transform="translate(${i*i*1.5+i*9} 0)"/>`)}</g>
   <g clip-path="url(#inland)">
    <rect width="900" height="440" fill="url(#land)"/>
    <g fill="#1a526055"><path d="M370 0l45 33-50 40-53-7-3-66zM400 130l60 10-32 57-49-37zM503 202l46-33 28 45-54 33zM387 331l60-7-12 54-39 12zM570 352l30-11 27 42-49 5z"/></g>
    <g fill="none" stroke="#599ab7"><path d="${cityPaths}" opacity=".31"/><path d="${streets}" transform="rotate(17 450 210)" opacity=".18"/><path d="${links}" stroke-width="2.5" opacity=".55"/></g>
    <path d="M211 310q50-51 113-22t99-35 86-28 94-32 83 11M280 12q132 10 178 53t145-16" stroke="#1a7191" stroke-width="5" fill="none"/>
   </g>
   <path d="${coast}" fill="none" stroke="#53cee2" stroke-width="2" opacity=".8"/>
   <rect width="900" height="440" fill="url(#shade)"/>
   <path d="M552 62L567 111 596 144 601 185 625 241 663 289 681 341 706 371 718 406" fill="none" stroke="#69faff" opacity=".17" stroke-width="14"/>
   <path d="M552 62L567 111 596 144 601 185 625 241 663 289 681 341 706 371 718 406" fill="none" stroke="#75f4ff" stroke-width="4" stroke-linejoin="round"/>
   ${station(552,62,'Milwaukee')}${station(601,185,'Racine',true)}${station(663,289,'Kenosha')}${station(718,406,'Chicago')}${marker}
   <g transform="translate(842 63)" fill="#a2e8f5"><text x="0" y="-20" font-size="15" text-anchor="middle">N</text><path d="M0-12 9 14 0 9-9 14Z"/></g>
   <text x="716" y="129" fill="#68bbd8" font-size="16" letter-spacing="3">LAKE</text><text x="716" y="152" fill="#68bbd8" font-size="16" letter-spacing="3">MICHIGAN</text>
  </svg>
  <span class="rail-info">
    ${label(isTrain?'Train tracker':'Maps',isTrain?'train':'map')}
    <span class="route-title">${isTrain?'Lakeshore':'Lake Michigan'}</span>
    <span class="route-sub">Chicago <span>→</span> Milwaukee</span>
    <span class="route-info">${isTrain?'Next stop':'Waypoint'}</span>
    <strong>Racine</strong><span class="eta">${isTrain?'12 min':'Wisconsin'}</span>
    <span class="map-caption">${isTrain?'08:54 AM  ·  Northbound':'Western shore'}</span>
  </span>`;
}

function calendar() {
  const days=repeat(35,i=>{
    const day=i-1;
    const type=day===28?'now':day<1||day>31?'muted':[3,9,15,18,22,30].includes(day)?'event':'';
    return `<span class="${type}">${day<1?day+30:day>31?day-31:day}</span>`;
  });
  return `<span class="month">${icon('calendar')}December <small>2026</small></span>
    <span class="days">${[...'SMTWTFS'].map(s=>`<b>${s}</b>`).join('')}${days}</span>
    <span class="today"><i></i>Today <strong>2 events</strong></span>`;
}

function weather() {
  return `${label("Racine, WI","compass")}<span class="degrees">34°<sup>F</sup></span>
   <span class="forecast">Partly cloudy</span>
   <svg class="sky" viewBox="0 0 220 152" aria-hidden="true">
     <defs><linearGradient id="mist" x2=".2" y2="1">
       <stop stop-color="#e8ffff"/><stop offset=".56" stop-color="#8ad4ee"/><stop offset="1" stop-color="#417394"/>
     </linearGradient><radialGradient id="sunlit" cx=".38" cy=".28" r=".8">
       <stop stop-color="#fff9cb"/><stop offset=".78" stop-color="#ffbf56"/><stop offset="1" stop-color="#ed8137"/>
     </radialGradient></defs>
     <g stroke="#ffca6f" stroke-width="4.4" stroke-linecap="round">
       ${repeat(12,i=>`<path d="M133 4v10" transform="rotate(${i*30} 133 66)"/>`)}
     </g>
     <circle cx="133" cy="66" r="40" fill="url(#sunlit)"/>
     <path d="M45 139a27 27 0 0 1 0-54 41 41 0 0 1 80-3 29 29 0 1 1 7 57z" stroke="#ccf4fd" stroke-width="1.7" fill="url(#mist)"/>
   </svg><span class="range">↑ 39° <em>↓ 26°</em></span>`;
}

function clock() {
  return `<svg class="dial" viewBox="0 0 200 200" aria-hidden="true">
    <circle r="95" cx="100" cy="100" fill="none" stroke="#4ba8bd66"/>
    <circle r="95" cx="100" cy="100" fill="none" stroke="#7af6ff" stroke-width="3" stroke-dasharray="185 14 14 88" transform="rotate(-83 100 100)"/>
    ${repeat(60,i=>`<path d="M100 12v${i%5?4:9}" transform="rotate(${i*6} 100 100)" stroke="${i%5?'#509aaa':'#baf9ff'}" stroke-width="${i%5?1.2:2}"/>`)}
    <circle r="3.5" cx="100" cy="5" fill="#ffce7d" transform="rotate(252 100 100)"/>
    </svg><span class="zone">CENTRAL</span><strong>8:42</strong><span class="period">AM</span>`;
}

function analytics(name,type,value,unit) {
  const points='0,119 18,110 37,112 57,94 76,98 95,86 113,95 131,75 150,81 170,62 189,72 207,57 226,73 245,78 265,98 283,96 301,74 321,82 341,64 359,45 378,49 397,37 414,54 434,62 452,53 473,32 491,31 510,43 529,21 547,12';
  return `<span class="total">${label(name,type)}<strong>${value}</strong><span>${unit} · 7 days</span></span>
   <span class="graph"><svg viewBox="0 0 560 148" aria-hidden="true" preserveAspectRatio="none">
   <defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#46edff" stop-opacity=".48"/><stop offset="1" stop-color="#1de6ef" stop-opacity="0"/></linearGradient></defs>
   ${repeat(5,i=>`<path d="M0 ${i*34+6}H558" stroke="#82c5d646" stroke-dasharray="3 7"/>`)}
   <polygon points="0,148 ${points} 547,148" fill="url(#fill)"/>
   <polyline points="${points}" fill="none" stroke="#70f7ff" stroke-width="3" stroke-linejoin="round"/>
   <circle cx="547" cy="12" r="10" fill="#edb7614d"/><circle cx="547" cy="12" r="5" fill="#ffd68b"/></svg>
   <span class="axis"><span>Dec 22</span><span>Dec 25</span><span>Dec 28</span></span></span>`;
}

function render(id) {
  const [name,shape,type]=boxes[id];
  const [title,lines]=samples[id]||[];
  if(id==='calendar') return calendar();
  if(id==='weather') return weather();
  if(id==='clock') return clock();
  if(id==='maps'||id==='train') return shoreline(id==='train');
  if(shape==='panoramic') return analytics(name,type,title,lines);
  if(shape==='square') return `${icon(type)}<strong>${title}</strong><small>${lines}</small>`;
  if(id==='stocks') return `${icon(type)}<span>AAA <em>▲ 1.2%</em></span><span>BBB <em>▼ 0.6%</em></span>`;
  if(id==='news') return `${icon(type)}<span class="headline">${title}</span>`;
  if(['gallery','video','slides'].includes(id)) return `<span class="scenic"></span>
    ${label(name,type)}<span class="caption"><small>${id==='video'?'02:16':id==='slides'?'Slide 01 / 08':'01 / 12'}</small><strong>Coastal light</strong></span>`;
  const rows=lines.map((line,i)=>{
    const [left,right]=line.split('|');
    const start=id==='tasks'?`<i class="check">${!i?'✓':''}</i>`:id==='email'?`<i class="avatar">${left[0]}</i>`:'';
    return `<span class="item">${start}${left}${right?`<em>${right}</em>`:''}</span>`;
  }).join('');
  return `${label(name,type)}<strong class="name">${title}</strong><span class="items">${rows}</span>`;
}

let screen='tv', editing=false, selected='', drag=null;
const layouts = Object.fromEntries(Object.entries(screens).map(([id,s])=>[id,s.tiles]));
const device=$('#device'), grid=$('#grid'), modal=$('dialog'), input=$('#command input');
const active=()=>screens[screen];
const tiles=()=>layouts[screen];
const say=text=>$('#hint').textContent=text;

function choose(id) {
  selected=id;
  grid.querySelectorAll('button').forEach(tile=>tile.classList.toggle('selected',tile.dataset.id===selected));
  $('#replace').disabled=!selected;
  if(selected){
    const [,x,y]=tiles().find(t=>t[0]===selected);
    const guide=$('#guides').checked?` · Column ${x}, row ${y}`:'';
    say(`${boxes[selected][0]} · ${dims(boxes[selected][1])}${guide}. Drag, use the arrow keys, or replace.`);
  }
}
function draw(focus=false) {
  const {columns,rows,title}=active();
  device.dataset.screen=screen;
  device.classList.toggle('editing',editing);
  device.classList.toggle('guides',editing&&$('#guides').checked);
  document.querySelectorAll('[data-view]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.view===screen));
  $('#arrange').setAttribute('aria-pressed',editing);
  $('#arrange').textContent=editing?'Done':'Arrange';
  $('#reset').disabled=tiles()===active().tiles;
  $('#replace').hidden=$('#guide-label').hidden=!editing;
  input.placeholder=screen==='tv'?'Move the train tracker to the top left':screen==='tablet'?'Move tasks to the top left':'Move website traffic to the bottom right';
  $('#device h1').textContent=title;
  grid.style.setProperty('--columns',columns);
  grid.style.setProperty('--rows',rows);
  $('#rail').innerHTML=screen==='laptop'?`<div role="img" aria-label="Laptop toolbar, 1 by 4">${['home','cabinet','mail','calendar','radar'].map(icon).join('')}</div>`:'';
  // All HTML is generated from fixed fixtures. Input can only select a known tile and corner.
  grid.innerHTML=tiles().map(([id,x,y])=>{
    const [name,shape]=boxes[id], [w,h]=shapeOf(id);
    return `<button class="tile ${id} ${shape}" data-id="${id}" aria-label="${name}, ${dims(shape)}, column ${x}, row ${y}" style="grid-area:${y}/${x}/span ${h}/span ${w}">
      ${render(id)}${editing&&$('#guides').checked?`<span class="badge">${dims(shape)}</span>`:''}</button>`;
  }).join('');
  say(editing?'Drag a box or type a placement. Other boxes make room.':'Select a box to focus. Choose Arrange to move or replace boxes.');
  choose(selected);
  if(focus&&selected) grid.querySelector(`[data-id="${selected}"]`)?.focus({preventScroll:true});
}

function move(id,x,y,method='exact') {
  const next=method==='exact'?pack(active(),tiles(),id,x,y):snap(active(),tiles(),id,x,y,method);
  if(!next) return say('No room at that position. Your layout is unchanged.');
  const animate=device.dataset.screen===screen&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const previous=new Map();
  if(animate) for(const el of grid.children) previous.set(el.dataset.id,el.getBoundingClientRect());
  layouts[screen]=next;
  selected=editing?id:'';
  draw(true);
  for(const el of grid.children){
    const before=previous.get(el.dataset.id);
    if(!before)continue;
    const after=el.getBoundingClientRect();
    if(before.x===after.x&&before.y===after.y)continue;
    el.animate([{transform:`translate(${before.x-after.x}px,${before.y-after.y}px)`},{transform:'none'}],
      {duration:330,easing:'cubic-bezier(.22,.72,.23,1)'});
  }
  if(!editing)say(`${boxes[id][0]} moved on ${screen==='tv'?'TV':screen}. All ${next.length} boxes still fit.`);
}

function openModal(title,mode) {
  $('#modal-title').textContent=title;
  modal.className=mode;
  $('dialog>p').hidden=true;
  $('#content').replaceChildren();
  modal.showModal();
}
function focusBox(id) {
  const [name,shape]=boxes[id];
  openModal(`${name} · ${dims(shape)} · Sample data`,'focus-box');
  const [w,h]=sizes[shape];
  const clone=grid.querySelector(`[data-id="${id}"]`);
  const el=document.createElement('div');
  el.className=clone.className;
  el.innerHTML=clone.innerHTML.replace(/id="([a-z]+)"/g,'id="focus-$1"').replace(/url\(#/g,'url(#focus-');
  $('#content').style.setProperty('--ratio',w/h);
  $('#content').style.setProperty('--w',w);
  $('#content').append(el);
}
function library(onlySelected=false) {
  const target=onlySelected?boxes[selected][1]:null;
  openModal(target?`Replace ${boxes[selected][0]}`:'Box library · 35 ideas','library');
  $('dialog>p').hidden=Boolean(target);
  $('#content').innerHTML=Object.keys(sizes).filter(key=>!target||key===target).map(shape=>{
    const items=Object.keys(boxes).filter(id=>boxes[id][1]===shape);
    const choices=items.map(id=>`<button data-choice="${id}">${icon(boxes[id][2])}${boxes[id][0]}</button>`).join('');
    return `<section><h3>${shape}<span>${dims(shape)}</span></h3>${choices||'<p>Toolbar · Laptop only</p>'}</section>`;
  }).join('');
}
function assign(id) {
  const shape=boxes[id][1], onScreen=tiles().find(t=>t[0]===id);
  const current=tiles().find(t=>t[0]===selected && boxes[selected][1]===shape);
  const pair=Object.keys(screens).find(key=>layouts[key].some(t=>boxes[t[0]][1]===shape));
  if(!onScreen&&!current&&pair) screen=pair;
  const dest=current||tiles().find(t=>boxes[t[0]][1]===shape);
  if(!dest) return;
  const currentId=dest[0];
  if((!onScreen||current)&&id!==currentId) layouts[screen]=tiles().map(([key,x,y])=>[
    key===currentId?id:key===id?currentId:key,x,y
  ]);
  modal.close();
  selected=editing?id:'';
  draw(true);
  if(!editing) focusBox(id);
}

document.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>{
  screen=btn.dataset.view; selected=''; input.value=''; draw();
});
$('#arrange').onclick=()=>{editing=!editing;selected='';$('#guides').checked=false;draw();};
$('#guides').onchange=()=>draw();
$('#reset').onclick=()=>{layouts[screen]=active().tiles;selected='';input.value='';draw();};
$('#command').onsubmit=event=>{
  event.preventDefault();
  const request=instruction(input.value,screen,layouts);
  if(request) {input.value='';screen=request[0];move(...request.slice(1));}
  else say(`Use a visible box and a corner. Try “${input.placeholder}”.`);
};
$('#replace').onclick=()=>library(true);
$('#browse').onclick=()=>library();
$('#close').onclick=()=>modal.close();
$('#content').onclick=event=>{
  const choice=event.target.closest('[data-choice]');
  if(choice)assign(choice.dataset.choice);
};
document.addEventListener('keydown',event=>{
  if(!editing||modal.open||event.target===input)return;
  const tile=event.target.closest('.tile');
  if(tile&&/^Arrow(Up|Down|Left|Right)$/.test(event.key)){
    event.preventDefault();
    const [id,x,y]=tiles().find(t=>t[0]===tile.dataset.id);
    move(id,x+Number(event.key==='ArrowRight')-Number(event.key==='ArrowLeft'),
      y+Number(event.key==='ArrowDown')-Number(event.key==='ArrowUp'),/Left|Right/.test(event.key)?'x':'y');
  }
});
grid.onclick=event=>{
  const tile=event.target.closest('[data-id]');
  if(!tile)return;
  if(!editing) focusBox(tile.dataset.id);
  else choose(tile.dataset.id);
};
grid.onpointerdown=event=>{
  const tile=event.target.closest('button');
  if(!editing||!tile||!event.isPrimary||event.button!==0)return;
  const id=tile.dataset.id, [,x,y]=tiles().find(t=>t[0]===id);
  choose(id);
  drag={id,x,y,left:event.clientX,top:event.clientY,pointer:event.pointerId};
  tile.setPointerCapture(event.pointerId);
};
grid.onpointermove=event=>{
  if(!drag||drag.pointer!==event.pointerId)return;
  const bounds=grid.getBoundingClientRect(), [w,h]=shapeOf(drag.id);
  const snap=(pos,delta,span,amount,wide)=>Math.max(1,Math.min(amount-wide+1,pos+Math.round(delta*amount/span)));
  drag.a=snap(drag.x,event.clientX-drag.left,bounds.width,active().columns,w);
  drag.b=snap(drag.y,event.clientY-drag.top,bounds.height,active().rows,h);
  const tile=grid.querySelector('.selected');
  tile.style.transform=`translate(${(drag.a-drag.x)*bounds.width/active().columns}px,${(drag.b-drag.y)*bounds.height/active().rows}px)`;
};
grid.onpointercancel=()=>{drag=null;draw();};
grid.onpointerup=event=>{
  if(!drag||drag.pointer!==event.pointerId)return;
  const {id,a,b,x,y}=drag;
  drag=null;
  if(a&&(a!==x||b!==y)) move(id,a,b,'drag');
  const tile=grid.querySelector('.selected');
  if(tile) tile.style.transform='';
};
draw();
