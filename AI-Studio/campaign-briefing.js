// Read-only summary of the open campaign. No provider requests or background work.
(function(scope,factory){
  const api=factory(scope?scope.studioDiscovery:require('./campaign-discovery'),
    scope?scope.studioMetrics:require('./campaign-metrics'));
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(scope)scope.studioBriefing=api;
})(typeof window==='undefined'?null:window,function(discovery,metrics){
  'use strict';
  const plural=(n,word)=>n+' '+word+(n===1?'':word.endsWith('search')?'es':'s');
  const spokenDay=day=>new Date(day+'T12:00:00Z').toLocaleDateString('en-US',
    {timeZone:'UTC',month:'long',day:'numeric'});
  function workSummary(keywords){
    let done=0,total=0,next;
    const assets={ready:0,draft:0,planned:0};
    for(const k of keywords){
      for(const step of k.rankPlan?.steps||[]){
        total++;
        if(step.done)done++;
        else if(!next||step.day<next.day)next={day:step.day,title:step.title,term:k.term};
      }
      // Empty format slots in the editor are placeholders, not saved assets.
      for(const angle of k.angles||[])for(const asset of Object.values(angle.assets||{})){
        if(Object.hasOwn(assets,asset.status))assets[asset.status]++;
      }
    }
    const plan=total?done+' of '+total+' plan steps complete':'No saved ranking plan';
    const content=assets.ready+assets.draft+assets.planned?
      assets.ready+' ready for review · '+plural(assets.draft,'draft')+' · '+assets.planned+' planned':'No saved assets';
    return {done,total,next,assets,plan,content};
  }
  function performanceSummary(data){
    const items=data.tracking||[];
    if(!items.length)return {text:'No performance links saved.'};
    if(!metrics.valid(items,data.keywords))return {text:'Saved readings could not be verified.'};
    // Pick the most recent comparable link. Never add results across channels or periods.
    const pairs=[];
    for(const item of items){
      const {latest,previous,delta}=metrics.summarize(item);
      const key=['responses','clicks','views'].find(k=>delta[k]!==null);
      if(key)pairs.push({item,latest,previous,key});
    }
    if(!pairs.length)return {text:plural(items.length,'link')+' saved. Two dated readings of the same metric are needed.'};
    const {item,latest,previous,key}=pairs.sort((a,b)=>b.latest.day.localeCompare(a.latest.day))[0];
    const channel={youtube:'YouTube',bluesky:'Bluesky'}[item.channel]||item.channel;
    const text='“'+item.title+'” on '+channel+' · '+key+(previous[key]===latest[key]?' held at '+latest[key]:
      ' went from '+previous[key]+' to '+latest[key])+
      ' between '+previous.day+' and '+latest.day+'.';
    return {text,spoken:text};
  }
  function build({project,campaign,report={},movement,tasks=[],unavailable=false,focus,hasCampaigns=false}){
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
    const open=tasks.filter(t=>!t.done).map(t=>t.title),taskCount=plural(open.length,'open task');
    if(!campaign){
      const warning=unavailable?'Campaigns are unavailable.':hasCampaigns?'':'No campaign in this folder.';
      const at=focus?.task?open.indexOf(focus.priority):-1;
      if(at>0)open.unshift(...open.splice(at,1));
      const priority={title:open[0]||'No open tasks',action:open.length?'First open item in the notebook.':''};
      if(at>=0)priority.action='Selected in the day overview.';
      const spoken=[project+'.',warning,taskCount+'.',open.length?'Start with '+open[0]+'.':''].filter(Boolean).join(' ');
      return {notebook:true,project,today,warning,priority,open,completed:tasks.length-open.length,spoken};
    }
    const {title,data}=campaign,market=data.market;
    const work=workSummary(data.keywords),link=performanceSummary(data),performance=link.text;
    const result=movement?.filter==='all'&&movement.market===market&&!report.marketMismatch?
      movement:discovery.movement(data,report,'all');
    const {counts,feeds,rows,tip}=result,comparable=counts.all-counts.unknown;
    const conflicts=rows.filter(r=>r.conflict).length,tracked=rows.filter(r=>r.kind==='Tracked').length;
    const highlights=['up','down'].map(direction=>rows.filter(r=>r.direction===direction)
      .sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))[0]).filter(Boolean);
    const initial=!comparable&&counts.all?[
      [counts.all,'checked'],[rows.filter(r=>!r.conflict&&r.position!=null&&r.position<=3).length,'top 3'],
      [rows.filter(r=>!r.conflict&&r.position===null&&r.rank.startsWith('Outside')).length,'outside page'],
      [conflicts,'conflicts']]:null;
    const coverage=tracked+' of '+data.keywords.length+' tracked keywords with readings · '+
      plural(rows.length-tracked,'opportunity search')+
      (conflicts?' · '+plural(conflicts,'conflict'):'');
    const warning=report.marketMismatch?'The search report covers another market.':
      report.error?(rows.length?'Refresh unavailable. Showing saved readings.':'Search report unavailable.'):
      report.loading||feeds.some(f=>f.status==='Checking')?'Checking the latest results.':
      !rows.length?'No matching Google desktop readings.':
      feeds.some(f=>f.stale)?'Some readings are stale. Check the dates before acting.':'';
    const summary=comparable?counts.up+' up, '+counts.down+' down and '+counts.same+' unchanged.':
      rows.length?result.overview:'';
    const period=tip?.delta!=null?tip.priorDay+' to '+tip.day:tip?.day;
    const selected=focus?.id===campaign.id&&focus?.revision===campaign.revision&&focus?.priority;
    const priority=selected?{title:focus.priority,action:focus.action,evidence:[focus.reason,focus.evidence].filter(Boolean).join(' ')}:
      tip?{title:tip.term,action:tip.action,
      evidence:[tip.conflict?tip.rank+' · '+tip.cross:tip.delta!==null?tip.prior+' → '+tip.rank:tip.rank,
        tip.change,tip.demand,tip.provider+' · '+period].join(' · ')}:
      work.next?{title:work.next.title,action:work.next.term,evidence:'Saved plan · Target '+work.next.day}:
      open.length?{title:open[0],action:'First open item in the project notebook.',evidence:''}:
      {title:'Establish a baseline',action:report.loading?'Wait for the current check to finish.':
        'Verify the campaign market and reviewed searches before assessing movement.',evidence:''};
    // Compare the two observed phrasings explicitly. A wording difference
    // is never a gain or a loss, even when both results are from today.
    const city=!selected&&tip?.kind==='Local wording'&&report.opportunityReview?.rows.find(r=>r.local?.term===tip.term);
    const pair=city&&Number.isInteger(city.position)&&city.position!==tip.position?
      'With the city in the search, the same site ranked #'+city.position+'.':'';
    const reading=selected?focus.reason:!tip||tip.conflict?'':(tip.delta?'It moved from '+tip.prior+' to '+tip.rank:
      'On '+spokenDay(tip.day)+', it was '+tip.rank.replace(/^Outside/,'outside the'))+'.';
    const other=highlights.find(r=>r!==tip);
    const change=other?other.term+' moved from '+other.prior+' to '+other.rank+'.':'';
    const spoken=[project&&project!==title?project+'.':'',title+'.',warning,summary,
      change,'Start with '+priority.title+'.',reading,pair,!selected&&tip?.monthly>0?'About '+tip.monthly+' searches per month.':'',
      selected||tip||!work.next?priority.action:'Target date '+work.next.day+'.',work.total?work.plan+'.':'',
      link.spoken,
      work.assets.ready?plural(work.assets.ready,'asset')+' ready for review.':'',open.length?taskCount+'.':''].filter(Boolean).join(' ');
    return {project,title,market,today,counts,comparable,coverage,feeds,warning,summary,priority,work,performance,initial,highlights,pair,
      open,taskCount,spoken};
  }
  function view(state,{esc,button,icon,titleBar}){
    const {project,title,market,today,counts,comparable,coverage,feeds,warning,priority,work,performance,notebook,open}=state;
    const back=notebook?'Back to notebook':'Back to campaign';
    const head=titleBar('graph','Morning briefing',button('briefRead',icon('wave'),'icoBtn','Read that back')+
      button('briefClose',icon('return')+back,'mb-back',back));
    const stats=notebook?[[open.length,'open'],[state.completed,'done']]:state.initial||
      [[counts.up,'up'],[counts.down,'down'],[counts.same,'unchanged'],[counts.unknown,'no comparison']];
    const strip=stats.map(([n,label])=>'<span><b>'+esc(n)+'</b> '+label+'</span>').join('');
    const highlights=(state.highlights||[]).map(r=>'<div class="mb-change mb-'+r.direction+'">'+
      '<strong>'+esc(r.change)+'</strong><span>'+esc(r.term)+'</span><b>'+esc(r.prior+' → '+r.rank)+'</b></div>').join('');
    const controls=notebook||!counts.all?'':'<div class="mb-actions">'+
      button('movementAll',icon('graph')+'Show keyword movement','mb-open','Show keyword movement')+
      button('movementNext','What to tackle'+icon('arrow'),'mb-next','What to tackle')+'</div>';
    const main='<section class="module mb-main">'+head+'<div class="mb-scroll" tabindex="0">'+
      '<div class="mb-project">'+esc([project!==title?project:'',title].filter(Boolean).join(' / '))+'</div>'+
      '<div class="mb-meta">'+esc([market,today+' CT'].filter(Boolean).join(' · '))+'</div>'+
      (notebook||counts.all?'<div class="mb-counts'+(state.initial?' mb-baseline':'')+'" aria-label="'+(notebook?'Project tasks':'Google desktop positions')+'">'+strip+'</div>':'')+
      (warning?'<p class="mb-warning" role="status">'+esc(warning)+'</p>':'')+
      (state.summary&&!highlights?'<p>'+esc(state.summary)+'</p>':highlights)+
      '<div class="mb-priority"><strong>'+icon('target')+(notebook&&!open.length?'Notebook':'Start here')+'</strong><h3>'+esc(priority.title)+'</h3>'+
      (priority.evidence?'<small>'+esc(priority.evidence)+'</small>':'')+(state.pair?'<p>'+esc(state.pair)+'</p>':'')+
      '<p>'+esc(priority.action)+'</p></div></div>'+controls+'</section>';
    if(notebook){
      const more=open.slice(1).map(t=>'<li>'+esc(t)+'</li>').join('');
      return '<div class="campaign-briefing mb-notebook">'+main+'<section class="module mb-side">'+
        titleBar('list','Project tasks')+'<div class="mb-work mb-scroll" tabindex="0">'+
        (more?'<h3>Also open</h3><ul>'+more+'</ul>':'<p>No other open tasks.</p>')+'</div></section></div>';
    }
    const next=work.next;
    const progress='<article class="mb-work"><h3>Saved work</h3><p>'+esc(work.plan)+'</p>'+
      (work.total?'<progress aria-label="Completed plan steps" value="'+esc(work.done)+'" max="'+esc(work.total)+'"></progress>':'')+
      (next?'<p>'+esc(next.title)+'</p><small>'+esc(next.term+' · Target '+next.day)+'</small>':'')+
      '<p>'+esc(work.content)+'</p>'+(open.length?'<small class="mb-tasks">'+esc(state.taskCount+' in the notebook')+'</small>':'')+'</article>';
    const sources=feeds.map(f=>'<small>'+esc(f.title+' · '+f.provider+' · '+f.day)+'<br>'+
      esc((f.stale?'Stale · ':'')+f.status+(f.due?' · Next due '+f.due:''))+
      (f.volumeDay?'<br>Google Ads · 12-month average · '+esc(f.volumeDay):'')+'</small>').join('');
    const side='<section class="module mb-side">'+titleBar('stack','Campaign progress')+
      '<div class="mb-scroll" tabindex="0">'+progress+'<article class="mb-performance"><h3>Link performance</h3><p>'+
      esc(performance)+'</p></article><article class="mb-coverage"><h3>Search coverage</h3><p>'+esc(coverage)+
      '</p>'+sources+'</article></div></section>';
    return '<div class="campaign-briefing">'+main+side+'</div>';
  }
  return {build,view};
});
