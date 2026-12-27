// The campaign stays inside the open Cabinet project. All private state dies with the folder.
window.studioCampaign = (() => {
  "use strict";
  const paths={
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
  box:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 12h18M10 7h4m-4 9h4',
  mail:'M2 5h20v14H2z M2 6l10 7L22 6',
  folder:'M2 6V5q0-2 2-2h5l3 3h8q2 0 2 2v10q0 2-2 2H4q-2 0-2-2zM2 10h20',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2Zm2-3v6m10-6v6M3 11h18m-14 4h2m3 0h2m3 0h.2',
  wave:'M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-9v4',
  mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5.5 11a6.5 6.5 0 0 0 13 0M12 18v3m-3 0h6',
  target:'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l6-6m-1-3v4h4M18 6l3-3',
  video:'M4 5h10q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM16 10l6-4v12l-6-4',
  film:'M3 3h18v18H3zM7 3v18M17 3v18M3 8h4m-4 4h4m-4 4h4m10-8h4m-4 4h4m-4 4h4M7 12h10',
  paper:'M5 2h10l5 5v15H5zM14 2v6h6M9 12h7m-7 4h7',
  photos:'M3 5h18v14H3ZM3 17l6-6 5 5 3-3 4 4M16 9h.01',
  thumb:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2zM10 8l6 4-6 4z',
  pin:'M8 21c1.7-4.7 2.4-10.4 3.2-11.7 1.8-2.9 3.6.2 2 2.8-1.5 3.8 5.8 4.1 5.8-2.6C19 4 12.8 1.2 7.8 4.4 4.1 6.7 4 13 6.6 14.1 M10.5 15c1.6 3.2 9.5 3.3 10-5.2',
  portrait:'M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM4 16l5-5 5 5 3-3 3 3M14 7h.1',
  graph:'M3 18V4m0 14h18M6 14l5-5 3 3 7-8m-5 0h5v5',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  light:'M9 18h6m-5 3h4M9 15C9 13 5 13 5 8a7 6 0 1 1 14 0c0 5-4 5-4 7z',
  stack:'M2 7l10-5 10 5-10 5-10-5Zm0 5 10 5 10-5M2 17l10 5 10-5',
  expand:'M9 3H3v6m0-6 7 7m5-7h6v6m0-6-7 7M3 15v6h6m-6 0 7-7m11 1v6h-6m6 0-7-7',
  gather:'M10 4v6H4m6 0L3 3m11 1v6h6m-6 0 7-7M10 20v-6H4m6 0-7 7m11-1v-6h6m-6 0 7 7',
  arrow:'M3 12h17m-7-7 7 7-7 7',right:'M9 5l7 7-7 7',back:'M15 5l-7 7 7 7',down:'M5 9l7 7 7-7',
  out:'M5 19 19 5M7 5h12v12',return:'M21 5v10H4m5-5-5 5 5 5',
  plus:'M12 4v16M4 12h16',close:'M5 5l14 14M19 5 5 19',
  tick:'M4 12l5 5L20 6',check:'M21 12a9 9 0 1 1-9-9q2.5 0 4 .8M8 11l4 4 9-10',
  play:'M7 4l13 8-13 8z',pause:'M7 5v14M17 5v14',rewind:'M6 5v14m12-14L8 12l10 7z',
  edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',save:'M3 3h14l4 4v14H3z M8 3v7h8V3m-9 18v-7h10v7',
  keyboard:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M9 15h6',
  list:'M9 6h12M9 12h12M9 18h12M3 5l1 1 2-2m-3 7 1 1 2-2m-3 7 1 1 2-2',
  location:'M12 22s7-7 7-13A7 7 0 1 0 5 9c0 6 7 13 7 13Zm2.5-13a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2',
  soundoff:'M3 9h3l6-5v16l-6-5H3zM16 10l5 5m0-5-5 5',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v6m0-10v.1',
  refresh:'M20 5v6h-6M4 19v-6h6M5 9a8 8 0 0 1 14-2l1 4M4 13l1 4a8 8 0 0 0 14-2',
  clapper:'M3 10h18v11H3ZM3 10 2 6l18-4 1 4zM6 5l3 3m3-4 3 3'
  };
  const icon=(key,cl='')=>'<svg class="ico '+cl+'" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>';
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
  const pad2=n=>String(n).padStart(2,'0');
  const button=(act,body,cls='',label='',more='')=>'<button type="button" class="'+cls+'" data-act="'+act+'" '+(label?'aria-label="'+esc(label)+'" title="'+esc(label)+'" ':'')+more+'>'+body+'</button>';
  const formats=[
    {id:'article',name:'Article',plan:'Blog article',task:'Outline the article',icon:'paper',edit:'Edit article',unit:'Article outline',detail:'Web article'},
    {id:'audio',name:'Audio',plan:'Voice-over',task:'Write the voice-over',icon:'wave',edit:'Edit narration',unit:'Narration script',detail:'Narration'},
    {id:'video',name:'Video',plan:'Short video',task:'Create a short video',icon:'video',edit:'Edit script',unit:'Video script',detail:'16∶9  /  6 sec'},
    {id:'thumb',name:'Thumbnail',plan:'Thumbnail',task:'Design a thumbnail',icon:'thumb',edit:'Edit headline',unit:'Thumbnail design',detail:'1280 × 720'},
    {id:'blog',name:'Blog image',plan:'Blog image',task:'Choose a blog image',icon:'photos',edit:'Edit image text',unit:'Blog image',detail:'1200 × 630'},
    {id:'pin',name:'Pinterest',plan:'Pinterest pin',task:'Lay out a Pinterest pin',icon:'portrait',edit:'Edit pin',unit:'Pinterest layout',detail:'1000 × 1500'}
  ];
  const kinds={pdf:['PDF','#c43f43','PDFs'],doc:['DOC','#2862a9','Docs'],slides:['PPT','#c57221','Slides'],
    sheet:['XLS','#207753','Sheets'],audio:['WAV','#704c91','Audio'],video:['VID','#316490','Video'],
    image:['IMG','#ca5360','Images'],archive:['ZIP','#827442','ZIPs'],file:['FILE','#456078','Other']};
  const miniDoc=([ext,color])=>'<span class="doc" style="--ink:'+color+'"><i></i><b>'+ext+'</b></span>';
  const titleBar=(glyph,label,end='')=>'<div class="panelTitle">'+icon(glyph)+'<h2>'+label+'</h2>'+end+'</div>';
  const action=(act,glyph,label)=>button(act,icon(glyph),'icoBtn',label);
  const selected=flag=>'aria-pressed="'+!!flag+'"';
  const shortDay=d=>d?new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}):'';
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  const normal=s=>s.normalize('NFKC').toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const nextAngle=term=>({question:'What questions come up around '+term+'?',note:'',assets:{}});
  const nextKeyword=term=>({term,ranks:[],angles:[nextAngle(term)]});
  const dates=k=>k.ranks.slice().sort((a,b)=>a.day.localeCompare(b.day));
  function measure(k) {
    const log=dates(k),position=log.at(-1)?.position,move=log.length<2?0:log.at(-2).position-position;
    return {log,rank:position?'#'+position:'—',delta:log.length<2?'':move>0?'↑ '+move:move<0?'↓ '+(-move):'–',
      color:move>0?'gain':move<0?'loss':''};
  }
  function trend(log) {
    if (!log.length) return '';
    const nums=log.map(r=>r.position),low=Math.min(...nums),high=Math.max(...nums);
    const times=log.map(r=>Date.parse(r.day)),span=times.at(-1)-times[0];
    const dots=nums.map((n,i)=>[span?4+292*(times[i]-times[0])/span:150,high===low?35:6+58*(n-low)/(high-low)]);
    return '<svg class="trend" viewBox="0 0 300 70" preserveAspectRatio="none" role="img" aria-label="Recorded positions. Higher is better.">'+
      '<path d="M0 10H300M0 35H300M0 60H300" fill="none" stroke="#79e3ce40" stroke-dasharray="4 6"/>'+
      '<polyline points="'+dots.join(' ')+'" stroke="#71eec5" fill="none" stroke-linejoin="round" stroke-width="2"/>'+
      dots.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="3" fill="#a6ffe3"><title>'+log[i].day+' · #'+nums[i]+'</title></circle>').join('')+'</svg>';
  }
  const photoClip='<svg class="clip" viewBox="0 0 29 89" fill="none" stroke-linecap="round"><path d="M4 38V15a10 10 0 1 1 20 0v58a8 8 0 1 1-16 0V26a5 5 0 1 1 10 0v42" stroke="#435565" stroke-width="4"/><path d="M4 38V15a10 10 0 1 1 20 0v58a8 8 0 1 1-16 0V26a5 5 0 1 1 10 0v42" stroke="#e5e5dc" stroke-width="2"/></svg>';
  const sleeve='<div class="pocket"><svg viewBox="0 0 580 232" preserveAspectRatio="none"><defs><linearGradient id="cpGlass" x1=".19" x2=".27" y1="0" y2="1"><stop stop-color="#9cdfe0" stop-opacity=".96"/><stop offset=".3" stop-color="#428d9d" stop-opacity=".95"/><stop offset=".74" stop-color="#125064" stop-opacity=".95"/><stop offset="1" stop-color="#0a3346" stop-opacity=".99"/></linearGradient><linearGradient id="cpSeam"><stop stop-color="#97e4ed"/><stop offset=".2" stop-color="#caffff"/><stop offset=".7" stop-color="#67b6c0"/><stop offset="1" stop-color="#acdff0"/></linearGradient></defs><path d="M0 0C92 0 87 90 259 95L556 104Q580 104 580 129V232H0Z" fill="url(#cpGlass)"/><path d="M0 1C92 1 87 90 259 95L556 104Q580 104 580 129" stroke="url(#cpSeam)" stroke-width="3" style="filter:drop-shadow(0 1px 4px #a6f4ff98)" fill="none"/></svg></div>';
  const sketch=button('format-video','<svg viewBox="0 0 147 96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m10 17 116-9 7 67-118 10-7-65 119-11" stroke-width="2.1"/><path d="m18 61 27-30 16 14 12-12 11 14m-66 20 38-5m56-5 13-1M21 71l28-3m46 0 19-2m-66 14 37 10-3-4m3 4-8 2M13 55l21-21m72-8a7 7 0 1 0-1.2.1" stroke-width="1.3"/><path d="M50 46c-5-29 37-34 40-5 4 30-39 32-40 5zm13-11 16 8-14 11z" stroke-width="2.4" fill="#fcf0d8"/></svg>','sketch','Open short video');

  let boardSerial=0;
  return function create({root,session,project,records,render,message,board,preferred,reload,isCurrent,changed}) {
    const {folder,files}=project;
    const boardKeys=new Map(), savedBoard=()=>project.savedBoardOnly===true&&project.board;
    const aborter=new AbortController(),signal=aborter.signal;
    const current=()=>!signal.aborted && isCurrent();
    let campaign=records?.find(c=>c.id===preferred?.id)||records?.[0];
    let active=!!campaign && preferred!==false;
    let termIndex=campaign?.data.keywords[preferred?.keyword]?preferred.keyword:0;
    let angleIndex=campaign?.data.keywords[termIndex].angles[preferred?.angle]?preferred.angle:0;
    let format=formats.find(f=>f.id===preferred?.format)?.id||'video';
    let surface,editor,busy=false,exporter,timer,clock=0,crop,wasBoard=false;
    const locked=()=>!!editor||busy||!!exporter;
    const focus=()=>formats.find(f=>f.id===format);
    const keyword=()=>campaign.data.keywords[termIndex];
    const angle=()=>keyword().angles[angleIndex];
    const market=()=>campaign.data.market||folder.title;
    const entry=(key=format)=>angle().assets[key]||{title:angle().question.slice(0,160),body:'',day:'',status:'planned',refs:[],style:0};
    const total=()=>formats.filter(f=>entry(f.id).status==='ready').length;
    const rows=()=>files?.snapshot?.rows||[];
    // Scope all private reads to the active campaign. Changing the selection never
    // refreshes the provider or interrupts a draft, audio or video playback.
    const researchUI=window.studioKeywordResearch;
    let report={},reportId,reportRequest,reportTimer,savedOnly=false;
    let voiceContext={};
    const videoCache=new Map();
    // A preview never enters another save. Only "Save plan" attaches it to this keyword.
    const drafts=new Map(),goalUI=window.studioRankPlan;
    const discoveryUI=window.studioDiscovery;
    let discovery=null;
    let goalOpen=false,stepIndex=0,chosen=Number.isInteger(preferred?.keyword),queued;
    const rankDraft=()=>drafts.get(keyword().term)||keyword().rankPlan;
    const onPlan=()=>active&&project.board&&goalOpen&&!!rankDraft();
    function clearGoals(){
      discovery=null;
      drafts.clear();goalOpen=chosen=false;queued=null;
      window.studioInquiry?.quiet();
    }
    function openGoal(query,spoken,existingOnly=false){
      const iq=editor?.inquiry;
      const previous=onPlan()?termIndex:null;
      let index=editor?.research?.index??(iq?iq.result.choice?.index:chosen?termIndex:null);
      if(!query&&((iq&&index==null)||(editor?.research&&editor.research.index==null)))return warn('Select a matching keyword first.');
      const fail=text=>{warn(text);if(spoken)window.studioInquiry.speak(text,warn);};
      if(!report.organic&&report.loading&&!existingOnly){
        queued={query,spoken,context:voiceContext,panel:editor,surface};
        return warn('Checking the saved rankings…');
      }
      const picked=goalUI.select(campaign.data,report,{query,index,stored:[...drafts.keys()]});
      if(picked.error)return fail(picked.error);
      index=picked.index;
      const k=campaign.data.keywords[index];
      let p=drafts.get(k.term)||k.rankPlan;
      if(!p){
        if(existingOnly)return fail('No top three plan for this keyword yet. Say “Build a top three plan”.');
        const result=goalUI.build(campaign.data,report,index,today(),iq?.view.rival);
        if(result.error)return fail(result.error);
        p=result.plan;
        drafts.set(k.term,p);
      }
      dismiss();
      if(index!==termIndex){termIndex=index;angleIndex=0;crop=undefined;}
      chosen=goalOpen=project.board=true;
      if(previous!==index)stepIndex=Math.max(0,p.steps.findIndex(s=>!s.done));
      render();
      const note=p===k.rankPlan?'Saved plan.':'Private draft. Say “Save plan” to keep it.';
      message(note);
      if(spoken)window.studioInquiry.speak(k.term+'. Starting at #'+p.position+'. Goal, top three. '+note+
        ' Step '+(stepIndex+1)+'. '+p.steps[stepIndex].title+'.',warn);
    }
    function goalAction(act,value,spoken){
      const p=rankDraft();
      window.studioInquiry.quiet();
      if(act==='exitRankPlan'){goalOpen=false;return render();}
      if(act==='rankEvidence')return investigate({focus:'proof'},spoken);
      if(act==='rankSave'){
        if(p===keyword().rankPlan)return message('This plan is already saved.');
        const data=structuredClone(campaign.data);
        data.keywords[termIndex].rankPlan=p;
        return save(data,()=>{
          drafts.delete(keyword().term);
          if(spoken)window.studioInquiry.speak('Top three plan saved for '+keyword().term+'.',warn);
        },null,true);
      }
      if(act==='rankStop')return window.studioInquiry?.quiet();
      if(act==='rankNext')value=(stepIndex+1)%p.steps.length;
      if(act==='rankPrev')value=(stepIndex+p.steps.length-1)%p.steps.length;
      if(value!=null&&!p.steps[value])return warn('Choose a step from 1 to 6.');
      const i=value??stepIndex,step=p.steps[i];
      function change(fields){
        const next=structuredClone(p);
        Object.assign(next.steps[i],fields);
        drafts.set(keyword().term,next);
      }
      if(act==='rankEdit'){
        open('rankEdit','Edit step '+(i+1),input('title','Step title',step.title,100)+area('note','Details',step.detail,1200,4)+
          '<label>Target date<input type="date" name="day" value="'+step.day+'" required></label>'+
          guide('Apply to the draft, then save the plan to keep your changes.'),v=>{
            if(!v.title.trim()||!v.note.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(v.day))return warn('Add a title, details and a target date.');
            change({title:v.title.trim(),detail:v.note.trim(),day:v.day});
            dismiss();stepIndex=i;render();
          },'Apply to draft');
        return;
      }
      if(act==='rankDone'||act==='rankComplete'||act==='rankReopen'){
        const done=act==='rankDone'?!step.done:act==='rankComplete';
        if(step.done!==done)change({done});
      }
      stepIndex=i;
      if(act!=='rankSpeak'||value!=null)render();
      const item=rankDraft().steps[i];
      if(spoken||act==='rankSpeak')window.studioInquiry.speak('Step '+(i+1)+'. '+item.title+'. '+
        (item.done?'Complete. ':'Due '+shortDay(item.day)+'. ')+item.detail,warn);
    }
    function discoveryState(spoken=false){
      const loading=!!(report.loading||files?.loading);
      const ideas=loading?[]:discoveryUI.collect(campaign.data,report,rows());
      const alert=report.marketMismatch?'This search report covers a different market. Only project files were checked.':
        report.error?'Jupiter could not refresh the search report. Showing available project evidence.':
        files?.failure?'Drive titles are unavailable.':files?.snapshot?.partial?'Only part of the Drive index was available.':'';
      const empty=alert||(!report.info&&!rows().length?'Connect project sources or review public pages for this market first.':
        'No additional phrases surfaced in the available project evidence. Review more pages or add relevant project files.');
      return {market:campaign.data.market,tracked:campaign.data.keywords.length,ideas,index:0,loading,spoken,empty,alert};
    }
    function openDiscovery(place,spoken){
      if(place&&!discoveryUI.sameMarket(place,campaign.data.market)){
        const reason=campaign.data.market?'This campaign covers '+campaign.data.market+'. Choose a campaign for that market first.':
          'Choose a campaign with a matching market first.';
        warn(reason);
        if(spoken)window.studioInquiry.speak(reason,warn);
        return;
      }
      dismiss();window.studioInquiry.quiet();
      voiceContext={};
      project.board=true;
      discovery=discoveryState(spoken);
      render();
      if(spoken&&!discovery.loading)window.studioInquiry.speak(discoveryUI.summary(discovery),warn);
    }
    // Project, campaign and report always come from this one authenticated
    // folder. A notebook without a campaign can still give a task briefing.
    function briefState(){
      return window.studioBriefing.build({
        project:folder.title,campaign:active?campaign:null,report,unavailable:!records,
        focus:discovery?.focus,hasCampaigns:!!records?.length,
        tasks:project.items.filter(item=>item.kind==='task'),
        movement:active?discoveryUI.movement(campaign.data,report,'all'):null
      });
    }
    function briefPanel(){
      return window.studioBriefing.view(briefState(),{esc,button,icon,titleBar});
    }
    function readBrief(){
      if(!discovery?.briefing||!discovery.spoken||active&&report.loading)return;
      discovery.spoken=false;
      if(current()&&window.workspacePage()==='cabinet'&&!document.hidden)
        window.studioInquiry.speak(briefState().spoken,warn);
    }
    function briefAction(act,spoken){
      window.studioInquiry.quiet();
      if(act==='briefStop'){if(discovery?.briefing)discovery.spoken=false;return;}
      if(act==='briefClose'||act==='cancel'){
        if(!active)return showNotebook();
        discovery=null;voiceContext={};render();return;
      }
      if(act==='briefRead'){
        if(discovery?.briefing){discovery.spoken=true;readBrief();}
        return;
      }
      const notebook=project.dayNotebook;
      project.dayNotebook=false;
      if(!active&&!notebook&&records?.length>1){
        campaigns();
        editor.briefing=true;
        const note='Choose a campaign for your briefing.';
        warn(note);
        if(spoken)window.studioInquiry.speak(note,warn);
        return;
      }
      dismiss();
      if(files?.visible)files.close();
      active=!!campaign&&!notebook;
      voiceContext={};
      project.board=true;
      discovery={briefing:true,spoken,focus:project.dayFocus};
      project.dayFocus=null;
      if(active&&(act==='briefRefresh'||report.error))loadReport();
      render();
      readBrief();
    }
    function movementAction(act,spoken){
      window.studioInquiry.quiet();
      if(act==='movementStop'){
        if(discovery?.movement)discovery.spoken=false;
        return;
      }
      if(act==='movementClose'||act==='cancel'){
        discovery=null;voiceContext={};render();return;
      }
      const filter=act==='movementRead'?discovery?.filter:act.slice('movement'.length).toLowerCase();
      if(!['all','up','down','next'].includes(filter))return;
      const requested=spoken||act==='movementRead';
      const opening=!discovery?.movement;
      if(opening){dismiss();voiceContext={};project.board=true;}
      discovery={movement:true,filter,spoken:requested&&!!report.loading};
      if(opening)render();
      else if(act!=='movementRead')drawMovement(false);
      if(requested&&!report.loading)
        window.studioInquiry.speak(discoveryUI.movement(campaign.data,report,filter).spoken,warn);
    }
    function movementPanel(){
      const state=discoveryUI.movement(campaign.data,report,discovery.filter);
      return discoveryUI.movementView(state,{esc,button,icon,titleBar});
    }
    function drawMovement(keepScroll){
      if(!surface?.isConnected||!discovery?.movement)return;
      const y=surface.querySelector('.kd-focus .kd-scroll')?.scrollTop||0;
      const focus=surface.contains(document.activeElement)?document.activeElement.dataset.act:'';
      surface.innerHTML=movementPanel();
      if(keepScroll)surface.querySelector('.kd-focus .kd-scroll').scrollTop=y;
      if(focus)surface.querySelector('[data-act="'+focus+'"]')?.focus({preventScroll:true});
      if(discovery.spoken&&!report.loading){
        discovery.spoken=false;
        window.studioInquiry.speak(discoveryUI.movement(campaign.data,report,discovery.filter).spoken,warn);
      }
    }
    // Keep opportunity numbers stable while a person is deciding. A new
    // question rebuilds the shortlist from the most recent complete evidence.
    function finishDiscovery(){
      if(!discovery?.loading||!current()||!active||report.loading||files?.loading)return;
      const {spoken}=discovery;
      discovery=discoveryState();
      render();
      if(spoken&&!editor)window.studioInquiry.speak(discoveryUI.summary(discovery),warn);
    }
    function discoveryAction(act,value,spoken){
      const state=discovery,n=state.ideas.length;
      window.studioInquiry.quiet();
      if(act==='discoveryStop'){state.spoken=false;return;}
      if(act==='discoveryClose'||act==='cancel'){
        discovery=null;voiceContext={};render();return;
      }
      if(!n){
        const text=discoveryUI.summary(state);
        if(spoken||act==='discoveryRead')window.studioInquiry.speak(text,warn);
        return message(text);
      }
      let i=state.index;
      if(value!=null)i=value-1;
      if(act==='discoveryNext')i=(i+1)%n;
      if(act==='discoveryPrevious')i=(i+n-1)%n;
      if(act==='discoveryRecommend')i=0;
      const item=state.ideas[i];
      if(!item)return warn('Choose an opportunity from 1 to '+n+'.');
      if(i!==state.index){
        state.index=i;
        const target=surface.contains(document.activeElement)?document.activeElement.dataset.act:null;
        const list=surface.querySelector('.kd-picks');
        const offset=list.scrollTop;
        surface.innerHTML=discoveryUI.view(state,{esc,button,icon,titleBar});
        const picks=surface.querySelector('.kd-picks'),pick=picks.querySelector('[aria-pressed=true]');
        picks.scrollTop=offset;
        const rect=pick.getBoundingClientRect(),box=picks.getBoundingClientRect();
        if(rect.top<box.top||rect.bottom>box.bottom)picks.scrollTop+=rect.top-box.top;
        if(target)surface.querySelector('[data-act="'+target+'"]')?.focus({preventScroll:true});
      }
      if(act==='discoveryTrack'){
        research(item.term,item);
        if(spoken)window.studioInquiry.speak('Review '+item.term+'. Say Save changes or Cancel.',warn);
        return;
      }
      if(act==='discoveryWhy')message(item.why);
      if(act==='discoveryRecommend')message('Start with “'+item.term+'”. '+item.why);
      if(spoken||act==='discoveryRead')window.studioInquiry.speak(discoveryUI.summary(state,act==='discoveryWhy'),warn);
    }
    function displayRank(k){
      const local=researchUI.present(report.organic,k);
      return local?{...local,source:report.organic.source==='serpclean'?'SerpClean':'SerpApi',
        day:report.organic.day}:measure(k);
    }
    // Only the mounted tracker, its saved evidence and plan metadata. Never
    // pass project records, draft content, review text, addresses or IDs.
    function boardDetails(){
      if(this!==surface||!current()||!active||!project.board||discovery||locked()||crop!=null)return null;
      if(drafts.has(keyword().term))return null;
      // This map belongs to one open project. Keep the local key across
      // confirmed saves and selections, never across projects or reloads.
      if(!folder.id||!campaign.id||!Number.isSafeInteger(campaign.revision)||campaign.revision<1||
        !records.includes(campaign)||records.filter(r=>r.id===campaign.id).length!==1)return null;
      if(!boardKeys.has(campaign.id))boardKeys.set(campaign.id,'campaign-'+(++boardSerial));
      const plan=onPlan()?keyword().rankPlan:null;
      const assets=angle().assets;
      const tasks=plan?plan.steps.map(s=>({task:s.title,day:s.day,status:s.done?'Done':'Open'})):formats.map(f=>{
        const item=assets[f.id];
        return item?{task:f.plan,day:item.day||'',status:item.status==='ready'?'Ready':item.status==='draft'?'Draft':'Planned'}:null;
      });
      const media=['article','audio','video'].map(id=>assets[id]?.status);
      let history=[],rivals=[];
      const ranks=campaign.data.keywords.map((k,i)=>{
        const {log,rank,source,day,depth,disputed}=displayRank(k);
        if(i===termIndex&&!disputed&&!report.marketMismatch){
          // displayRank already stops at a source change or missing position.
          if(log.length>1)history=log.slice(-12).map(({day,position})=>({day,position}));
          if(source&&report.reviews?.length){
            // Restrict the shared analysis to this term. Only reviewed names
            // matching a site actually ahead in this reading may leave here.
            const {leaders}=window.studioCampaignAnalysis.analyze({keywords:[k]},report,{index:0});
            rivals=leaders.filter(r=>r.label!==r.name).map(r=>({rank:r.places[0].rank,label:r.label}))
              .sort((a,b)=>a.rank-b.rank);
          }
        }
        return {term:k.term,selected:i===termIndex,rank,source,day:day||log.at(-1)?.day,depth,disputed};
      });
      const reading=ranks[termIndex];
      const stale=reading.day&&((reading.source&&report.organic.update?.due<=today())||
        Date.parse(today())-Date.parse(reading.day)>=7*86400000);
      const warning=report.marketMismatch?'Check the campaign market.':report.error?'Refresh unavailable.':
        report.loading?'Checking rankings.':stale?'Older readings. Verify before acting.':'';
      return {key:boardKeys.get(campaign.id),selection:termIndex+'-'+angleIndex,market:market(),parkedDrafts:drafts.size>0,
        rankPlan:!!plan,tasks,ranks,warning,mismatch:!!report.marketMismatch,
        history,rivals,media};
    }
    function rankBlock(){
      const {log,rank,delta,color,source,day,disputed,depth}=displayRank(keyword());
      const date=source?shortDay(day)+(disputed?' · Verify':' · Organic'):
        log.length?shortDay(log.at(-1).day)+' · Manual':report.loading?'Checking…':'Rank pending';
      return '<b>'+rank+'</b><em class="'+color+'">'+delta+'</em><small>'+esc(date)+'</small>'+
        (log.length>1?trend(log):source&&!log.length?'<small>Outside '+depth+'</small>':'');
    }
    function updateRanks(){
      if(discovery?.briefing){
        if(!surface?.isConnected)return;
        const focus=surface.contains(document.activeElement)?document.activeElement.dataset.act:'';
        surface.innerHTML=briefPanel();
        if(focus)surface.querySelector('[data-act="'+focus+'"]')?.focus({preventScroll:true});
        readBrief();
        return;
      }
      if(discovery?.movement)return drawMovement(true);
      const card=surface?.querySelector('.rankBlock'),tracking=surface?.querySelector('.module.tracking');
      if(card)card.innerHTML=rankBlock();
      if(tracking){
        const y=tracking.querySelector('.keys').scrollTop;
        const restore=tracking.contains(document.activeElement)?document.activeElement.dataset.act:'';
        tracking.innerHTML=tracker();
        tracking.querySelector('.keys').scrollTop=y;
        if(restore)tracking.querySelector('[data-act="'+restore+'"]')?.focus({preventScroll:true});
        changed();
      }
      if(editor?.type==='research'||editor?.type==='seo'||editor?.type==='inquiry')editor.draw();
    }
    const rankUpdates=()=>[report.organic?.update,report.opportunityReview?.update].filter(Boolean);
    function checkDue(){
      clearTimeout(reportTimer);
      reportTimer=null;
      if(!current()||!active||document.hidden||reportRequest||savedBoard())return;
      const updates=rankUpdates();
      if(report.error||updates.some(u=>u.state==='checking'||u.due<=today()))loadReport();
      else if(updates.length)reportTimer=setTimeout(checkDue,1800000);
    }
    document.addEventListener('visibilitychange',checkDue,{signal});
    async function loadReport(){
      if(!campaign||!active||!current())return;
      const id=campaign.id;
      if(reportRequest&&reportId===id)return;
      clearTimeout(reportTimer);
      reportRequest?.abort();
      if(reportId!==id)report={};
      reportId=id;
      savedOnly=!!(savedBoard()||discovery?.briefing||discovery?.movement&&savedOnly);
      const job=reportRequest=new AbortController();
      report={...report,loading:true,error:''};
      if(editor?.type==='research'||editor?.type==='seo'||editor?.type==='inquiry')editor.draw();
      try{
        const data=await session.request(savedOnly?'campaign-briefing':'campaign-baseline',{folderId:folder.id,id},{signal:job.signal});
        if(!current()||campaign?.id!==id||reportRequest!==job)return;
        report={baseline:data.baseline,info:data.info,organic:data.organic,marketMismatch:data.marketMismatch,
          reviews:data.reviews||[],relatedSearches:data.relatedSearches||[],opportunityReview:data.opportunityReview};
      }catch(error){
        if(!current()||campaign?.id!==id||reportRequest!==job)return;
        report={...report,loading:false,error:error.message||'Check the connection to Jupiter.'};
      }finally{
        if(reportRequest===job)reportRequest=null;
      }
      updateRanks();
      finishDiscovery();
      if(queued){
        const pending=queued;queued=null;
        if(active&&pending.context===voiceContext&&pending.panel===editor&&pending.surface===surface)
          openGoal(pending.query,pending.spoken);
      }
      const updates=rankUpdates();
      if(updates.length||report.error)reportTimer=setTimeout(checkDue,report.error?300000:
        updates.some(u=>u.state==='checking')?30000:1800000);
    }
    function fileSummary() {
      if(!files)return 'No Drive folder';
      if(files.failure)return 'Drive unavailable';
      if(project.deferFiles&&!files.snapshot&&!files.loading)return 'Browse Drive';
      if(!files.snapshot)return 'Checking Drive…';
      return rows().length+(files.snapshot.partial?'+':'')+(rows().length===1?' file':' files');
    }
    // Derive suggestions from file titles only. Never infer that content is approved.
    function matchingRows(word=keyword()) {
      const words=text=>new Set(normal(text).split(' ').filter(Boolean));
      const query=words(word.term),place=words(campaign.data.market);
      // A state abbreviation can be omitted from a title, but the city still matters.
      const optional=w=>place.has(w)&&/^[a-z]{2}$/.test(w);
      return rows().filter(row=>{
        const title=words(row.title);
        return query.size>0 && [...query].some(w=>!optional(w)) &&
          [...query].every(w=>optional(w)||title.has(w)) && [...title].every(w=>optional(w)||query.has(w));
      });
    }
    function groups(list=rows()) {
      const counts={};
      for(const row of list)counts[row.kind]=(counts[row.kind]||0)+1;
      return Object.keys(kinds).filter(k=>counts[k]).slice(0,3).map(key=>({key,doc:kinds[key],n:counts[key]}));
    }
    function slip() {
      return '<strong>Project files</strong><span class="fan">'+groups().reverse().map(d=>miniDoc(d.doc)).join('')+
        '</span><small>'+esc(fileSummary())+' '+icon('out')+'</small>';
    }
    const seoButton=()=>button('showSeoBaseline',icon('graph')+'SEO','cp-seo-button','Show SEO baseline','data-cp="showSeoBaseline"');
    function folderView() {
      const count=total();
      return '<section class="cb-left" aria-label="Campaign pocket">'+
        button('format-blog','<span></span><em>'+esc(market())+'</em>'+photoClip,'photo','Open blog image')+
        button('showSources',slip(),'slip','Browse project files')+
        button('explode','<span class="strip"><span class="eyebrow">'+icon('target')+'Campaign tracker</span>'+
          '<span class="pledge"><i></i>'+(count===6?'Ready':'In progress')+'</span></span><strong>'+esc(campaign.title)+'</strong>'+
          '<span class="searchterm">'+esc(keyword().term)+'</span><span class="rankBlock">'+rankBlock()+'</span>','trackerCard','Explode campaign tracker')+
        sleeve+'<div class="pocketLinks">'+button('researchKeywords',icon('search')+'Research')+button('explode',icon('clapper')+'Create')+
        button('showPlan',icon('calendar')+'Plan')+seoButton()+'</div></section>'+
        '<section class="cb-right" aria-label="Campaign plan"><div class="cp-pad"><div class="padTop"><span class="mono">'+esc(folder.title)+'</span>'+
        button('showPlan',icon('edit')+' Edit plan')+'</div><div class="padHead"><h2>Campaign plan</h2><small>'+count+' / 6 ready</small></div>'+
        '<div class="promptLabel"><span class="mark">Story angle</span>'+button('showAngles',icon('right'),'','Change story angle')+'</div>'+
        button('showAngles',esc(angle().question),'question','Explore this angle')+'<div class="tasks">'+formats.map(f=>{
          const done=entry(f.id).status==='ready';
          return button('format-'+f.id,'<i class="paperCheck">'+(done?icon('tick'):'')+'</i><span>'+f.task+'</span>',
            'task '+(done?'done':'')+(format===f.id?' now':''),f.task,selected(format===f.id));
        }).join('')+'</div>'+button('openNote','<span class="tape"></span><b>'+esc(angle().note||'Jot down a note…')+'</b>'+icon('edit'),
          'note','Edit campaign note')+sketch+'</div></section>';
    }

    function tracker() {
      const {log,rank,delta,color,source,day,depth,disputed}=displayRank(keyword());
      const terms=campaign.data.keywords, first=log[0], last=log.at(-1);
      const caption=source?source+' · '+shortDay(day)+(disputed?' · Verify':''):null;
      const compare=source?button('researchKeywords',icon('search')+esc(disputed?'Sources differ · Inspect':rank==='—'?
        'Outside first '+depth+' · Research':researchUI.summary(report.organic)),'cp-explore','Research keywords'):'';
      return titleBar('graph','Keyword tracker',action('discoverKeywords','light','Discover missing keywords')+
        action('investigate','target','Investigate this campaign')+action('researchKeywords','search','Research and track keywords'))+
        '<div class="trackSub">'+icon('location')+'<b>'+esc(market())+'</b><span>'+terms.length+' tracked</span>'+
        action('movementAll','graph','Show keyword movement')+seoButton()+'</div>'+
        '<div class="rankScore"><strong>'+rank+'</strong><span class="'+color+'">'+delta+'</span>'+
        (source?'<small>'+esc(caption)+'</small>':'')+
        button('recordRank',icon('edit')+(source?'Manual':' Record rank'),'link cp-rank','Record a manual search position')+'</div>'+
        (source&&log.length<2?compare:last?'<div class="chart">'+trend(log)+'</div><div class="axis"><span>'+shortDay(first.day)+'</span><span>'+
          (source?'Organic':'Manual')+'</span><span>'+(log.length>1?shortDay(last.day):'')+'</span></div>':'<div class="cp-no-rank">No recorded position yet</div>')+
        '<div class="keys">'+terms.map((k,i)=>{
          const m=displayRank(k);
          return button('selectKeyword-'+i,'<i></i><span>'+esc(k.term)+'</span><b>'+m.rank+'</b><em class="'+m.color+'">'+(m.disputed?'!':m.delta)+'</em>',
            'key '+(i===termIndex?'sel':''),'Keyword '+(i+1)+' · '+k.term+(m.source?' · Organic':' · Manual'),selected(i===termIndex));
        }).join('')+'</div>';
    }
    function researchView() {
      return '<div class="rail west"><section class="module tracking">'+tracker()+'</section><section class="module research">'+
        titleBar('light','Research angles',action('addAngle','plus','Add an angle'))+
        '<div class="angles">'+keyword().angles.map((a,i)=>button('selectAngle-'+i,'<span>'+pad2(i+1)+'</span><strong>'+esc(a.question)+'</strong>'+
          icon('right'),'angle '+(angleIndex===i?'sel':''),a.question,selected(angleIndex===i))).join('')+'</div>'+
        button('openNote',icon('edit')+(angle().note?'View note':'Add note'),'link cp-annotation')+'</section></div>';
    }
    function sourceView() {
      const matches=matchingRows(),groupsNow=groups(matches.length?matches:rows()),n=entry().refs.length;
      const label=matches.length?matches.length+' title matches':fileSummary();
      return titleBar('folder','Source files',button('showSources',esc(label)+' '+icon('out'),'link','Browse all project sources'))+
        '<div class="docset">'+(groupsNow.length?groupsNow.map(g=>button('group-'+g.key,miniDoc(g.doc)+'<span>'+g.doc[2]+
          ' <b>'+g.n+'</b></span>','docBox','Browse project '+g.doc[2])).join(''):button('showSources',icon('folder')+' Browse sources','docBox'))+'</div>'+
        button('showSources',icon('folder')+(n?n+' linked to '+focus().name.toLowerCase():'Project folder')+
          (matches.length?' · '+fileSummary():'')+icon('right'),'projectRef');
    }
    function goalPanels(){
      const p=rankDraft(),items=p.steps,item=items[stepIndex],done=items.filter(s=>s.done).length;
      const saved=p===keyword().rankPlan;
      const controls=button('rankPrev',icon('back'),'icoBtn','Previous step')+
        button('rankNext',icon('right'),'icoBtn','Next step');
      const center='<section class="module studio rp-focus" aria-label="Top 3 plan">'+
        titleBar('target','Top 3 plan','<span class="studioStat '+(saved?'gain':'')+'">'+(saved?'Saved':'Private draft')+'</span>'+
          action('exitRankPlan','clapper','Return to Content studio'))+
        '<div class="rp-scroll" tabindex="0"><div class="rp-target"><div><strong>'+esc(keyword().term)+'</strong><small>'+
        esc(window.studioCampaignAnalysis.source(p.source)+' · '+p.observed+' · Desktop')+'</small></div>'+
        '<b aria-label="Baseline number '+p.position+', goal top three">#'+p.position+icon('arrow')+'<em>Top 3</em></b></div>'+
        '<article aria-live="polite"><div class="rp-meta"><span>Step '+pad2(stepIndex+1)+' / 06</span><time datetime="'+item.day+'">'+
        esc(shortDay(item.day))+'</time>'+controls+'</div><h3>'+esc(item.title)+'</h3><p>'+esc(item.detail)+'</p></article>'+
        button('rankEvidence',icon('search')+'<span><b>How we measured this</b><small>Google organic · Ads and Maps excluded · Volume unknown</small></span>'+icon('right'),
          'rp-proof','Show ranking evidence')+'</div>'+
        '<div class="studioTools">'+button('rankDone',icon('check')+(item.done?'Reopen':'Complete'),'btn',item.done?'Reopen step':'Complete step',selected(item.done))+
        action('rankEdit','edit','Edit step')+
        (saved?button('exitRankPlan','Content studio'+icon('arrow'),'btn hot'):
          button('rankSave',icon('save')+'Save plan','btn hot'))+'</div></section>';
      const side='<div class="rail east rp-side"><section class="module plan">'+
        titleBar('calendar','Campaign plan',action('exitRankPlan','list','Show content plan'))+
        '<div class="week"><strong>'+done+' <span>of 6 done</span></strong><span>Top 3 · '+(saved?'Saved':'Draft')+'</span></div>'+
        '<div class="progress6" aria-hidden="true">'+items.map((s,i)=>'<i class="'+(s.done?'solid':i===stepIndex?'next':'')+'"></i>').join('')+
        '</div><div class="deliverables">'+items.map((s,i)=>button('rankStep-'+i,
          '<span class="rp-num">'+(s.done?icon('tick'):pad2(i+1))+'</span><strong>'+esc(s.title)+'</strong><span class="dow">'+esc(shortDay(s.day))+'</span>',
          'deliver '+(i===stepIndex?'sel':'')+(s.done?' rp-complete':''),'Step '+(i+1)+' · '+s.title+(s.done?' · Done':''),selected(i===stepIndex))).join('')+
        '</div></section><section class="module files">'+sourceView()+'</section></div>';
      return center+side;
    }
    function planView() {
      const count=total(),due=formats.map(f=>entry(f.id).day).filter(Boolean).sort();
      return '<div class="rail east"><section class="module plan">'+
        titleBar('calendar','Campaign plan',action('buildRankPlan','target',rankDraft()?'Open top 3 plan':'Build top 3 plan')+action('showPlan','edit','Edit the content plan'))+
        '<div class="week"><strong>'+count+' <span>of 6 ready</span></strong><span>'+(due.length?
          shortDay(due[0])+(due[0]===due.at(-1)?'':' – '+shortDay(due.at(-1))):'Unscheduled')+'</span></div>'+
        '<div class="progress6" aria-hidden="true">'+formats.map((_,i)=>'<i class="'+(i<count?'solid':i===count?'next':'')+'"></i>').join('')+
        '</div><div class="deliverables">'+formats.map(f=>{
          const v=entry(f.id),ready=v.status==='ready';
          return button('format-'+f.id,'<span class="dow">'+(shortDay(v.day)||'—')+'</span>'+icon(f.icon)+'<strong>'+f.plan+'</strong><span class="status '+
            (ready?'ready':format===f.id?'working':'')+'">'+(ready?icon('tick')+'Ready':v.status==='draft'?'Draft':'Planned')+'</span>',
            'deliver '+(f.id===format?'sel':''),'Open '+f.plan,selected(f.id===format));
        }).join('')+'</div></section><section class="module files">'+sourceView()+'</section></div>';
    }
    function cover(cls) {
      const v=entry(),t=v.title||angle().question;
      return '<div class="cover '+cls+(t.length>44?' long':'')+'" data-pos="'+(crop??v.style)+'"><div class="still"></div>'+
        '<div class="coverCopy"><div class="byline"><b></b>'+esc(folder.title)+'</div><strong>'+esc(t)+'</strong><span>'+esc(market())+'</span></div></div>';
    }
    function mediaView() {
      const v=entry(),f=focus();
      if(format==='article')return '<div class="paperPreview"><div class="mast still"><div class="byline"><b></b>'+esc(folder.title)+'</div></div>'+
        '<div class="copy"><strong>'+esc(v.title)+'</strong><p>'+esc(v.body||'Open the editor to start writing.')+'</p></div></div>';
      if(format==='audio')return '<div class="record"><div class="recordTitle"><div class="still"></div><span><small class="eyebrow">Voice-over</small>'+
        '<strong>'+esc(v.title)+'</strong></span></div><div class="scriptText">'+esc(v.body||'Write your narration here, then choose a voice in Audio Studio.')+'</div></div>'+
        '<div class="imgTools"><strong>'+v.body.trim().split(/\s+/).filter(Boolean).length+' words</strong>'+
        button('openAudioStudio',icon('wave')+'Open in Audio Studio','link')+'</div>';
      if(format==='video')return '<div class="cp-movie artFrame">'+cover('widescreen')+'</div><div class="transport">'+
        button('playPreview',icon('play'),'play','Play silent title card')+
        '<div class="timecode"><span class="current">00:00</span> <b>/</b> 00:06</div><span class="descriptor">'+icon('soundoff')+
        ' Silent title card</span>'+action('changeCrop','photos','Change crop')+'</div>'+
        '<div class="timeline" style="--at:0%"><div class="cuts"><span class="still"></span><span class="still"></span>'+
        '<span class="still"></span></div><div class="headmark"></div><input type="range" aria-label="Preview time in seconds" min="0" max="6" step="0.05" value="0"></div>';
      return '<div class="canvas '+f.id+'">'+cover('graphic')+'</div><div class="imgTools"><strong>'+f.unit+'</strong><span>'+f.detail+'</span>'+
        button('changeCrop',icon('photos')+'Change crop','link')+'</div>';
    }
    function studioView() {
      const f=focus(),v=entry(),ready=v.status==='ready';
      const ext=format==='video'?'WebM':['article','audio'].includes(format)?'text':'PNG';
      const saved=angle().assets[format] && crop==null;
      return '<section class="module studio">'+titleBar('clapper','Content studio',
        '<span class="studioTopic" title="'+esc(keyword().term)+'">'+esc(keyword().term)+'</span>'+
        '<span class="studioStat '+(ready?'gain':'')+'">'+(crop!=null?'Unsaved crop':ready?'Ready for review':v.status==='draft'?'Draft':'Planned')+'</span>')+
        '<div class="formatTray" aria-label="Formats">'+formats.map(g=>button('format-'+g.id,icon(g.icon)+'<span>'+g.name+'</span>',
          'format '+(g===f?'sel':''),'Open '+g.name,selected(g===f))).join('')+'</div>'+
        '<div class="work" data-format="'+format+'">'+mediaView()+'</div><div class="studioTools">'+
        button('editScript',icon('edit')+f.edit,'btn')+action('download','download','Download '+ext)+'<div class="hr"></div>'+
        (saved?button(ready?'showPlan':'markReady',ready?'View plan':'Review draft','btn hot'):
          button('saveDraft','Save draft'+icon('arrow'),'btn hot'))+'</div></section>';
    }

    function timeAt(value) {
      const track=surface?.querySelector('.timeline');
      if(!track)return;
      clock=Math.min(6,Math.max(0,value));
      track.style.setProperty('--at',(clock/6*100)+'%');
      track.querySelector('input').value=clock;
      surface.querySelector('.current').textContent='00:'+pad2(Math.floor(clock));
      surface.querySelector('.coverCopy').style.opacity=String(Math.min(1,clock/1.4));
    }
    function pause() {
      cancelAnimationFrame(timer);
      timer=0;
      const control=surface?.querySelector('.play');
      if(control){
        control.dataset.act='playPreview';
        control.setAttribute('aria-label','Play silent title card');
        control.innerHTML=icon('play');
      }
    }
    function play() {
      if(format!=='video')return message('Select the short video first.');
      if(!project.board)board(true);
      if(timer)return;
      const control=surface.querySelector('.play');
      control.dataset.act='pausePreview';
      control.setAttribute('aria-label','Pause silent title card');
      control.innerHTML=icon('pause');
      const start=performance.now()-(clock===6?0:clock*1000);
      function tick(now){
        timeAt((now-start)/1000);
        if(clock>=6||!current())return pause();
        timer=requestAnimationFrame(tick);
      }
      timer=requestAnimationFrame(tick);
    }
    // Read Drive titles separately from rank lookups, only during active research.
    const titleLifetime=30*60*1000;
    let driveDue=Date.now()+titleLifetime,driveTimer;
    function checkTitles(){
      clearTimeout(driveTimer);
      const panel=editor;
      if(!files||!current()||!active||document.hidden||!['research','keywords','inquiry'].includes(panel?.type))return;
      const reading=()=>current()&&editor===panel&&!document.hidden&&!files.visible&&!busy&&
        (panel.type!=='keywords'||(!field('keyword').value&&!panel.el.querySelector('.option:focus')));
      const remaining=driveDue-Date.now();
      if(remaining<=0&&!files.loading&&reading()){
        driveDue=Date.now()+titleLifetime;
        files.load({stillReading:reading});
      }
      driveTimer=setTimeout(checkTitles,Math.max(60000,driveDue-Date.now()));
    }
    document.addEventListener('visibilitychange',checkTitles,{signal});
    function filesChanged() {
      driveDue=Date.now()+titleLifetime;
      if(!active||!surface?.isConnected||!current())return;
      if(discovery)return finishDiscovery();
      const slipNode=surface.querySelector('.slip'),fileNode=surface.querySelector('.files');
      if(slipNode)slipNode.innerHTML=slip();
      if(fileNode)fileNode.innerHTML=sourceView();
      if(editor?.type==='sources')drawSources();
      if(editor?.type==='keywords')suggest();
      if(editor?.type==='research')editor.research.updateFiles();
      if(editor?.type==='inquiry')editor.draw();
    }
    function mount(content) {
      if(active&&(reportId!==campaign.id||savedOnly&&!savedBoard()&&!discovery?.briefing&&!discovery?.movement)){
        if(reportRequest){reportRequest.abort();reportRequest=null;}
        report={};
        if(files)loadReport();
      }else if(active&&!reportTimer&&rankUpdates().length)checkDue();
      pause();
      clock=0;
      surface=document.createElement('div');
      surface.className='cb-spread cp-surface '+(project.board?'cp-board':'cb-book');
      if(project.board)Object.defineProperty(surface,'campaignDetails',{get:boardDetails});
      if(!project.board&&discovery){discovery=null;voiceContext={};window.studioInquiry.quiet();}
      surface.innerHTML=discovery?.briefing?briefPanel():discovery?.movement?movementPanel():discovery?discoveryUI.view(discovery,{esc,button,icon,titleBar}):
        project.board?researchView()+(onPlan()?goalPanels():studioView()+planView()):folderView();
      content.replaceChildren(surface);
      surface.addEventListener('click',click);
      surface.querySelector('.timeline input')?.addEventListener('input',e=>{pause();timeAt(Number(e.target.value));});
      for(const el of surface.querySelectorAll('.keys .sel,.angles .sel,.rp-side .deliver.sel')) {
        const list=el.parentElement;
        const y=el.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if(y+el.offsetHeight>list.clientHeight)list.scrollTop+=y;
      }
      if(project.board&&!wasBoard&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
        for(const [i,panel] of [...surface.querySelectorAll('.module')].entries()){
          const x=i<2?'55%':i>2?'-55%':'0%';
          panel.animate([{opacity:0,transform:'translate('+x+',15%) scale(.78)'},{opacity:1,transform:'none'}],
            {duration:430,delay:Math.abs(i-2)*40,fill:'backwards',easing:'cubic-bezier(.2,.8,.25,1)'});
        }
      }
      wasBoard=project.board;
    }
    function click(event){
      const seo=event.target.closest('button[data-cp]');
      if(seo&&editor?.type==='seo'){
        const action=seo.dataset.cp;
        return action==='seoSelect'?run('selectKeyword',Number(seo.dataset.index)):run(action);
      }
      const act=event.target.closest('button[data-act]')?.dataset.act;
      if(!act)return;
      const [name,n]=act.split('-');
      run(name,n!=null&&/^\d+$/.test(n)?Number(n):n);
    }

    const input=(key,name,value,max,required=true)=>'<label>'+name+'<input autocomplete="off" name="'+key+'" maxlength="'+max+'" value="'+esc(value)+'"'+(required?' required':'')+'></label>';
    const area=(key,name,value,max,lines)=>'<label>'+name+'<textarea name="'+key+'" rows="'+lines+'" maxlength="'+max+'">'+esc(value)+'</textarea></label>';
    const dayField=(value,required=false)=>'<label>'+(required?'Observation date':'Target date · optional')+
      '<input name="day" type="date" value="'+esc(value)+'"'+(required?' required max="'+today()+'"':'')+'></label>';
    const guide=text=>'<p class="guide">'+esc(text)+'</p>';
    const option=(act,name,detail='',chosen=false)=>button(act,'<span>'+esc(name)+(detail?'<small>'+esc(detail)+'</small>':'')+'</span>'+
      icon(chosen?'tick':'right'),'option'+(chosen?' chosen':''));
    const field=name=>editor?.el.querySelector('[name="'+name+'"]');
    function warn(text){
      if(!editor)return message(text);
      const status=editor.el.querySelector('.cp-warning');
      status.textContent=text;
      if(text)status.scrollIntoView({block:'nearest'});
    }
    function dismiss(){
      if(!editor)return;
      voiceContext={};
      clearTimeout(driveTimer);
      editor.request?.abort();
      editor.inquiry?.dispose();
      editor.el.close();
      editor.el.remove();
      editor.inert.forEach(n=>n.inert=false);
      editor.restore?.focus({preventScroll:true});
      editor=null;
      if(current()&&project.board)changed();
    }
    function open(type,title,html,submit,saveLabel='Save changes') {
      pause();
      dismiss();
      voiceContext={};
      const el=document.createElement('dialog'),restore=document.activeElement;
      el.className='cp-dialog';
      el.setAttribute('aria-label',title);
      el.innerHTML='<div class="dialogHead"><div><p>'+esc(active?campaign.title:folder.title)+'</p><h2>'+esc(title)+'</h2></div>'+
        action('cancel','close','Close without saving')+'</div><form autocomplete="off">'+html+
        '<div class="cp-warning" role="alert"></div>'+(submit?'<div class="dialogActions">'+button('cancel','Cancel','btn')+
        '<button type="submit" class="btn hot">'+esc(saveLabel)+'</button></div>':'')+'</form>';
      const inert=[...root.querySelectorAll('.cb-content,.cb-bar,.cb-mini-cabinet')].filter(n=>!n.inert);
      inert.forEach(n=>n.inert=true);
      editor={el,type,restore,inert,submit};
      el.addEventListener('click',click);
      el.querySelector('form').addEventListener('submit',event=>{
        event.preventDefault();
        if(!busy&&submit)submit(Object.fromEntries(new FormData(event.currentTarget)));
      });
      root.append(el);
      // Nonmodal so the primary Ava microphone and the text control remain usable.
      el.show();
      el.querySelector('input,textarea,.option')?.focus({preventScroll:true});
      el.scrollTop=0;
    }
    function study(restore){
      open('research','Keyword research','<div class="kr-body"></div>');
      const panel=editor;
      panel.el.classList.add('cp-research');
      panel.research=researchUI.mount({el:panel.el,keywords:campaign.data.keywords,initial:termIndex,
        read:()=>report,esc,button,icon,normal,matches:matchingRows,files,restore,warn});
      panel.draw=()=>panel.research.draw();
      field('findTerm').focus({preventScroll:true});
      checkTitles();
      if(reportId!==campaign.id||report.error)loadReport();
    }
    // The project owns the private evidence and the save boundary. An inquiry can
    // move between views freely but cannot save an angle or reading on its own.
    function requestVideos(panel,ids){
      if(!current()||panel!==editor)throw Error();
      panel.request?.abort();
      const request=panel.request=new AbortController();
      return session.request('campaign-videos',{folderId:folder.id,id:campaign.id,revision:campaign.revision,ids,...(panel.type==='measurement'?{preview:true}:{})},{signal:request.signal});
    }
    function investigate(value,spoken=false,restore){
      const prior=editor?.research?.where();
      const index=prior?editor.research.index:termIndex;
      const query=value||{focus:'overview',topic:''};
      const initial={topic:query.topic||'',index:query.topic||(query.focus==='performance'&&!prior)?null:index,
        focus:query.focus||'overview',channel:query.channel||'',rival:''};
      if(!restore&&prior&&index===null&&!query.topic)return warn('Select a keyword to investigate.');
      open('inquiry','Campaign analysis','<div class="iq-body"></div>');
      const panel=editor;
      panel.origin=restore?.parent||prior;
      panel.el.classList.add('cp-inquiry');
      panel.el.querySelector('.dialogHead p').textContent=folder.title+'  /  '+campaign.title;
      panel.el.querySelector('.dialogHead button').setAttribute('aria-label','Close investigation');
      panel.inquiry=window.studioInquiry.mount({el:panel.el,read:()=>report,data:campaign.data,initial,restore,esc,button,icon,
        today,warn,matches:matchingRows,request:ids=>requestVideos(panel,ids),cache:videoCache});
      panel.draw=()=>panel.inquiry.draw();
      if(!spoken)panel.inquiry.draw(true);
      checkTitles();
      if(files&&(reportId!==campaign.id||report.error))loadReport();
      if(spoken)panel.inquiry.act('investigate',query,true);
    }
    function restorePanel(state){
      if(state?.inquiry)investigate(undefined,false,state);
      else if(state)study(state);
    }
    function inquiryAction(act,value,spoken){
      const iq=editor.inquiry;
      if(iq.act(act,value,spoken))return;
      if(act==='iqRefresh')return loadReport();
      if(act==='iqBack')return leaveEditor();
      if(!['iqDetails','iqAdd','iqEdit','iqWork','iqAngle','iqFiles','iqNote'].includes(act))return hint();
      const state={...iq.where(),inquiry:true,parent:editor.origin};
      const {choice,evidence,items}=iq.result;
      if(!choice)return warn('Choose a tracked keyword first.');
      const index=act==='iqWork'&&Number.isInteger(value)?value:choice.index;
      if(!iq.result.group.some(r=>r.index===index))return warn('Choose a keyword number in this topic.');
      if(act==='iqAdd'||act==='iqEdit'){
        const item=act==='iqEdit'?items[value]:null;
        if(act==='iqEdit'&&(!item||iq.view.focus!=='performance'))return warn('Choose a visible link in Performance.');
        const term=item?campaign.data.keywords.findIndex(k=>k.term===item.term):index;
        const live=item&&iq.videoPoint(item);
        const channel=iq.view.channel;
        state.view={...state.view,focus:'performance',rival:''};
        measurement(term,item,live,channel);
        editor.origin=state;
        return;
      }
      if(act==='iqAngle'&&campaign.data.keywords[index].angles.length>=12)return warn('This keyword already has 12 angles.');
      dismiss();
      if(act==='iqDetails'){
        study({view:{index,filter:'all',query:'',domain:'',offset:0},trail:[]});
        editor.origin=state;
        return;
      }
      chosen=true;goalOpen=false;
      if(termIndex!==index){termIndex=index;angleIndex=0;crop=undefined;}
      if(act==='iqWork')project.board=true;
      render();
      if(act==='iqWork')return;
      if(act==='iqFiles')sources();
      else if(act==='iqNote')editNote();
      else {
        const idea=evidence?.next||'What should we test for “'+keyword().term+'”?';
        addAngle(idea.slice(0,200));
        if(evidence)field('note').value=(evidence.difference+'\n'+evidence.ownUrl+'\n'+evidence.otherUrl+'\nReviewed '+evidence.day).slice(0,500);
      }
      if(editor)editor.origin=state;
    }
    function measurement(index,item,live,channel){
      const html=window.studioInquiry.measurement({data:campaign.data,index,item,live,channel,esc,button,today});
      open('measurement','Record performance',html,values=>{
        if(editor.looking)return warn('Wait for the YouTube check to finish.');
        const term=campaign.data.keywords[Number(field('keyword').value)-1]?.term;
        const input={term,channel:field('channel').value,title:values.title.trim(),url:values.url.trim(),
          day:values.day,views:values.views,clicks:values.clicks,responses:values.responses};
        if(item&&(term!==item.term||input.channel!==item.channel||input.url!==item.url))return warn('Reopen the saved link and try again.');
        if(values.day>today())return warn('Choose today or an earlier date.');
        if(item?.points.some(p=>p.day===values.day))return warn('This date already has a reading. Choose another date.');
        const linkOnly=!item&&['youtube','video'].includes(input.channel)&&window.studioMetrics.videoId(input.url)&&
          ![input.views,input.clicks,input.responses].some(v=>v.trim());
        let tracking;
        try{tracking=window.studioMetrics.record(campaign.data,input,!!linkOnly);}
        catch{return warn('Check the public HTTPS link and date. Remove tracking parameters. Enter a title and a count, or link a public YouTube video without counts.');}
        editor.origin.view.channel=input.channel;
        if(editor.origin.view.index!=null||term!==campaign.data.keywords[index]?.term)
          editor.origin.view.index=campaign.data.keywords.findIndex(k=>k.term===term);
        if(editor.origin.view.topic&&term!==campaign.data.keywords[index]?.term)editor.origin.view.topic='';
        modify(data=>{data.tracking=tracking;});
      },item?'Save reading':'Save link');
      const panel=editor;
      panel.el.classList.add('cp-measurement');
      panel.revision=0;
      panel.el.querySelector('form').addEventListener('input',e=>{
        panel.revision++;
        if(['url','channel'].includes(e.target.name))panel.el.querySelector('.iq-origin').textContent='';
      });
      panel.lookup=async()=>{
        const id=window.studioMetrics.videoId(field('url').value.trim());
        if(panel.looking)return;
        if(!id||!['video','youtube'].includes(field('channel').value))return warn('Choose YouTube or Video and enter a public watch, Shorts or youtu.be link without tracking parameters.');
        // Live public counts are view-only. The campaign holds owner-entered figures.
        const revision=panel.revision,day=today();
        panel.looking=true;warn('Checking this public video…');
        try{
          const {videos}=await requestVideos(panel,[id]);
          if(panel!==editor||!current())return;
          if(revision!==panel.revision||day!==today())return warn('The reading changed. Check again.');
          const video=videos.find(v=>v.id===id);
          if(!video||video.views==null&&video.responses==null)return warn('No public video statistics returned for this link.');
          videoCache.set(id,{day,video});
          panel.el.querySelector('.iq-origin').textContent=window.studioInquiry.videoText(video);
          warn('');
        }catch{if(panel===editor)warn('Check Jupiter and YouTube access in Workspace, then try again.');}
        finally{panel.looking=false;}
      };
    }
    function leaveEditor(){
      const restore=editor?.origin;
      dismiss();
      restorePanel(restore);
    }
    function workFromResearch(act){
      const trail=editor.research.where();
      const index=editor.research.index;
      if(index===null)return warn('Select a matching keyword first.');
      if(act==='researchAngle'&&campaign.data.keywords[index].angles.length>=12)return warn('This keyword has reached 12 angles.');
      dismiss();
      chosen=true;goalOpen=false;
      if(index!==termIndex){termIndex=index;angleIndex=0;crop=undefined;}
      if(act==='workKeyword')project.board=true;
      render();
      if(act==='workKeyword')return;
      if(act==='researchNote')editNote();
      else if(act==='researchAngle')addAngle();
      else if(act==='researchFiles')sources();
      else if(act==='showSeoBaseline')showBaseline();
      if(editor)editor.origin=trail;
    }
    function showBaseline(){
      open('seo','SEO baseline','<div class="cp-seo-body"></div>');
      const panel=editor,record=campaign;
      panel.el.classList.add('cp-seo');
      const body=panel.el.querySelector('.cp-seo-body');
      let filter='all';
      panel.draw=(next=filter)=>{
        if(!current()||panel!==editor||campaign!==record)return;
        filter=next;
        const focused=panel.el.contains(document.activeElement)?document.activeElement.dataset.cp:null;
        const local=report.organic?button('researchKeywords',icon('search')+'<span>Google organic · '+
          esc(researchUI.summary(report.organic))+'</span>'+icon('right'),'kr-open','Open keyword research'):'';
        body.innerHTML=local+window.studioSeoView({...report,keywords:record.data.keywords,selected:termIndex,filter});
        if(['seoAll','seoMissing','seoReported','seoReview'].includes(focused)){
          body.querySelector('[data-cp="'+focused+'"]')?.focus({preventScroll:true});
        }
      };
      panel.draw();
      panel.el.querySelector('button[data-act="cancel"]')?.focus({preventScroll:true});
      if(reportId!==campaign.id)loadReport();
    }
    async function save(data,after,created,inlinePlan=false) {
      if(busy||!current()||(!editor&&!inlinePlan))return;
      const rec=created||campaign;
      if(new TextEncoder().encode(JSON.stringify(data)).length>252000)return warn('This campaign is full. Start a new campaign or shorten the draft.');
      busy=true;
      const form=inlinePlan?surface:editor.el.querySelector('form');
      form.inert=true;
      warn('Saving…');
      try {
        const {campaign:saved}=await session.request('campaign-save',{folderId:folder.id,id:rec.id,title:rec.title,
          revision:rec.revision,data},{signal});
        if(!current())return;
        if(saved?.id!==rec.id||saved.revision!==rec.revision+1)throw Error();
        const i=records.findIndex(r=>r.id===saved.id);
        if(i<0)records.push(saved);else records[i]=saved;
        campaign=saved;
        active=true;
        const restore=editor?.type==='keywords'?null:editor?.origin;
        dismiss();
        if(!inlinePlan)crop=undefined;
        after?.();
        render();
        restorePanel(restore);
        message(inlinePlan?'Top 3 plan saved.':'Campaign saved.');
      } catch(err) {
        if(!current())return;
        const conflict=/changed|conflict/i.test(err.message);
        warn(conflict?'This campaign changed or the name is taken. Your edits are still here. Copy them before refreshing.':
          'Couldn’t verify this save. Your changes are still here. Check the fields or try again.');
      } finally {
        busy=false;
        form.inert=false;
      }
    }
    function modify(change,after){
      const data=structuredClone(campaign.data),k=data.keywords[termIndex];
      change(data,k,k.angles[angleIndex]);
      return save(data,after);
    }
    function campaigns() {
      if(!records)return reload();
      open('campaigns','Campaigns','<div class="options">'+records.map((c,i)=>
        option('chooseCampaign-'+i,(i+1)+' · '+c.title,c.data.market,active&&c===campaign)).join('')+'</div>'+
        button('addCampaign',icon('plus')+'New campaign','btn'));
    }
    function createCampaign() {
      if(!records)return reload();
      const id=crypto.randomUUID();
      open('new','New campaign',input('title','Campaign name','',160)+input('market','Market','',80,false)+
        input('keyword','First keyword','',160)+guide('Save a private plan in this project. You can add more keywords and angles later.'),values=>{
          const title=values.title.trim(),term=values.keyword.trim();
          if(!title||!term)return warn('Enter a name and your first keyword.');
          if(records.some(c=>normal(c.title)===normal(title)))return warn('Choose a different campaign name.');
          save({market:values.market.trim(),keywords:[nextKeyword(term)]},()=>{
            clearGoals();
            termIndex=angleIndex=0;format='video';project.board=false;
          },{id,title,revision:0});
        });
    }
    function writeDraft(status) {
      const f=focus(),v=entry();
      const label=['audio','video'].includes(format)?'Script':format==='article'?'Article':'Caption or image notes';
      const stages={planned:'Planned',draft:'Draft',ready:'Ready for review'};
      const initial=status|| (v.status==='planned'?'draft':v.status);
      open('draft',f.plan,input('title','Headline',v.title,160)+area('body',label,v.body,10000,5)+
        '<label>Status<select name="status">'+Object.keys(stages).map(k=>'<option value="'+k+'"'+(initial===k?' selected':'')+'>'+stages[k]+'</option>').join('')+
        '</select></label>'+dayField(v.day)+guide('Private campaign plan. Saving here never schedules a post or publishes it.'),values=>{
          const title=values.title.trim();
          if(!title)return warn('Enter a headline.');
          if(values.status==='ready'&&['article','audio','video'].includes(format)&&!values.body.trim())return warn('Add the copy or script before marking this ready.');
          modify((_d,_k,a)=>a.assets[format]={...v,title,body:values.body,status:values.status,day:values.day,style:crop??v.style});
        });
    }
    function plan(){
      open('plan','Campaign plan',guide(angle().question)+'<div class="options">'+formats.map(f=>{
        const v=entry(f.id);
        return option('edit-'+f.id,f.plan,(v.day||'No target date')+' · '+(v.status==='ready'?'Ready for review':v.status),format===f.id);
      }).join('')+'</div>'+guide('Choose an item to edit its content, status or target date.'));
    }
    function editNote() {
      open('note','Campaign note',guide(angle().question)+area('note','Note',angle().note,500,5),
        values=>modify((_d,_k,a)=>a.note=values.note));
    }
    function recordRank(value){
      const log=dates(keyword()).reverse(),recent=log.slice(0,4);
      open('rank','Record a search position',guide(keyword().term+' · '+market())+
        '<label>Observed rank<input name="rank" type="number" min="1" max="1000" step="1" value="'+(value||'')+'" required></label>'+
        dayField(today(),true)+guide('One result per day. Saving another position for the same date replaces that observation.')+
        (recent.length?'<div class="context">'+recent.map(r=>'<p>'+r.day+' · #'+r.position+'</p>').join('')+'</div>':''),values=>{
          const day=values.day,position=Number(values.rank);
          if(log.length>=90&&!log.some(r=>r.day===day))return warn('This keyword has reached 90 observations.');
          modify((_d,k)=>{k.ranks=k.ranks.filter(r=>r.day!==day).concat({day,position}).sort((a,b)=>a.day.localeCompare(b.day));});
        });
    }
    function chooseAngle() {
      open('angles','Story angles',guide(keyword().term)+'<div class="options">'+keyword().angles.map((a,i)=>
        option('selectAngle-'+i,(i+1)+' · '+a.question,'',angleIndex===i)).join('')+'</div>'+button('addAngle',icon('plus')+'Add an angle','btn'));
    }
    function addAngle(value='') {
      const arr=keyword().angles;
      if(arr.length>=12)return warn('This keyword has reached 12 angles.');
      open('angle','Add an angle',guide(keyword().term)+input('angle','Story question',value,200)+area('note','Note · optional','',500,3),values=>{
        const question=values.angle.trim();
        if(!question||arr.some(a=>normal(a.question)===normal(question)))return warn('Enter a new question for this keyword.');
        modify((_d,k)=>k.angles.push({question,note:values.note,assets:{}}),()=>angleIndex=arr.length);
      });
    }
    function suggest(){
      const q=normal(field('keyword').value);
      const results=new Map();
      for(const r of rows()) {
        if(!r.topic||r.title.length>160||!normal(r.topic).includes(q))continue;
        const item=results.get(r.topic)||{name:r.title,n:0};
        item.n++;
        results.set(r.topic,item);
      }
      editor.matches=[...results.values()].sort((a,b)=>b.n-a.n).slice(0,8);
      editor.el.querySelector('.options').innerHTML=editor.matches.map((v,i)=>
        option('suggest-'+i,(i+1)+' · '+v.name,v.n+' project file'+(v.n===1?'':'s'))).join('')||
        guide(files?.snapshot?'No matching file titles. You can still track this term.':fileSummary());
    }
    function research(value='',idea=null) {
      const list=campaign.data.keywords;
      open('keywords','Track a keyword',input('keyword','Target keyword',value,160)+
        (idea?guide('Add this phrase and its source note to the private campaign. Editing the phrase drops the note. This does not start automatic rank checks.')+
          guide(discoveryUI.note(idea)):guide('Suggestions come from Drive titles. Counts show matching project files.')+'<div class="options"></div>'),values=>{
          const term=values.keyword.trim();
          if(!term)return warn('Enter a keyword.');
          if(list.some(k=>normal(k.term)===normal(term)))return warn('You’re already tracking this term.');
          if(list.length>=50)return warn('This campaign has reached 50 keywords.');
          const added=nextKeyword(term);
          if(idea&&term===idea.term)added.angles[0].note=discoveryUI.note(idea);
          modify(d=>d.keywords.push(added),()=>{
            discovery=null;termIndex=list.length;chosen=true;goalOpen=false;angleIndex=0;project.board=true;
          });
        });
      if(idea){
        editor.matches=[];
        const sourceNote=editor.el.querySelector('.guide:last-of-type');
        field('keyword').addEventListener('input',()=>{sourceNote.hidden=field('keyword').value.trim()!==idea.term;});
        return;
      }
      field('keyword').addEventListener('input',suggest);
      suggest();checkTitles();
    }

    // Drive is read-only. Reference IDs are private project metadata. Use only current,
    // validated index rows to construct links, even if the stored draft is stale.
    function sources(kind='') {
      const refs=new Set(entry().refs);
      open('sources','Project sources',input('filter','Search project files','',160,false)+
        '<div class="cp-count"></div><div class="sourceList"></div>',()=>{
          const known=new Set(rows().map(r=>r.id));
          if([...refs].some(id=>!known.has(id)&&!entry().refs.includes(id)))return warn('The index changed. Reopen sources and review your selection.');
          if(JSON.stringify([...refs])===JSON.stringify(entry().refs))return leaveEditor();
          modify((_d,_k,a)=>a.assets[format]={...entry(),refs:[...refs]});
        },'Save changes');
      editor.refs=refs;
      editor.kind=kind;
      field('filter').addEventListener('input',()=>{editor.kind='';drawSources();});
      drawSources();
    }
    function drawSources() {
      const {el,refs,kind}=editor,list=el.querySelector('.sourceList'),filter=normal(field('filter').value);
      const words=normal(keyword().term).split(' ').filter(w=>w.length>2);
      // Prioritize actual saved references, then file names by overlapping words.
      const ids=new Set(rows().map(r=>r.id));
      const missing=entry().refs.filter(id=>!ids.has(id)).map(id=>({id,missing:true,name:'Reference unavailable',kind:'file'}));
      const matches=new Set(matchingRows().map(r=>r.id));
      const suggestions=rows().filter(r=>(!kind||r.kind===kind&&(!matches.size||matches.has(r.id)))&&normal(r.name).includes(filter)).map(row=>{
        const name=normal(row.topic).split(' ');
        return {row,score:entry().refs.includes(row.id)?1000:matches.has(row.id)?500:words.filter(w=>name.includes(w)).length};
      }).sort((a,b)=>b.score-a.score).map(v=>v.row);
      editor.rows=(!kind&&!filter?missing:[]).concat(suggestions);
      el.querySelector('.cp-count').textContent=fileSummary()+' · '+refs.size+' linked to '+focus().plan.toLowerCase()+
        (kind?' · '+kinds[kind][2]:'')+(files?.snapshot?.partial?' · Partial index':'');
      const y=list.scrollTop;
      list.innerHTML=editor.rows.map((r,i)=>{
        const picked=refs.has(r.id);
        const path=r.missing?'Missing from the current Drive index':(matches.has(r.id)?'Title match · ':'')+files.snapshot.paths[r.parent].path;
        const label=esc(r.name);
        const link=r.missing?'<span>'+label+'</span>':'<a target="_blank" rel="noopener noreferrer" href="https://drive.google.com/open?id='+
          encodeURIComponent(r.id)+'" data-source="'+i+'">'+label+'</a>';
        return '<div><small>'+pad2(i+1)+'</small>'+miniDoc(kinds[r.kind])+'<strong>'+link+'<small>'+esc(path)+'</small></strong>'+
          button((picked?'unlinkSource':'linkSource')+'-'+i,picked?'Unlink':'Link','btn'+(picked?'':' hot'),
            (picked?'Unlink ':'Link ')+r.name,selected(picked))+'</div>';
      }).join('')||guide(files?.snapshot?'No matching files.':fileSummary());
      list.scrollTop=y;
    }
    function sourceAction(act,index) {
      if(editor?.type!=='sources')sources();
      const {rows:options,refs,el}=editor;
      const row=options[index];
      if(!row)return warn('Choose a numbered file in the list.');
      if(act==='openSource'){
        const link=el.querySelector('[data-source="'+index+'"]');
        if(!link)return warn('That file isn’t available in the current Drive index.');
        link.focus();link.click();
        return warn('If Drive didn’t open, select the file name.');
      }
      if(act==='linkSource'){
        if(refs.size>=20&&!refs.has(row.id))return warn('Each draft can reference up to 20 files.');
        refs.add(row.id);
      }else refs.delete(row.id);
      drawSources();
      warn('Review the selection and save changes to update this draft.');
    }
    async function download() {
      pause();
      const v=entry(),title=v.title||angle().question;
      const job=new AbortController();
      exporter=job;
      try{
        const plain=['article','audio'].includes(format);
        message(format==='video'?'Rendering six seconds of silent video…':'Preparing download…');
        const {blob,extension}=plain?{blob:new Blob([title+'\n\n'+v.body],{type:'text/plain;charset=utf-8'}),extension:'txt'}:
          await window.studioCampaignExport({format,title,project:folder.title,market:market(),style:crop??v.style,signal:job.signal});
        if(!current()||job.signal.aborted)return;
        const url=URL.createObjectURL(blob),a=document.createElement('a');
        a.href=url;
        a.download=(normal(title).slice(0,80)||'campaign')+'-'+format+'.'+extension;
        try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
        message('Download prepared. No upload was made.');
      }catch{
        if(current())message(job.signal.aborted?'Export canceled.':'Couldn’t export here. Check browser media support and try again.');
      }finally{exporter=null;if(current()&&project.board)changed();}
    }
    function showNotebook(){
      if(locked())return;
      discovery=null;
      pause();
      goalOpen=false;queued=null;window.studioInquiry?.quiet();
      active=false;project.board=false;
      voiceContext={};videoCache.clear();
      render();
    }
    function activate(record,brief=false,spoken=false) {
      dismiss();
      discovery=null;
      const switched=record!==campaign;
      if(switched){clearGoals();voiceContext={};videoCache.clear();termIndex=angleIndex=0;format='video';crop=undefined;}
      if(files?.visible)files.close();
      campaign=record;
      active=true;
      if(switched&&project.board)changed(true);
      if(brief)return briefAction('briefOpen',spoken);
      project.board=false;
      render();
    }
    function hint(){
      if(busy||exporter)return message('Finishing your request…');
      if(editor?.type==='inquiry')return warn('Try “Who is beating us?”, “What changed?” or “What should we do next?”');
      warn(editor?.submit?'Say “Save changes” or “Cancel” after reviewing your edits.':'Select an item or say “Cancel”.');
    }
    function setField(key,value){
      const node=field(key);
      if(!node||node.disabled||node.readOnly)return hint();
      if(node.maxLength>0 && String(value).length>node.maxLength)return warn('That value is too long for this field.');
      const old=node.value;
      node.value=String(value);
      if(value!==''&&!node.value){node.value=old;return warn('Enter a valid value.');}
      node.dispatchEvent(new Event('input',{bubbles:true}));
      warn('');
    }
    function run(act,value,spoken=false) {
      if(!current())return;
      if(busy)return hint();
      // Opening a saved board on the displays doesn't need Drive. Resume
      // the regular project index when the owner asks to work with sources.
      if(project.savedBoardOnly&&project.deferFiles&&files&&
          ['showSources','group','driveIdeas','researchKeywords','researchGaps','researchReview',
           'discoverKeywords','investigate','trackKeyword','addKeyword','showSeoBaseline'].includes(act)){
        project.deferFiles=false;
        if(!files.snapshot)files.load();
      }
      queued=null;
      if(editor?.briefing&&act==='chooseCampaign'){
        if(!records[value])return warn('Choose an available campaign number.');
        return activate(records[value],true,spoken);
      }
      if(editor?.briefing&&act==='cancel'){
        window.studioInquiry.quiet();
        dismiss();render();return;
      }
      if(discovery?.briefing&&act==='briefRefresh'&&!editor&&!exporter&&!active)
        return reload({brief:{spoken},id:folder.id});
      if(!editor&&!exporter&&(act==='briefOpen'||discovery?.briefing&&(act.startsWith('brief')||act==='cancel')))
        return briefAction(act,spoken);
      if(discovery?.briefing&&!editor&&!act.startsWith('movement')){
        if(!active)showNotebook();
        else {discovery=null;voiceContext={};window.studioInquiry.quiet();render();}
      }
      if(act==='discoverKeywords'&&active&&!exporter&&(!editor||['research','inquiry','seo'].includes(editor.type)))
        return openDiscovery(value,spoken);
      if(active&&!exporter&&(!editor||['research','inquiry','seo'].includes(editor.type))&&
        (act.startsWith('movement')||act==='cancel'&&discovery?.movement))return movementAction(act,spoken);
      if(discovery&&!editor){
        if(!discovery.movement&&(act.startsWith('discovery')||act==='cancel'))return discoveryAction(act,value,spoken);
        if(!['gather','showCampaigns','closeCampaign','showSeoBaseline','researchKeywords','researchGaps','selectKeyword','driveIdeas'].includes(act))
          return warn(discovery.movement?'Try “Show gains”, “Show drops” or “Back to campaign”.':
            'Try “Show opportunity two”, “Track this keyword” or “Back to campaign”.');
        discovery=null;voiceContext={};window.studioInquiry.quiet();render();
      }
      if(act==='cancel'){if(exporter)exporter.abort();else leaveEditor();return;}
      if(exporter)return hint();
      if((act==='buildRankPlan'||act==='openRankPlan')&&active&&(!editor||editor.type==='inquiry'||editor.type==='research'))
        return openGoal(value,spoken,act==='openRankPlan');
      if(!editor&&onPlan()&&(act==='exitRankPlan'||act.startsWith('rank')))return goalAction(act,value,spoken);
      if(!editor&&onPlan()&&['format','edit','showPlan','editScript','openAudioStudio'].includes(act)){
        goalOpen=false;window.studioInquiry.quiet();render();
      }
      if(!editor&&onPlan()&&['saveDraft','markReady','download','playPreview','pausePreview','changeCrop'].includes(act))
        return warn('Return to Content studio before working on a media draft.');
      if(editor?.type==='inquiry')return inquiryAction(act,value,spoken);
      if(act==='investigate'&&active&&(!editor||editor.type==='research'))return investigate(value,spoken);
      if(editor?.type==='measurement'){
        if(act==='lookupVideo')return editor.lookup();
        if(act==='metricField')return setField(value.field,value.value);
        if(!['saveChanges','setDate','setHeadline'].includes(act))return hint();
      }
      const browse=['researchKeywords','researchGaps','researchReview','researchFilter','inspectKeyword','refreshResearch'];
      if(editor?.type==='keywords'&&field('keyword').value.trim()&&
         (browse.includes(act)||act==='driveIdeas'))return warn('Save or cancel this keyword before opening another view.');
      if(active&&(!editor||['keywords','research','seo'].includes(editor.type))){
        if(act==='driveIdeas'||(act==='trackKeyword'&&editor?.type!=='keywords')){
          const origin=editor?.research?.where();
          research(value);
          if(origin)editor.origin=origin;
          return;
        }
        if(browse.includes(act)){
          if(editor?.type!=='research')study(editor?.origin);
          if(act==='refreshResearch')return loadReport();
          if(act==='researchKeywords')return;
        }
      }
      if(editor) {
        if(editor.type==='research'){
          if(editor.research.act(act,value))return;
          if(act==='researchBack')return dismiss();
          if(['workKeyword','researchNote','researchAngle','researchFiles','showSeoBaseline'].includes(act))return workFromResearch(act);
          return hint();
        }
        if(editor.type==='seo'){
          if(act==='seoRefresh'){editor.draw('all');return loadReport();}
          if(['seoAll','seoReported','seoMissing','seoReview'].includes(act))return editor.draw(act.slice(3).toLowerCase());
          if(act!=='selectKeyword')return hint();
        }
        if(act==='saveChanges')return editor.submit?editor.el.querySelector('form').requestSubmit():hint();
        const fields={setHeadline:'title',setName:'title',setMarket:'market',setKeyword:'keyword',setAngle:'angle',
          setNote:'note',setDate:'day',setStatus:'status',setScript:'body',setRank:'rank',filterSources:'filter'};
        if(Object.hasOwn(fields,act))return setField(fields[act],value);
        if(act==='suggest'||(editor.type==='keywords'&&act==='selectKeyword')){
          const result=editor.matches[value];
          return result?setField('keyword',result.name):warn('Choose a suggested keyword.');
        }
        if(editor.type==='keywords'&&act==='trackKeyword')return setField('keyword',value);
        if(editor.type==='sources'&&!['linkSource','unlinkSource','openSource'].includes(act)){
          if(act!=='format'||JSON.stringify([...editor.refs])!==JSON.stringify(entry().refs))return hint();
        }
        if(editor.type==='plan'&&act==='format')act='edit';
      }
      if(act==='openTracker'){
        if(!records)return reload();
        if(campaign)return activate(campaign);
        return createCampaign();
      }
      if(act==='showCampaigns')return campaigns();
      if(act==='addCampaign')return createCampaign();
      if(act==='chooseCampaign')return records?.[value]?activate(records[value]):warn('Choose an available campaign number.');
      if(!active)return;
      if(act==='closeCampaign')return showNotebook();
      if(act==='explode'||act==='gather')return board(act==='explode');
      if(act==='showPlan')return plan();
      if(act==='showSeoBaseline')return showBaseline();
      if(act==='openNote')return editNote();
      if(act==='showSources'||act==='group')return sources(value);
      if(['linkSource','unlinkSource','openSource'].includes(act))return sourceAction(act,value);
      if(act==='recordRank')return recordRank(value);
      if(act==='showAngles')return chooseAngle();
      if(act==='addAngle')return addAngle(value);
      if(act==='stepKeyword'||act==='stepAngle'||act==='findKeyword'){
        if(editor||!project.board)return;
        const terms=campaign.data.keywords;
        if(act==='findKeyword'){
          const phrase=normal(value), matches=terms.filter(k=>normal(k.term)===phrase);
          if(matches.length!==1)return warn('Choose a tracked keyword by its full phrase or number.');
          value=terms.indexOf(matches[0]);
        }else if(act==='stepKeyword')value=(termIndex+value+terms.length)%terms.length;
        else value=(angleIndex+value+keyword().angles.length)%keyword().angles.length;
        act=act==='stepAngle'?'selectAngle':'selectKeyword';
      }
      if(act==='selectKeyword'||act==='selectAngle'){
        if(act==='selectKeyword'){
          if(!campaign.data.keywords[value])return warn('Choose a tracked keyword number.');
          chosen=true;termIndex=value;angleIndex=0;
        }else{
          if(!keyword().angles[value])return warn('Choose an angle number for this keyword.');
          angleIndex=value;
        }
        goalOpen=false;window.studioInquiry?.quiet();
        dismiss();crop=undefined;
        return render();
      }
      if(act==='format'||act==='edit'){
        if(!formats.some(f=>f.id===value))return;
        dismiss();
        if(format!==value)crop=undefined;
        format=value;
        if(act==='edit')return writeDraft();
        return board(true);
      }
      if(act==='editScript')return writeDraft();
      if(act==='saveDraft'||act==='markReady'){
        if(value==='video'&&format!=='video'){crop=undefined;format=value;render();}
        return writeDraft(act==='markReady'?'ready':'draft');
      }
      if(act==='download')return download();
      if(act==='playPreview')return play();
      if(act==='pausePreview')return pause();
      if(act==='changeCrop'){
        if(['article','audio'].includes(format))return message('Choose a video or image first.');
        crop=((crop??entry().style)+1)%3;
        return board(true);
      }
      if(act==='openAudioStudio'){
        const audio=entry('audio');
        if(!audio.body.trim()){format='audio';crop=undefined;render();return writeDraft();}
        pause();
        if(!window.audioStudio.fromCampaign(audio.title,audio.body))message('Finish the active audio job before opening this script.');
        return;
      }
    }
    function dispose(){
      clearGoals();
      aborter.abort();
      if(project.board)changed(true);
      clearTimeout(reportTimer);
      reportRequest?.abort();
      exporter?.abort();
      pause();dismiss();
      videoCache.clear();
      surface=null;
    }
    return {get discovery(){return !!discovery&&!discovery.movement&&!discovery.briefing;},get movement(){return !!discovery?.movement;},
      get briefing(){return !!discovery?.briefing;},get hasDrafts(){return drafts.size>0;},
      // A local handle for Gather even when the laptop has folded the two
      // shared modules away. Reading it never captures hidden fields.
      get displayKey(){return current()&&active&&project.board?boardKeys.get(campaign.id):null;},
      get reportPending(){return !!reportRequest;},
      get rankPlan(){return !discovery&&onPlan();},get competitors(){return editor?.inquiry?.result.leaders.map(({name,label})=>({name,label}));},
      get voiceContext(){return voiceContext;},get active(){return active;},get title(){return campaign?.title;},get locked(){return locked();},
      get editor(){return editor?.type;},get selection(){return active?{id:campaign.id,keyword:termIndex,angle:angleIndex,format}:false;},
      mount,filesChanged,run,showNotebook,dispose,hint};
  };
})();
