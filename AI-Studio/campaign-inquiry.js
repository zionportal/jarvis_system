// One private, in-memory inquiry per campaign. No transcript or model requests.
window.studioInquiry=(()=>{
  'use strict';
  const {analyze,source,rankText,channelNames}=window.studioCampaignAnalysis;
  const metrics=window.studioMetrics;
  const number=n=>n==null?'—':n.toLocaleString('en-US');
  const change=n=>n==null?'':(n>0?'+':'')+number(n);
  const tabs={overview:'Brief',ranks:'Rankings',competitors:'Competitors',gaps:'Page comparison',
    changes:'Changes',proof:'Evidence',actions:'Next steps',performance:'Performance'};
  const domains=url=>new URL(url).hostname.replace(/^www\./,'');
  let utterance,voiceTimer;
  function quiet(){
    clearTimeout(voiceTimer);
    if(utterance){utterance=null;window.speechSynthesis?.cancel();}
  }
  function speak(answer,warn,retry=true){
    quiet();
    if(!answer||document.hidden)return;
    const synth=window.speechSynthesis;
    const local=synth?.getVoices().filter(v=>v.localService&&/^en(?:-|$)/i.test(v.lang));
    const voice=local?.find(v=>/zira/i.test(v.name))||local?.[0];
    if(!voice&&synth&&retry){
      // Chromium may populate its local voices asynchronously on the first use.
      voiceTimer=setTimeout(()=>speak(answer,warn,false),750);
      return;
    }
    if(!voice||!window.SpeechSynthesisUtterance)return warn('No local English voice is available on this device. The answer is shown here.');
    const item=new SpeechSynthesisUtterance(answer.replace(/#(\d+)/g,'number $1'));
    item.voice=voice;
    item.lang=voice.lang;
    item.onend=()=>{if(utterance===item)utterance=null;};
    item.onerror=()=>{if(utterance===item){utterance=null;warn('Local playback was unavailable. Choose Read back to retry.');}};
    utterance=item;
    try{synth.speak(item);}catch{item.onerror();}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)quiet();});
  function videoText(video){
    const views=video.views==null?'views unavailable':number(video.views)+' views';
    const comments=video.responses==null?'comments unavailable':number(video.responses)+' comments';
    return 'YouTube today · '+video.title+' · '+views+' · '+comments+' · View only';
  }
  function mount({el,read,data,initial,esc,button,icon,today,warn,matches,request,restore,cache}){
    const container=el.querySelector('.iq-body');
    const header=el.querySelector('.dialogHead h2');
    const previous=restore?.previous||[];
    let view=restore?.view||initial;
    let result,report,videoMessage='',fetching=false,disposed=false,timer,liveLinks=[],waiting=false;
    const nav=(act,label,pressed=false)=>button(act,esc(label),'iq-tab','','aria-pressed="'+pressed+'"');
    const control=(act,label,glyph='',cls='')=>button(act,(glyph?icon(glyph):'')+esc(label),'iq-btn '+cls);
    const link=(url,label,order=false)=>{
      try{
        const u=new URL(url);
        if(u.protocol!=='https:'||u.username||u.password)return esc(label);
      }catch{return esc(label);}
      const index=order?liveLinks.push(url)-1:null;
      return '<a class="iq-link" href="'+esc(url)+'" rel="noopener noreferrer" target="_blank" referrerpolicy="no-referrer"'+
        (index===null?'':' data-iq-link="'+index+'"')+'>'+esc(label)+icon('out')+'</a>';
    };
    const where=()=>({view:{...view},previous:previous.slice()});
    function transition(next,remember=true,spoken=false){
      if(remember&&JSON.stringify(next)!==JSON.stringify(view)){
        previous.push({...view});
        if(previous.length>16)previous.shift();
      }
      quiet();warn('');view=next;waiting=spoken;
      draw(true);
    }
    function investigate(value,spoken){
      const focus=value.focus||'overview';
      const next={...view,focus,rival:value.rival||(['actions','proof','gaps'].includes(focus)?view.rival:'')};
      if(value.topic){next.topic=value.topic;next.index=null;next.channel='';next.rival='';}
      if(next.focus==='performance')next.channel=value.channel||'';
      transition(next,true,spoken);
    }
    function position(row){
      return '<span class="iq-rank'+(row.dispute?' iq-conflict':row.primary?.position<=3&&row.primary?.position?' iq-high':'')+'">'+
        esc(row.rank)+(row.dispute?' ?':'')+'</span>';
    }
    function shelf(){
      const scope=result.group;
      const all=scope.length===data.keywords.length;
      return '<div class="iq-title"><b>Searches · '+scope.length+'</b>'+
        (view.index!=null?control('iqGroup','Whole topic','back'):!all?control('iqReset','All '+data.keywords.length,'back'):'')+'</div>'+
        '<div class="iq-list" tabindex="0" aria-label="Searches in this topic">'+scope.map(r=>
        button('iqPick-'+r.index,'<small>'+String(r.index+1).padStart(2,'0')+'</small><span>'+esc(r.term)+
          (r.related||r.dispute||!r.hit&&r.manual?'<em>'+(r.dispute?'Sources differ':r.related?'Same target page':'Manual · '+esc(r.day))+'</em>':'')+
          '</span>'+position(r),'iq-key','Inspect keyword '+(r.index+1)+' · '+r.term,'aria-pressed="'+(view.index===r.index)+'"')).join('')+
        (scope.length?'':'<p>No matching searches.</p>')+'</div>'+
        (scope.some(r=>r.related)?'<small>Includes related wording from the same reviewed page.</small>':'');
    }
    const section=(title,html)=>'<section class="iq-section"><h3>'+esc(title)+'</h3>'+html+'</section>';
    const para=text=>'<p>'+esc(text)+'</p>';
    const alert=text=>'<p class="iq-alert">'+esc(text)+'</p>';
    function comparePages(limit=6,rival=''){
      const reviews=result.reviews.filter(r=>!rival||r.domain===rival);
      if(!reviews.length)return para(rival?'I have no reviewed page for this domain. Compare its page with your target before changing content.':result.summaries.gaps);
      return reviews.slice(0,limit).map(r=>'<article class="iq-review"><div>'+link(r.ownUrl,domains(r.ownUrl),true)+
        '<span> / </span>'+link(r.otherUrl,r.domain,true)+'<small>Reviewed '+esc(r.day)+'</small></div>'+
        (limit===1?'':para(r.shared))+para(r.difference)+(limit===1?'':'<p class="iq-test">Test · '+esc(r.next)+'</p>')+'</article>').join('')+
        (limit===1?'':'<small>Reviewed pages are examples. The search results identify domains. They do not prove which URL ranked or why.</small>');
    }
    function competition(){
      if(!result.leaders.length)return para(result.summaries.competitors);
      return para(result.summaries.competitors)+
        '<div class="iq-rivals">'+result.leaders.map((r,i)=>
          button('iqRival-'+i,'<small>'+(i+1)+'</small><strong>'+esc(r.label)+'</strong><span>'+r.places.length+' ahead'+
          (r.wins?' · '+r.wins+' first':'')+'</span>'+icon('right'),'iq-rival','Compare competitor '+(i+1)+' · '+r.label,
          'aria-pressed="'+(view.rival===r.name)+'"')).join('')+'</div>'+
        '<small>Primary top five only. Repeated domains count once per search. Directories are included.</small>';
    }
    function ranks(rows,changesOnly=false,rival){
      return rows.map(row=>{
        const {hit,day,prior,manual,dispute,delta,check}=row;
        const place=rival?.places.find(p=>p.index===row.index);
        const before=prior?(prior.source?source(prior.source)+' · ':'')+prior.day+' · '+rankText(prior):'';
        return '<article class="iq-row"><b>'+esc(row.term)+'</b><div>'+position(row)+' <small>'+
          (hit?esc(source(report.organic.source)+' · '+day):manual?'Manual · '+esc(day):'No regional check')+
          (hit?.second&&!changesOnly?' · Second listing #'+hit.second:'')+'</small></div>'+
          (place?para(rival.name+' was #'+place.rank+'.'):'')+
          (check?alert(source(check.source)+' · '+check.day+' · '+rankText(check)+(dispute?' · Verify':' · Agrees')):'')+
          (changesOnly?para(before?before+' → '+(delta==null?'No comparable change':delta===0?'Held':(delta>0?'Up ':'Down ')+Math.abs(delta)):'No previous check.'):
             (hit?.title?para('Result title · '+hit.title):''))+'</article>';
      }).join('');
    }
    function proof(){
      const {baseline,info,organic}=report;
      const next=organic?.update;
      const mapped=[...new Set(result.scope.map(r=>r.url).filter(Boolean))];
      const present=new Set(result.scope.flatMap(r=>matches(data.keywords[r.index]).map(file=>file.id)));
      return para(result.summaries.proof)+
        (next?para(next.state==='current'?'Next organic check due '+next.due+' while this campaign is open.':'Organic refresh · '+next.state):'')+
        result.conflicts.map(row=>section('Keyword '+(row.index+1)+' · '+row.term,
          [row.hit,row.check].map((hit,i)=>'<b>'+esc(source(i?hit.source:organic.source)+' · '+rankText(hit)+' · '+hit.depth+' checked')+
            '</b>'+para(hit.top.join(' · '))).join(''))).join('')+
        section('Project evidence',(mapped.length?mapped.map(u=>link(u,new URL(u).pathname==='/'?domains(u):new URL(u).pathname,true)).join(' '):'')+
          para(present.size?present.size+' matching Drive titles. File contents have not been verified.':'No exact Drive title matches in this index.')+
          (result.reviews.length?comparePages():''))+
        section('Search Console',baseline?
          para(baseline.start+' to '+baseline.end+' · Search Console averages are separate from city checks.')+
          baseline.rows.filter(r=>result.scope.some(k=>k.term===r.term)).map(r=>para(r.term+' · '+r.impressions+' impressions · '+r.clicks+' clicks'+
            (r.impressions?' · Average position '+r.position.toFixed(1):''))).join(''):
          para(info?.status==='access-required'?'Property access required. Visits and impressions are unknown.':'No verified Search Console report for this campaign.'));
    }
    function main(){
      const {summaries:s,steps,leaders,choice,scope,measured,reviews}=result;
      if(!scope.length)return para(result.answer)+para('Say or type “Investigate” followed by a topic, or choose All.');
      const rival=leaders.find(v=>v.name===view.rival);
      if(view.focus==='competitors'&&rival)return section(rival.label,
        para('Ahead on '+rival.places.length+' of '+measured.length+' searches in the primary check.')+
        comparePages(6,rival.name)+ranks(scope.filter(r=>rival.places.some(p=>p.index===r.index)),false,rival));
      switch(view.focus){
        case 'competitors':return competition();
        case 'ranks':return para(s.ranks)+ranks(scope);
        case 'gaps':return comparePages(6,rival?.name);
        case 'changes':return para(s.changes)+ranks(scope,true);
        case 'proof':return proof();
        case 'actions':return '<ol class="iq-steps">'+steps.map(step=>'<li>'+esc(step)+'</li>').join('')+'</ol>'+
          (choice?para('Working keyword · '+choice.term):'')+
          (choice?.hit?.position>3&&!choice.dispute?control('buildRankPlan','Build top 3 plan','target','hot'):'')+
          '<small>Draft an angle for review. Nothing is published from this view.</small>';
        case 'performance':return performance();
        default:return '<div class="iq-lead">'+para(s.ranks)+'</div>'+
          (measured.length?section('Who is ahead',para(s.competitors)):'')+
          section('What stands out',reviews.length?comparePages(1):para(s.gaps))+
          (steps.length?section('Next move',para(result.priority?'Review keyword '+(result.priority.index+1)+' at '+result.priority.rank+'. It is closest to the top three among the undisputed results.':steps[0])):'');
      }
    }
    const linkedId=item=>['youtube','video'].includes(item.channel)?metrics.videoId(item.url):null;
    const linkedIds=()=>[...new Set(result.items.map(linkedId).filter(Boolean))];
    const currentVideo=item=>{
      const value=cache.get(linkedId(item));
      return value?.day===today()?value.video:null;
    };
    function videoPoint(item){
      const video=currentVideo(item);
      if(!video||video.views===null&&video.responses===null)return null;
      return video;
    }
    async function refreshVideos(force=false){
      if(fetching||disposed||document.hidden||view.focus!=='performance')return;
      const ids=linkedIds().filter(id=>force||cache.get(id)?.day!==today());
      if(!ids.length)return;
      const day=today();
      fetching=true;videoMessage='Checking public YouTube counts…';draw(false,false);
      try{
        const {videos}=await request(ids);
        if(disposed)return;
        for(const id of ids)cache.set(id,{day,video:videos.find(v=>v.id===id)||null});
        videoMessage='';
      }catch{
        if(!disposed){
          videoMessage='YouTube check unavailable. Saved readings are still here. Check Jupiter and Workspace in Connections.';
          // Back off until manual retry or another visible session.
          for(const id of ids)cache.set(id,{day,video:null,error:true});
        }
      }finally{
        fetching=false;
        // Another topic can become visible while the old batch is pending.
        if(!disposed&&view.focus==='performance')draw(false,true);
      }
    }
    function performance(){
      const {items,channel,summaries:s}=result;
      const measures=[['views','Views'],['clicks','Clicks'],['responses','Responses']];
      const ids=linkedIds();
      const filter=nav('iqAllChannels','All',!channel)+Object.keys(channelNames).map(k=>nav('iqChannel-'+k,channelNames[k],k===channel)).join('');
      const cards=items.map((item,i)=>{
        const id=linkedId(item),live=videoPoint(item);
        const zero=cache.get(id);
        const noVideo=zero?.day===today()&&!zero.video;
        return '<article class="iq-post"><div><small>'+(i+1)+' · '+esc(channelNames[item.channel])+'</small> '+link(item.url,item.title,true)+'</div>'+
          '<small>'+esc(item.term)+'</small>'+
          (live?'<p class="iq-test">'+esc(videoText(live))+'</p>':
            noVideo?alert(zero.error?'Check unavailable. Try refreshing.':'No public reading returned for this video.'):'')+
          (item.latest?'<p><small>Manual campaign totals · '+(item.previous?esc(item.previous.day)+' → ':'')+esc(item.latest.day)+'</small></p>'+
          '<div class="iq-metrics">'+measures.map(([k,label])=>'<div><small>'+label+'</small><b>'+number(item.latest[k])+'</b>'+
            '<span>'+change(item.delta[k])+'</span></div>').join('')+'</div>':'')+
          (item.points.length>1?'<details><summary>History · '+item.points.length+'</summary><table><thead><tr><th>Date</th><th>Views</th><th>Clicks</th><th>Responses</th></tr></thead><tbody>'+
            item.points.slice().reverse().map(point=>'<tr><td>'+esc(point.day)+'</td>'+measures.map(([k])=>'<td>'+number(point[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></details>':'')+
          control('iqEdit-'+i,'Add manual reading','plus')+'</article>';
      }).join('');
      return '<div class="iq-channels">'+filter+'</div>'+para(s.performance)+
        (ids.length?'<div class="iq-inline">'+control('iqVideos','Refresh YouTube','refresh')+'<small>Public counts refresh daily in this view. Only your own campaign measurements are saved.</small></div>':'')+
        (ids.length&&videoMessage?para(videoMessage):'')+cards+
        '<small>Dates use Central time. A dash means unknown. Each change compares the last two saved totals for that link. Views alone do not establish sales or leads.</small>';
    }
    function auto(){
      clearTimeout(timer);
      if(disposed||view.focus!=='performance'||document.hidden||!linkedIds().length)return;
      refreshVideos();
      timer=setTimeout(auto,1800000);
    }
    document.addEventListener('visibilitychange',auto);
    function draw(reset=false,refresh=true){
      if(disposed)return;
      report=read();
      result=analyze(data,report,view);
      const {organic:d}=report;
      const title=view.topic||'Campaign analysis';
      header.textContent=title.slice(0,1).toUpperCase()+title.slice(1);
      header.title=header.textContent;
      const old=container.querySelector('.iq-answer'),scroll=old?.scrollTop||0;
      const offset=container.querySelector('.iq-list')?.scrollTop||0;
      const focus=container.contains(document.activeElement)?document.activeElement.dataset.act:'';
      liveLinks=[];
      const group=view.index!=null?result.scope[0]?.term:'';
      const searchMeta=d&&result.measured.length?[d.market.split(',').slice(0,2).join(', '),'Desktop',source(d.source),d.day].join(' · '):
        (report.loading?'Checking local results…':data.market||'Campaign records');
      const info=view.focus==='performance'?'Linked content · '+(channelNames[view.channel]||'All channels'):searchMeta;
      const heading=group||tabs[view.focus];
      const recommended=result.choice?String(result.choice.index+1):'';
      const actions=view.focus==='performance'?control('iqAdd','Link an item','plus','hot'):
        control('iqAngle','Draft angle','light','hot')+control('iqWork','Work on keyword '+recommended,'expand')+
        control('iqDetails','Details','search')+control('iqNote','Note','edit')+control('iqFiles','Drive files','folder');
      container.innerHTML='<div class="iq-head"><small>'+esc(info)+'</small><div>'+
        (previous.length?control('iqBack','Back','back'):'')+control('iqSpeak','Read back','mic')+
        control('iqQuiet','Stop','soundoff')+'</div></div>'+
        '<nav class="iq-tabs" aria-label="Explore campaign">'+Object.entries(tabs).map(([k,v])=>nav('iqTab-'+k,v,view.focus===k)).join('')+'</nav>'+
        '<div class="iq-panes"><aside class="iq-searches">'+shelf()+'</aside>'+
        '<section class="iq-answer" tabindex="0" aria-label="Campaign answer">'+
          (result.selected&&view.focus!=='competitors'?'<small>Comparing '+esc(result.selected.label)+'</small>':'')+
          (view.focus==='overview'&&!group?'':'<h3 class="iq-subject">'+esc(heading)+'</h3>')+
          (report.error&&view.focus!=='performance'?alert('Jupiter is unavailable. Check the date on any saved results.')+control('iqRefresh','Try again','refresh'):'')+
          main()+'</section></div>'+
        '<div class="iq-controls">'+(result.choice?actions:control('iqReset','Show all keywords','list','hot'))+'</div>';
      const elAnswer=container.querySelector('.iq-answer');
      const list=container.querySelector('.iq-list');
      if(!reset){elAnswer.scrollTop=scroll;list.scrollTop=offset;}
      else if(view.index!=null){
        const active=list.querySelector('[aria-pressed=true]');
        if(active)list.scrollTop+=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
      }
      if(focus){
        const target=[...container.querySelectorAll('button')].find(b=>b.dataset.act===focus);
        (target||elAnswer).focus({preventScroll:true});
      }
      if(reset){
        if(matchMedia('(max-width:740px),(max-height:520px)').matches)el.scrollTop=0;
        else if(heading)elAnswer.scrollTop=0;
      }
      if(refresh)auto();
      if(waiting&&(!fetching||view.focus!=='performance')&&(!report.loading||view.focus==='performance')){
        waiting=false;readBack();
      }
    }
    function readBack(){
      const rival=result.leaders.find(r=>r.name===view.rival);
      const d=report.organic;
      const when=d&&result.measured.length&&view.focus!=='performance'?
        d.market.split(',').slice(0,2).join(', ')+', desktop. '+source(d.source)+', '+d.day+'. ':'';
      if(rival&&view.focus==='competitors'){
        const review=result.reviews.find(r=>r.domain===rival.name);
        const note=rival.places.some(p=>p.dispute)?'One or more of those positions is disputed. ':'';
        return speak(when+rival.label+' appeared ahead on '+rival.places.length+' of '+result.measured.length+
          ' searches. '+note+(review?.difference||'No page comparison is available.'),warn);
      }
      const live=view.focus==='performance'&&result.items.find(videoPoint);
      const video=live&&videoPoint(live);
      const unavailable=view.focus==='performance'&&linkedIds().length&&!video;
      const update=video?' '+videoText(video).replaceAll(' · ','. '):
        unavailable?' '+(videoMessage||'No current public YouTube reading is available.') : '';
      const placements=['overview','ranks'].includes(view.focus)?' '+result.placements:'';
      speak(when+result.answer+placements+update,warn);
    }
    function act(act,value,spoken=false){
      if(act==='investigate')investigate(value||{focus:'overview'},spoken);
      else if(act==='iqBack'){
        if(!previous.length)return false;
        transition(previous.pop(),false,spoken);
      }else if(act==='iqPick'){
        if(!result.group.some(r=>r.index===value))warn('Choose a keyword number in this topic.');
        else transition({...view,index:value,focus:view.focus==='overview'?'ranks':view.focus,rival:''},true,spoken);
      }else if(act==='iqReset'||act==='iqGroup'){
        transition({...view,topic:act==='iqReset'?'':view.topic,index:null,rival:''},true,spoken);
      }else if(act==='iqTab'&&Object.hasOwn(tabs,value)){
        transition({...view,focus:value,rival:['actions','proof','gaps'].includes(value)?view.rival:''},true,spoken);
      }else if(act==='iqAllChannels'||act==='iqChannel'&&Object.hasOwn(channelNames,value)){
        transition({...view,focus:'performance',channel:value||'',rival:''},true,spoken);
      }else if(act==='iqRival'){
        const rival=result.leaders[value];
        if(!rival)warn('Choose a competitor number from the list.');
        else transition({...view,focus:'competitors',rival:rival.name},true,spoken);
      }else if(act==='iqSource'){
        const a=container.querySelector('[data-iq-link="'+Number(value)+'"]');
        if(a)a.click();else warn('Choose a visible page link by its order in this answer.');
      }else if(act==='iqVideos'){
        if(view.focus!=='performance')transition({...view,focus:'performance',channel:'youtube',rival:''});
        if(!linkedIds().length)warn('Link a public YouTube video first.');
        else refreshVideos(true);
      }else if(act==='iqSpeak')readBack();
      else if(act==='iqQuiet'){waiting=false;quiet();}
      else return false;
      return true;
    }
    function dispose(){
      disposed=true;clearTimeout(timer);quiet();document.removeEventListener('visibilitychange',auto);
    }
    return {draw,act,where,dispose,videoPoint,get result(){return result;},get view(){return view;}};
  }
  function measurement({data,index,item,live,channel,esc,button,today}){
    const val=(k,v)=>' name="'+k+'" value="'+esc(v??'')+'"';
    const option=(key,label,selected)=>'<option value="'+esc(key)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
    return '<div class="iq-measure">'+
      '<label>Tracked keyword<select name="keyword"'+(item?' disabled':'')+'>'+data.keywords.map((k,i)=>option(i+1,k.term,i===index)).join('')+'</select></label>'+
      '<div class="iq-pair"><label>Channel<select name="channel"'+(item?' disabled':'')+'>'+
        Object.entries(channelNames).map(([id,name])=>option(id,name,(item?.channel||channel||'youtube')===id)).join('')+'</select></label>'+
      '<label>Reading date<input type="date" required max="'+today()+'"'+val('day',today())+'></label></div>'+
      '<label>Public link<input type="url" autocomplete="off" required maxlength="2048" placeholder="https://…"'+val('url',item?.url)+(item?' readonly':'')+'></label>'+
      '<div class="iq-inline">'+button('lookupVideo','Check YouTube','iq-btn')+'<small>Public videos only. Other channels use manual counts.</small></div>'+
      '<label>Your title<input required maxlength="120" autocomplete="off"'+val('title',item?.title)+'></label>'+
      '<small class="iq-origin" role="status">'+(live?esc(videoText(live)):'')+'</small>'+
      '<small>Manual campaign totals · Leave unknown counts blank. YouTube links can be saved without totals.</small>'+
      '<div class="iq-numbers">'+[['views','Views'],['clicks','Clicks'],['responses','Responses']].map(([k,label])=>
        '<label>'+label+'<input inputmode="numeric" maxlength="16" pattern="[0-9]*" placeholder="—"'+val(k,'')+'></label>').join('')+'</div>'+
      '<small>One manual reading per link and date, in Central time. Live video data stays out of the saved record.</small></div>';
  }
  return {mount,measurement,quiet,speak,videoText};
})();
