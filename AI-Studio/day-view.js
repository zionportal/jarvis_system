// The daily snapshot owns the order and evidence. Opening a row uses that snapshot's project number.
'use strict';
window.studioDayView=function(state,{esc,icon}){
  const {projects,changes,dateLabel,windowLabel,summary,notice}=state;
  const mode=['changes','next','income','outlook','play','match','roam'].includes(state.mode)?state.mode:'all';
  const text=value=>esc(String(value??''));
  const glyph=key=>{const mark=icon(key);return mark?.outerHTML||mark||'';};
  const field=(tag,cls,value)=>value?'<'+tag+' class="'+cls+'">'+text(value)+'</'+tag+'>':'';
  const select=(index,cls,label,body,entry)=>'<button type="button" class="'+cls+'"'+
    (entry==null?'':' data-entry="'+entry+'"')+
    ' data-day-action="select" data-index="'+text(index)+'" aria-label="'+text(label)+'">'+body+'</button>';
  const head=(key,title,count)=>'<header>'+glyph(key)+'<h2>'+title+'</h2>'+
    (count==null?'':'<span class="day-count">'+text(count)+'</span>')+'</header>';

  const modes=[['all','All'],['changes','Overnight changes'],['next','Priority']];
  const intro='<div class="day-intro"><div class="day-caption"><div class="day-date">'+
    glyph('sunrise')+text(dateLabel)+'</div>'+field('p','day-summary',summary)+field('p','day-notice',notice)+
    '</div><div class="day-modes" role="group" aria-label="Daily view">'+modes.map(([key,label])=>
      '<button type="button" data-day-action="'+key+'" aria-pressed="'+(key===mode)+'">'+label+'</button>'
    ).join('')+'</div></div>';

  const first=projects[0];
  const hero=!first?'':'<section class="day-hero'+(first.urgent?' is-urgent':'')+'">'+head('task','Tackle first')+
    '<div class="day-scroll day-focus" tabindex="0" role="region" aria-label="Priority details">'+
      field('p','day-context',[first.cabinet,first.campaign].filter(s=>s&&s!==first.project).join(' / '))+
      '<h3>'+text(first.project)+'</h3>'+field('strong','day-priority',first.priority)+
      field('p','day-reason',first.reason)+field('p','day-evidence',first.evidence)+
      (first.action?'<div class="day-step"><strong>Next step</strong><p>'+text(first.action)+'</p></div>':'')+
      field('p','day-warning',first.warning)+'</div><footer>'+field('span','day-status',first.status)+
      select(first.index,'day-open','Open briefing for '+first.project,'Open briefing'+glyph('arrow'))+'</footer></section>';

  const next=mode==='next',entries=next?state.upNext.map(p=>({index:p.index,project:p.project,
    title:p.priority,time:p.status,detail:p.campaign})):changes;
  const overnight='<section class="day-changes">'+head(next?'next':'note',next?'Up next':'Overnight',entries.length)+
    (next?'':field('p','day-window',windowLabel))+(entries.length?
    '<ol class="day-scroll">'+entries.map((change,i)=>'<li>'+select(change.index,'day-change',
      (next?'Next item ':'Update ')+(i+1)+' for '+change.project+' · '+change.title,
      '<span class="day-stamp"><span>'+text(change.project)+'</span>'+field('span','day-time',change.time)+'</span>'+
      '<strong>'+text(change.title)+'</strong>'+field('span','day-detail',change.detail),i)+'</li>').join('')+'</ol>':
    '<p class="day-quiet">'+(next?'No further actions recorded.':'No updates recorded in this window.')+'</p>')+'</section>';

  const list='<section class="day-projects">'+head('folder','Projects',projects.length)+
    '<ol class="day-scroll">'+projects.map(p=>'<li>'+select(p.index,'day-project'+(p.urgent?' is-urgent':''),
      'Project '+p.index+' · '+p.project,
      '<span class="day-number">'+text(String(p.index).padStart(2,'0'))+'</span><span class="day-title">'+
      '<span class="day-project-head"><strong>'+text(p.project)+'</strong>'+field('span','day-status',p.status||p.cabinet)+'</span>'+
      field('span','day-detail',p.index===1?p.detail:p.priority)+field('span','day-warning',p.warning)+'</span>'+glyph('next'))+
      '</li>').join('')+'</ol></section>';
  const opportunities=state.opportunities||[],info=state.outlook;
  const money=value=>value===null?'No receipts recorded':(value/100).toLocaleString('en-US',
    {style:'currency',currency:'USD'})+' gross · all dates';
  const tile=(action,key,label,detail)=>'<button class="day-tile" type="button" data-day-action="'+action+
    '" aria-pressed="'+(mode===action)+'">'+glyph(key)+'<span><strong>'+text(label)+'</strong><small>'+text(detail)+'</small></span></button>';
  const ideas=opportunities.reduce((sum,p)=>sum+p.income.count,0);
  const recent=state.leads?.rows?.length||0;
  const leads=recent?recent+' recent Upwork '+(recent===1?'lead':'leads'):'';
  const overnightMoney=state.overnightGross==null?'':money(state.overnightGross).replace('all dates','overnight');
  const strip=!state.portfolio?'':'<div class="day-strip">'+
    tile('income','growth','Income · '+ideas+' ideas'+(recent?' · '+recent+(recent===1?' lead':' leads'):''),overnightMoney||money(state.gross))+
    tile('outlook','sunrise',info?.weather?.title||'Weather',info?.weather?.detail||(info?'Forecast unavailable':'Checking forecast…'))+
    tile('outlook','location','Local news',info?.local[0]?.title||(info?'No current stories':'Checking headlines…'))+
    tile('outlook','globe','World news',info?.world[0]?.title||(info?'No current stories':'Checking headlines…'))+'</div>';
  function feed(key,title,entries,source){
    const stamp=row=>new Date(row.at).toLocaleString('en-US',{timeZone:'America/Chicago',
      month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' CT';
    const stories=(entries||[]).filter(row=>/^https:\/\/[^\s]+$/.test(row?.url));
    return '<section>'+head(key,title)+'<div class="day-scroll" tabindex="0">'+
      (stories.map((row,i)=>'<a class="day-story" data-source="'+key+'" data-story="'+(i+1)+'" target="_blank" '+
        'rel="noopener noreferrer" referrerpolicy="no-referrer" href="'+text(row.url)+'">'+
        field('small','day-status',stamp(row))+field('strong','',row.title)+field('p','day-detail',row.detail)+
        '<span>'+text(source)+glyph('link')+'</span></a>'+
        (key==='sunrise'?'':'<button type="button" class="day-investigate" data-day-action="research-'+
           (key==='location'?'local':'world')+'" data-index="'+(i+1)+'">'+glyph('book')+'Investigate '+
           (key==='location'?'local':'world')+' story '+(i+1)+'</button>')).join('')||
        field('p','day-quiet',info?'No current report. Try refreshing later.':'Checking sources…'))+'</div></section>';
  }
  function income(){
    const totals=key=>opportunities.reduce((sum,p)=>sum+p.income[key],0);
    return '<section class="day-income">'+head('growth','Income experiments',ideas)+
      '<div class="day-scroll" tabindex="0">'+field('h3','',money(state.gross))+
      field('p','day-detail',overnightMoney||'No overnight breakdown recorded.')+
      field('p','day-detail','Manual receipts only. Estimates and projected sales are excluded.')+
      field('p','day-detail',leads&&leads+' · Check availability and terms in Upwork.')+
      field('p','day-stages',totals('firstSale')+' with a sale · '+totals('repeat')+' with repeat sales')+
      field('p','day-detail','Choose an idea to review the evidence, set a test or record a result.')+'</div></section>'+
      '<section class="day-avenues">'+head('folder','Avenues',opportunities.length)+'<ol class="day-scroll">'+
      opportunities.map((p,i)=>'<li>'+select(p.index,'day-change','Explore '+p.project,
        '<span class="day-stamp">'+(i+1)+' · '+text(p.project)+field('span','day-time',p.income.top?.stage||'Paused')+'</span>'+
        field('strong','',p.project==='Upwork'&&recent?leads:p.income.top?.title||'Review saved work')+
        field('span','day-detail',p.project==='Upwork'&&recent?state.leads.rows[0].title:p.income.top?.next))+'</li>').join('')+
      (!ideas?'<li class="day-quiet">No experiments recorded.</li>':'')+'</ol></section>';
  }
  const game=window.studioDay?.games?.[mode];
  function play(){
    const pick=(key,label)=>'<button type="button" class="day-choice" data-day-action="'+key+'" aria-pressed="'+
      (key===mode)+'">'+text(label)+'</button>';
    return '<section class="day-hero">'+head('sunrise','Take a break')+
      '<div class="day-scroll day-focus" tabindex="0">'+field('h3','',game.title)+
      field('p','day-reason',game.detail)+field('p','day-warning',first?.urgent?'Due in '+first.project+' · '+first.priority:'')+
      '<div class="day-play">'+pick('match','Quick match')+pick('roam','Explore')+pick('next','Back to priorities')+
      '</div></div></section>'+list;
  }
  const compact=projects.length===1&&entries.length<=1&&mode!=='outlook'&&mode!=='income'&&!game;
  const panels=game?play():mode==='income'?income():mode==='outlook'?
    feed('sunrise','Forecast',info?.weather?[info.weather]:[],'National Weather Service')+
    feed('location','Local news',info?.local,'Google News')+feed('globe','World news',info?.world,'BBC News'):
    (mode==='changes'?overnight+hero:hero+overnight)+list;
  return '<div class="day-overview" data-mode="'+mode+'">'+intro+strip+
    '<div class="day-panels'+(compact?' is-compact':'')+'">'+panels+'</div></div>';
};
