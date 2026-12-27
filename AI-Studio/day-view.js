// The daily snapshot owns the order and evidence. Opening a row uses that snapshot's project number.
'use strict';
window.studioDayView=function(state,{esc,icon}){
  const {projects,changes,dateLabel,windowLabel,summary,notice}=state;
  const mode=['changes','next'].includes(state.mode)?state.mode:'all';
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
  const compact=projects.length===1&&entries.length<=1;
  return '<div class="day-overview" data-mode="'+mode+'">'+intro+
    '<div class="day-panels'+(compact?' is-compact':'')+'">'+(mode==='changes'?overnight+hero:hero+overnight)+list+'</div></div>';
};
