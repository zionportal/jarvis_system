// All decisions use signed Cabinet reads and the project's saved comparisons.
// Calendar days and actual save times are deliberately separate.
(function(scope,factory){
  const api=factory(scope?.studioDiscovery||require('./campaign-discovery'),
    scope?.studioBriefing||require('./campaign-briefing'),scope?.studioMetrics||require('./campaign-metrics'));
  if(scope)scope.studioDay=api;
  else module.exports=api;
})(typeof window==='undefined'?null:window,function(discovery,briefing,metrics){
  'use strict';
  const zone='America/Chicago';
  const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
  const label=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'});
  const dayName=(day,full=false)=>new Date(day+'T12:00Z').toLocaleDateString('en-US',
    {timeZone:'UTC',weekday:full?'long':undefined,month:full?'long':'short',day:'numeric'});
  const counted=(n,word)=>n+' '+word+(n===1?'':'s');
  const join=values=>values.filter(Boolean).join(' · ');
  const cmp=(a,b)=>a.localeCompare(b,'en-US');
  function period(now){
    // Compare wall-clock boundaries in Chicago. The overnight interval may
    // contain 13 or 15 hours across daylight saving changes.
    const current=clock.format(now),today=current.slice(0,10);
    const yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
    const start=yesterday+' 18:00',end=today+' 08:00';
    function inWindow(stamp){
      if(typeof stamp!=='string'||!/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(stamp))return;
      const at=Date.parse(stamp);
      if(!Number.isFinite(at)||at>now)return;
      const local=clock.format(at);
      if(local>=start&&local<end)return {at,time:label.format(at)};
    }
    const windowLabel=dayName(yesterday)+', 6 PM – '+(current<end?'now':dayName(today)+', 8 AM')+' CT';
    return {today,yesterday,inWindow,windowLabel};
  }
  function summarize({folder,items,campaigns,reports,income},window){
    const {today,yesterday,inWindow}=window,events=[],choices=[],issues=new Set();
    const offer=(level,status,priority,reason,evidence,action,extra={})=>
      choices.push({level,status,priority,reason,evidence,action,...extra});
    const add=(stamp,title,detail,id)=>{
      const reading=inWindow(stamp);
      if(reading)events.push({...reading,title,detail,id});
    };
    if(!items)issues.add('Notebook unavailable');
    if(!campaigns)issues.add('Campaigns unavailable');
    const open=(items||[]).filter(t=>t.kind==='task'&&!t.done);
    for(const item of items||[]){
      const kind={note:'Note',task:'Task',link:'Link'}[item.kind];
      if(!kind)continue;
      add(item.created_at,item.title,kind+' added');
      if(item.revision>1)add(item.saved_at,item.title,item.kind==='task'?
        (item.done?'Task marked complete':'Open task updated'):kind+' edited');
    }
    open.forEach((task,i)=>offer(5,'Open task',task.title,i?'Open in the notebook.':'First open task in the notebook.',
      counted(open.length,'open task'),'Review the task details in the project notebook.',{task:true}));
    let due=0,ready=0,drafts=0,checked=0,gains=0,drops=0;
    const lead=income?.top;
    if(lead){
      const late=lead.due&&lead.review<today;
      due+=income.due;
      offer(lead.due?(late?0:1):lead.sales>=1?4:6,lead.stage,lead.title,
        lead.due?'Review scheduled for '+dayName(lead.review)+'.':
        lead.sales>=1?'Check repeat demand and actual costs.':'Test the offer before expanding it.',
        counted(income.active,'active experiment'),lead.next,{ideaId:lead.id,day:lead.review});
    }
    const comparisons=[];
    for(const c of campaigns||[]){
      const {id,title:campaign,data,revision}=c,context={id,campaign,revision};
      const report=reports.get(id)||{};
      if(report.error)issues.add('Search unavailable');
      if(report.marketMismatch)issues.add('Check search market');
      add(c.saved_at,campaign,c.revision>1?'Campaign saved':'Campaign created',id);
      const movement=discovery.movement(data,report);
      const brief=briefing.build({project:folder.title,campaign:c,report,movement});
      const {work,pair}=brief,{tip,counts,feeds}=movement;
      ready+=work.assets.ready;drafts+=work.assets.draft;
      checked+=counts.all;gains+=counts.up;drops+=counts.down;
      for(const [key,kind] of [['organic','Tracked keywords'],['opportunityReview','Opportunities']]){
        const group=report[key];
        if(!group?.update?.savedAt||group.day>today||group.day<yesterday)continue;
        const rows=movement.rows.filter(r=>(r.kind==='Tracked')===(key==='organic'));
        if(!rows.length)continue;
        const changed=rows.filter(r=>r.delta).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
        const best=changed[0],up=changed.filter(r=>r.delta>0).length;
        const detail=best?up+' up, '+(changed.length-up)+' down · '+best.term+' '+best.prior+' → '+best.rank+
          ' since '+dayName(best.priorDay):rows.some(r=>r.delta===0)?'No confirmed movement':'No comparable positions yet';
        add(group.update.savedAt,kind+' refreshed',campaign+' · '+detail,id);
      }
      // A target date is a deadline, never evidence of work performed.
      function target(day,title,subject,action,keyword){
        if(!day)return;
        const late=day<today,now=day===today;
        if(late||now)due++;
        offer(late?0:now?1:7,late?'Overdue':now?'Due today':'Upcoming',title,
          (late?'Past its target date of ':now?'Target date is today, ':'Next target date is ')+dayName(day)+'.',
          subject,action,{...context,day,keyword});
      }
      data.keywords.forEach((k,keyword)=>{
        for(const step of k.rankPlan?.steps||[])if(!step.done)
          target(step.day,step.title,k.term,'Review the unfinished step in the campaign plan.',keyword);
        for(const a of k.angles)for(const [format,asset] of Object.entries(a.assets)){
          const title=asset.title||k.term;
          if(asset.status==='ready')offer(4,'Ready for review',title,'Saved work is ready for your review.',
            k.term,'Check the content before publishing.',{...context,keyword,format});
          else if(asset.day)target(asset.day,title,k.term,'Review the unfinished content and its target date.',keyword);
          else if(asset.status==='draft')offer(8,'In progress',title,'A saved draft is waiting.',k.term,
            'Continue editing the draft.',{...context,keyword,format});
        }
      });
      for(const link of c.links||data.tracking||[]){
        if(link.points?.length<2)continue;
        const {latest,previous,delta}=metrics.summarize(link);
        const key=['responses','clicks','views'].find(k=>delta[k]!==null&&delta[k]!==0);
        if(!key)continue;
        const evidence=link.channel+' · '+previous[key]+' → '+latest[key]+' '+key+
          ' · '+dayName(previous.day)+' – '+dayName(latest.day);
        comparisons.push({day:latest.day,evidence});
        if(latest.day>=yesterday&&latest.day<=today)offer(delta[key]<0?3:6,'Performance',link.title,
          'The latest two saved readings differ.',evidence,'Compare the two readings and check what changed on this channel.',context);
      }
      if(!tip)continue;
      const source=report[tip.kind==='Tracked'?'organic':'opportunityReview'];
      const stale=feeds.some(f=>f.stale)||['paused','limited','unavailable'].includes(source?.update?.state);
      if(stale)issues.add('Check search dates');
      const lower=tip.delta<0;
      const level=stale||tip.conflict?9:lower?2:tip.monthly>0&&tip.position!==1?4:6;
      const reason=stale?'Confirm the saved readings before changing course.':
        tip.conflict?'The sources disagree on this position.':
        lower?'The latest comparable check shows a drop of '+counted(-tip.delta,'position')+'.':
        tip.cityTarget?'The city-specific search is one place outside the top three.':
        tip.delta>0?'The latest comparable check shows a gain.':
        tip.monthly>0?'This search has measured demand.':'Review the latest saved position.';
      offer(level,stale?'Verify readings':tip.conflict?'Check sources':lower?'Rank drop':'Search opportunity',
        tip.term,reason,[brief.priority.evidence,pair].filter(Boolean).join('. '),tip.action,
        {...context,search:true,delta:tip.delta,keyword:data.keywords.findIndex(k=>k.term===tip.term)});
    }
    if(!choices.length)offer(10,issues.size?'Incomplete':'No pending work',issues.size?'Review missing data':'No open action recorded',
      issues.size?'Some saved information could not be read.':'No dated steps or open tasks were found.','',
      issues.size?'Refresh the overview to try again.':'Open the project to review its notebook.');
    choices.sort(order);
    const first=choices[0],count=campaigns?.length;
    const progress=join([income?.count&&counted(income.count,'idea'),due&&counted(due,'due item'),open.length&&counted(open.length,'open task'),
      ready&&ready+' ready',drafts&&counted(drafts,'draft'),count>1&&counted(count,'campaign'),
      checked&&(gains||drops?gains+' up, '+drops+' down':checked+' checked')]);
    const comparison=comparisons.sort((a,b)=>cmp(b.day,a.day))[0];
    const detail=join([progress,comparison?.evidence]);
    return {...first,folder,income,project:folder.title,cabinet:folder.cabinet,detail:detail||first.priority,
      urgent:first.level<=1,events,queue:choices.filter(c=>c.level<10).slice(0,6),warning:[...issues].join(' · '),due};
  }
  function order(a,b){
    return a.level-b.level||cmp(a.day||'',b.day||'')||(a.delta||0)-(b.delta||0);
  }
  function build(records,now=new Date()){
    const window=period(now);
    const projects=records.map(record=>summarize(record,window)).sort((a,b)=>order(a,b)||
      cmp(a.project,b.project)||cmp(a.cabinet,b.cabinet)||cmp(a.folder.id,b.folder.id));
    const changes=[],queue=[];
    let due=0,partial=0;
    projects.forEach((p,i)=>{
      p.index=i+1;due+=p.due;if(p.warning)partial++;
      for(const event of p.events)changes.push({...event,index:p.index,project:p.project});
      for(const item of p.queue)queue.push({...item,index:p.index,project:p.project});
    });
    changes.sort((a,b)=>b.at-a.at||a.index-b.index);
    queue.sort(order);
    const summary=join([counted(projects.length,'project'),counted(changes.length,'overnight update'),
      due?due+' due or overdue':partial?'':'No deadlines due']);
    const notice=partial?'Review missing or stale data in '+counted(partial,'project')+'.':'';
    const opportunities=projects.filter(p=>p.income?.count);
    const receipts=opportunities.map(p=>p.income.totalConfirmed).filter(Number.isSafeInteger);
    const gross=receipts.length?receipts.reduce((a,b)=>a+b,0):null;
    const nights=opportunities.map(p=>p.income.overnight).filter(n=>n?.day===window.today&&Number.isSafeInteger(n.gross));
    const overnightGross=nights.length?nights.reduce((sum,n)=>sum+n.gross,0):null;
    return {mode:'all',projects,changes,opportunities,gross,overnightGross,upNext:queue.slice(1,6),notice,summary,
      windowLabel:window.windowLabel,dateLabel:dayName(window.today,true)};
  }
  // Only a user-selected preference, held for this view. No mood tracking or game launch.
  const games=Object.freeze({
    play:{title:'What sounds good?',detail:'Choose a quick match in Halo or a quiet quest in The Elder Scrolls Online.'},
    match:{title:'Halo',detail:'Pick a familiar playlist for one match. See how you feel before queuing for another.'},
    roam:{title:'The Elder Scrolls Online',detail:'Pick a zone you enjoy. Follow a side quest or wander for a while.'}
  });
  function spoken(state){
    const {mode,changes,projects,notice}=state,first=projects[0];
    if(Object.hasOwn(games,mode))return [first?.urgent?'You have a due item in '+first.project+'.':'',
      games[mode].title+'.',games[mode].detail].filter(Boolean).join(' ');
    if(mode==='income'){
      const amounts=state.gross==null?'No receipts recorded.':
        (state.gross/100).toFixed(2)+' dollars in recorded gross receipts across all dates.';
      const overnight=state.overnightGross==null?'No overnight breakdown recorded.':
        (state.overnightGross/100).toFixed(2)+' dollars in gross receipts recorded overnight.';
      const count=state.leads?.rows?.length;
      const leads=count?counted(count,'recent Upwork lead')+'. Verify availability before bidding.':'';
      return [overnight,amounts,leads,...state.opportunities.filter(p=>p.income.top).slice(0,3)
        .map(p=>p.project+'. '+p.income.top.title+'. '+p.income.top.next)].join(' ');
    }
    if(mode==='outlook'){
      const info=state.outlook;
      if(!info)return 'Checking the forecast and headlines.';
      return [info.weather?.detail||'Forecast unavailable.',info.local[0]?.title,info.world[0]?.title].filter(Boolean).join(' ');
    }
    const lead=counted(projects.length,'project')+'.';
    const updates=changes.length?counted(changes.length,'overnight update')+'. '+
      changes.slice(0,mode==='changes'?3:1).map(e=>e.project+'. '+e.title+'. '+e.detail+'.').join(' '):
      'No timestamped updates found overnight.';
    const next=!first?'No project folders yet.':first.level===10&&!first.warning?'No open action recorded.':
      'Start with '+first.project+'. '+first.priority+'. '+first.reason+' '+first.action;
    const second=mode==='next'&&state.upNext[0];
    return [mode==='all'&&lead,mode!=='next'&&updates,mode!=='changes'&&next,
      second&&'Then '+second.project+'. '+second.priority+'.',notice].filter(Boolean).join(' ');
  }
  // Fetch at most two folders at once. One offline connector cannot conceal
  // another folder's notebook, or cause a retry to use a paid provider.
  async function load(folders,session,signal,portfolio=false){
    signal.throwIfAborted();
    if(portfolio){
      try{
        const snapshot=await session.request('cabinet-day',{},{signal:AbortSignal.any([signal,AbortSignal.timeout(16000)])});
        signal.throwIfAborted();
        const grouped=new Map(snapshot.records.map(r=>[r.folderId,r]));
        return build(folders.map(folder=>{
          const data=grouped.get(folder.id)||{items:[],campaigns:[]};
          return {...data,folder,reports:new Map(data.reports)};
        }));
      }catch{signal.throwIfAborted();}
    }
    const records=new Array(folders.length);
    let cursor=0;
    async function read(action,args){
      const deadline=AbortSignal.timeout(14000);
      try{return await session.request(action,{...args,overview:true},{signal:AbortSignal.any([signal,deadline])});}
      catch{signal.throwIfAborted();return null;}
    }
    async function worker(){
      while(cursor<folders.length){
        signal.throwIfAborted();
        const at=cursor++,folder=folders[at],args={folderId:folder.id};
        const [book,list]=await Promise.all([read('cabinet-open',args),read('campaign-list',args)]);
        const reports=new Map();
        for(const c of list?.campaigns||[]){
          signal.throwIfAborted();
          if(book?.linked===false)continue;
          const report=await read('campaign-briefing',{...args,id:c.id,revision:c.revision});
          reports.set(c.id,report||{error:true});
        }
        records[at]={folder,items:book?.items,campaigns:list?.campaigns,reports};
      }
    }
    await Promise.all([worker(),worker()]);
    signal.throwIfAborted();
    const result=build(records);
    if(portfolio)result.notice='Partial overview. Refresh for income and full project details. '+result.notice;
    return result;
  }
  return {load,build,spoken,period,games};
});
