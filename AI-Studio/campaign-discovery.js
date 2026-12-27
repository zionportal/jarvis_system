// Compare only the active campaign and its existing evidence. No network or storage.
(function(scope,factory){
  const api=factory(scope?scope.studioMarket:require('./campaign-market'));
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(scope)scope.studioDiscovery=api;
})(typeof window==='undefined'?null:window,function(geo){
  'use strict';
  const {forms,sameMarket}=geo;
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function topic(text,market){
    let key=norm(text);
    for(const place of forms(market)){
      if(key===place)return '';
      if(key.startsWith(place+' '))key=key.slice(place.length+1);
      if(key.endsWith(' '+place))key=key.slice(0,-place.length-1).replace(/ (in|near|of|for)$/,'');
    }
    return key;
  }
  function phrase(text){
    if(typeof text!=='string'||text.length>250||/[\p{C}<>@\\/$]|(?:\d[ .()-]?){7}|\.\p{L}{2,}\b/u.test(text))return '';
    const main=text.split(/\s*(?:\||[–—]| · | - )/)[0].trim();
    if(main.length>160||!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ,.'&’?-]+$/u.test(main))return '';
    return main;
  }
  const primary=text=>phrase(String(text||'').split(/\s*\|/)[0].split(/:\s+/).at(-1));
  const words=s=>s.split(' ').filter(w=>w.length>2&&!/^(the|and|for|how|are|our|new|your|with|from|this|near|about|what|that)$/.test(w));
  const kinds={page:'New topic',related:'Related search',wording:'New wording',result:'Result title',file:'Drive idea',pattern:'Phrase to test'};
  const guidance={
    page:['A reviewed page covers this topic, but the phrase is missing from this campaign.',
      'Check whether this page appears for the proposed search. Record its position and URL before drafting anything new.'],
    related:['Google suggested this phrase alongside a tracked search. It is missing from the tracker.',
      'Check the results for this wording. Compare the pages people see with the page for the original search.'],
    wording:['This page uses another phrase for a topic already in the campaign.',
      'Compare the two searches. If the same page serves both, measure it before proposing a separate page.'],
    result:['This wording appeared in the project’s result title for a different search.',
      'Confirm which URL appeared. Check this phrase separately before attributing a position to it.'],
    pattern:['This is a proposed combination of terms in the tracker. There is no observed search for this combination here.',
      'Check the wording for relevance, then look for evidence of demand before creating a brief.'],
    file:['The project has material with this title. The file contents have not been checked.',
      'Review the file for relevance. Check whether people use this wording before planning content.']
  };
  // Propose a missing ending only when two other topics already use both
  // variants with the same noun. Never copy numbers, ranks or pages across.
  function patterns(keywords,market,add){
    const stems=new Map();
    for(const {key,term} of keywords){
      const parts=key.split(' '),end=parts.pop(),noun=parts.at(-1);
      if(parts.length<2||!words(noun).length||!words(end).length||!/^\p{L}+$/u.test(end))continue;
      const stem=parts.join(' ');
      if(!stems.has(stem))stems.set(stem,{noun,examples:new Map()});
      stems.get(stem).examples.set(end,term);
    }
    let count=0;
    for(const [stem,{noun,examples}] of stems){
      for(const [end,original] of examples){
        const alternatives=new Map();
        for(const family of stems.values()){
          if(family.noun!==noun||!family.examples.has(end))continue;
          for(const [other,term] of family.examples){
            if(examples.has(other))continue;
            if(!alternatives.has(other))alternatives.set(other,[]);
            alternatives.get(other).push(term);
          }
        }
        for(const [other,peers] of alternatives){
          if(peers.length<2)continue;
          const term=phrase(stem+' '+other+(norm(original)===stem+' '+end?'':' '+market));
          if(term&&add(term,'pattern',{label:'Tracker pattern',detail:peers.slice(0,2).join(' · '),seed:original})&&++count===3)return;
        }
      }
    }
  }
  function collect(data,report={},rows=[]){
    const market=data.market||'',id=t=>topic(t,market);
    const keywords=data.keywords.map(k=>({term:k.term,key:id(k.term)}));
    const tracked=new Set(keywords.map(k=>k.key));
    const tokens=new Set(keywords.flatMap(k=>words(k.key)));
    const candidates=new Map();
    function add(term,kind,source){
      const key=id(term);
      if(!key||tracked.has(key)||key.length<3||!words(key).length||/^(home|about us|contact us|services|untitled|draft|index|copy of|test|backup|final|version)\b/.test(key))return;
      if(['file','result','related'].includes(kind)){
        if(key.split(' ').length<2||key.split(' ').length>12||/^(?:call|click|delete|download|forward|ignore|open|send|share|upload|view)\b/.test(key))return;
        if(kind!=='related'&&!words(key).some(t=>tokens.has(t)))return;
        if(kind==='file'&&key===norm(term)&&!keywords.some(k=>words(k.key).length&&words(k.key).every(w=>words(key).includes(w))))return;
      }
      let item=candidates.get(key);
      if(kind==='pattern'&&item)return;
      if(!item){
        item={term,key,kind,sources:[],label:kinds[kind],why:guidance[kind][0],next:guidance[kind][1]};
        candidates.set(key,item);
      }
      if(!item.sources.some(s=>s.label===source.label&&s.detail===source.detail&&s.url===source.url)&&item.sources.length<5)
        item.sources.push(source);
      return item;
    }
    const info=report.info,organic=report.organic;
    if(!report.marketMismatch){
      for(const page of info?.pages||[]){
        let url;
        try{
          url=new URL(page.url);
          if(url.protocol!=='https:'||url.origin+'/'!==info.site||url.username||url.password||url.search||url.hash)continue;
        }catch{continue;}
        const linked=(info.matches||[]).filter(m=>m.url===page.url&&tracked.has(id(m.term)));
        const names=[primary(page.h1),primary(page.title)].filter(s=>s&&id(s)&&!['home','about us','contact us','services','index'].includes(id(s)));
        const kind=linked.length||names.some(s=>tracked.has(id(s)))?'wording':'page';
        // One new query per destination. Prefer a real heading to a title suffix.
        for(const name of names){
          if(!page.marketMentioned&&market&&id(name)===norm(name))continue;
          const item=add(name,kind,{label:'Reviewed page',detail:name===primary(page.h1)?'Page heading':'Page title',
            day:info.checkedAt,url:url.href,seed:linked[0]?.term});
          if(item)break;
        }
      }
      for(const group of report.relatedSearches||[]){
        if(organic?.source!=='serpapi'||!organic.rows?.some(r=>r.term===group.term)||!tracked.has(id(group.term)))continue;
        for(const q of group.queries)add(phrase(q),'related',{label:'Google related search',detail:'SerpApi · Desktop',day:organic.day,seed:group.term});
      }
      for(const row of organic?.rows||[]){
        if(!tracked.has(id(row.term))||!row.position)continue;
        const name=primary(row.title);
        if(name&&(!market||id(name)!==norm(name)))add(name,'result',{label:'Organic result',detail:organic.source==='serpapi'?'SerpApi · Desktop':'SerpClean · Desktop',day:organic.day,seed:row.term});
      }
    }
    for(const row of rows){
      if(!row.topic)continue;
      const term=phrase(row.title);
      if(!term)continue;
      // A batch export may append "-format" or repeat the entire target after
      // the market. Keep genuine hyphenated topics, skip copies of known work.
      if([...term.matchAll(/-/g)].some(m=>tracked.has(id(term.slice(0,m.index)))))continue;
      const day=Number.isInteger(row.date)&&row.date>0&&row.date<253402300800?new Date(row.date*1000).toISOString().slice(0,10):'';
      add(term,'file',{label:'Drive title',detail:row.title,day});
    }
    patterns(keywords,market,add);
    // Rank evidence, never predicted traffic. Ties keep the reviewed source order.
    const priority=item=>({page:4,related:3,wording:2,result:1,file:0,pattern:-1})[item.kind]+
      (new Set(item.sources.map(s=>s.label)).size>1?1.5:0);
    const ordered=[...candidates.values()].sort((a,b)=>priority(b)-priority(a));
    for(const item of ordered){
      const related=item.sources.find(s=>s.seed)?.seed;
      const broader=keywords.find(k=>words(k.key).length>=2&&(' '+item.key+' ').includes(' '+k.key+' '));
      if(item.kind==='page'&&broader)item.why='You track “'+broader.term+'”. This more specific search has its own reviewed page and is missing from the tracker.';
      if(item.kind==='wording'&&related)item.why='You track “'+related+'”. The same page also uses this wording, so you can test it on the existing page.';
      if(item.kind==='related'&&related)item.why='Google suggested this phrase alongside “'+related+'”. You have not tracked this suggestion here.';
    }
    return prioritize(ordered,data,report);
  }

  // Measurements belong to literal queries. Topic normalization is useful for
  // deduplication only. Never transfer a position or volume to a close variant.
  function prioritize(ideas,data,report){
    const review=report.opportunityReview;
    if(!review||report.marketMismatch||review.site!==report.info?.site||
       !sameMarket(review.market,data.market)||!sameMarket(review.market,report.organic?.market))return ideas;
    const literal=s=>s.toLowerCase().trim().replace(/ +/g,' ');
    const observations=new Map(review.rows.map(r=>[literal(r.term),r]));
    function result(row){
      const {position:pos,depth,monthly,url,top}=row;
      const label=pos===null?'Investigate':pos===1?'Protect':pos<=3?'Improve':pos<=10?'Top 3 target':'Investigate';
      const leaders=top.slice(0,pos===null?5:pos-1);
      const demand=monthly===null?'Unknown':monthly===0?'0 reported':monthly.toLocaleString('en-US')+' est.';
      const rank=pos===null?'Outside first '+depth:'#'+pos;
      const note=monthly===null?'Search volume is unknown.':monthly===0?
        'Google reported zero monthly searches. Low counts can be hidden or rounded.':
        'About '+monthly+' searches per month, averaged over 12 months.';
      return {term:row.term,pos,depth,monthly,url,leaders,label,rank,demand,note,day:review.day,volume:review.volume};
    }
    const measured=[];
    for(const item of ideas){
      const row=observations.get(literal(item.term));
      if(!row)continue;
      const original=result(row);
      item.sample=original;
      if(row.local){
        const local=result(row.local);
        item.pair=[original,local];
        // Select one observed wording, keeping its position, URL and estimate together.
        if(local.monthly!==null&&local.monthly>=(original.monthly||0))item.sample=local;
      }
      const {pos,depth,monthly,leaders}=item.sample;
      if(pos===null||pos>10){
        item.why=pos===null?'The site did not appear among the '+depth+' organic results checked.':'The page appeared beyond the first ten organic results.';
        item.next='Confirm demand and search intent. Check the landing page before commissioning new work.';
      }else if(pos===1){
        item.why='The site led this desktop search. A new page could compete with the one already ranking.';
        item.next='Protect this page. Check qualified responses before changing it.';
      }else{
        const n=pos-3;
        item.why=pos>3?'The page is '+n+' position'+(n===1?'':'s')+' from the top three. '+leaders[0]+' leads.':
          'The page is already in the top three. '+leaders[0]+' leads.';
        item.next=monthly>0?'Compare the leading page with yours. Test one change and recheck the same query.':
          'Check local demand without the city in the phrase before investing in new content.';
      }
      if(item.pair){
        const shorter=item.sample===item.pair[1];
        const where=shorter?'Without the city':'With the city';
        item.why=pos===null?where+', the site was absent from the first '+depth+' results.':
          where+', the site ranked #'+pos+'. '+(leaders.length?leaders[0]+' led.':'Check qualified visits.');
        item.next=monthly>0?(pos===null?'Compare the first results with your most relevant page. Verify a deeper position.':
          pos===1?'Protect the ranking page. Check qualified responses.':
          'Compare the landing page with the leader. Test one change, then recheck.') :
          'Check related language and qualified inquiries before investing in a new page.';
      }
      measured.push(item);
    }
    if(!measured.length)return ideas;
    // Prefer growth with demand, then the closest move into the top three.
    // Keep equivalent choices stable in their original evidence order.
    const tier=({pos})=>pos===1?3:pos===null||pos>10?1:pos<=3?2:0;
    const priority=(a,b)=>Number(a.pos===1)-Number(b.pos===1)||Number(b.monthly>0)-Number(a.monthly>0);
    // For equally promising gaps, use the original wording as a tie-break.
    measured.sort(({sample:a,pair:x},{sample:b,pair:y})=>
      priority(a,b)||tier(a)-tier(b)||(b.monthly||0)-(a.monthly||0)||
      Math.abs(a.pos-3)-Math.abs(b.pos-3)||tier(x?.[0]||a)-tier(y?.[0]||b));
    const first=measured[0];
    if(tier(first.sample)===0){
      const rivals=first.sample.leaders;
      for(const item of measured.slice(1)){
        const s=item.sample;
        if(tier(s)!==2||item.pair)continue;
        const common=[...new Set(s.leaders.filter(domain=>rivals.includes(domain)))];
        if(common.length>=2){
          s.paired=true;
          item.why='Two or more of the same domains also lead the first opportunity. Review these searches together.';
        }
      }
      const rest=measured.slice(1).sort(({sample:a},{sample:b})=>
        priority(a,b)||Number(!!b.paired)-Number(!!a.paired));
      measured.splice(1,rest.length,...rest);
    }
    return [...measured,...ideas.filter(item=>!item.sample)];
  }

  const number=n=>String(n).padStart(2,'0');
  function summary(state,why=false){
    const {ideas,index,market,loading}=state,item=ideas[index];
    if(loading)return 'Checking the project sources…';
    if(!item)return state.empty;
    const count=ideas.length+' untracked '+(ideas.length===1?'phrase':'phrases');
    if(item.sample){
      const s=item.sample;
      if(item.pair){
        const part=x=>(x.pos===null?'outside the first '+x.depth:'position '+x.pos)+', '+
          (x.monthly===null?'unknown volume':x.monthly===0?'zero reported searches':'about '+x.monthly+' searches a month');
        return (why?'':(index?'Opportunity '+(index+1)+'. ':count+'. Start with '))+item.term+
          '. Google desktop from '+market+' on '+s.day+'. With the city in the search, '+part(item.pair[0])+
          '. Without it, '+part(item.pair[1])+'. '+item.next;
      }
      const rank=s.pos===null?'Not found in the first '+s.depth:'Position '+s.pos;
      return (why?'':(index?'Opportunity '+(index+1)+'. ':count+'. Start with '))+item.term+'. '+
        rank+' on Google desktop on '+s.day+'. '+s.note+' '+item.why+' '+item.next;
    }
    return (why?'':count+(market?' for '+market:'')+'. ')+(index?'Opportunity '+(index+1)+'. ':'Start with ')+
      item.term+'. '+item.why+' '+item.next+' Search volume is unknown.';
  }
  function note(item){
    const s=item.sources[0];
    if(item.sample){
      const m=item.sample;
      if(item.pair)return ['Google desktop · SerpApi · '+m.day,
        ...item.pair.map(x=>x.term+' · '+x.rank+' · '+x.demand+' searches/mo'+(x.url?' · '+x.url:'')),
        m.volume?'Google Ads · 12 months · '+m.volume.checkedAt:'',item.next].filter(Boolean).join('\n').slice(0,500);
      return ['Google desktop · SerpApi · '+m.day+' · '+m.rank+' (depth '+m.depth+')',m.url,
        m.monthly===null?'Volume unknown':m.demand+' searches/mo · 12 months · '+m.volume.checkedAt,
        s.label+' · '+(s.url||s.detail),item.next].filter(Boolean).join('\n').slice(0,500);
    }
    return [s.label+(s.day?' · '+s.day:''),s.url||s.detail,s.seed?'Related to “'+s.seed+'”':'',item.next]
      .filter(Boolean).join('\n').slice(0,500);
  }
  function view(state,{esc,button,icon,titleBar}){
    const {ideas,index,market,tracked,loading,alert}=state;
    const item=ideas[index];
    const controls=button('discoveryClose',icon('return')+'Back to campaign','kd-back');
    const head=titleBar('search','Keyword discovery',controls);
    const subtitle='<div class="kd-meta">'+icon('location')+esc(market||'This campaign')+
      '<span>'+tracked+' tracked</span></div>';
    if(!item)return '<div class="campaign-discovery kd-empty"><section class="module">'+head+subtitle+
      '<div class="kd-scroll" role="status"><h3>'+esc(loading?'Checking project sources…':'No new phrases to show')+
      '</h3><p>'+esc(loading?'Comparing the tracker with the available evidence.':state.empty)+'</p></div></section></div>';
    const nav=button('discoveryPrevious',icon('back'),'icoBtn','Previous opportunity')+
      '<span>'+number(index+1)+' / '+number(ideas.length)+'</span>'+button('discoveryNext',icon('right'),'icoBtn','Next opportunity');
    const m=item.sample;
    const qualifier=(x,i)=>x.pair?(i===0?'With city':'Without city'):'Google desktop';
    const hint=x=>x.pair?x.sample.label+' · '+x.sample.demand+(x.sample.monthly===null?' demand':' / mo'):
      x.sample?x.sample.rank+' · '+x.sample.label:x.label;
    const list='<section class="module kd-index">'+titleBar('stack','Opportunities','<b>'+ideas.length+'</b>')+
      '<div class="kd-scroll kd-picks">'+ideas.map((x,i)=>button('discoveryPick-'+(i+1),
        '<span>'+number(i+1)+'</span><strong>'+esc(x.term)+'</strong><small>'+
        esc(hint(x))+'</small>','kd-pick',
        'Opportunity '+(i+1)+' · '+x.term,'data-discovery-pick="'+(i+1)+'" aria-pressed="'+(i===index)+'"')).join('')+'</div></section>';
    const metrics=item.pair?'<table class="kd-compare" aria-label="Google desktop and estimated monthly searches">'+
      '<thead><tr><th>Wording</th><th>Google rank</th><th>Searches/mo</th></tr></thead><tbody>'+
      item.pair.map((s,i)=>'<tr'+(s===m?' class="kd-chosen"':'')+'><th scope="row">'+qualifier(item,i)+
        '</th><td>'+esc(s.rank)+'</td><td>'+esc(s.demand)+'</td></tr>').join('')+'</tbody></table>':
      m?'<div class="kd-metrics"><span><b>'+esc(m.rank)+'</b> Google organic</span> '+
      '<span><b>'+esc(m.demand)+'</b> searches / mo</span></div>':'';
    const focus='<section class="module kd-focus'+(m?' kd-measured':'')+'">'+head+subtitle+
      '<div class="kd-scroll kd-body" tabindex="0" aria-live="polite"><div class="kd-overline">'+
      (index?'Opportunity '+number(index+1):'Check first')+'<i></i>'+(m?m.label:item.label)+'</div><h3>'+esc(item.term)+'</h3>'+metrics+
      '<p>'+esc(item.why)+'</p><div class="kd-action"><strong>'+icon('target')+'Next step</strong><p>'+esc(item.next)+'</p></div></div>'+
      '<div class="kd-actions"><div class="kd-nav">'+nav+'</div>'+button('discoveryTrack',icon('plus')+'Track this keyword','btn hot','Track this keyword')+'</div></section>';
    const ranking=(s,i)=>'<article><small>'+qualifier(item,i)+' · '+esc(s.rank)+'</small>'+
      (item.pair?'<p>'+esc(s.term)+'</p>':'')+
      (s.url?'<a rel="noopener noreferrer" target="_blank" href="'+esc(s.url)+'">'+esc(new URL(s.url).pathname)+icon('out')+'</a>':'')+
      '<time>SerpApi · '+esc(s.day)+' · '+s.depth+' results</time>'+
      (s.leaders.length?'<p>Ahead of you</p><ol>'+s.leaders.map(d=>'<li>'+esc(d)+'</li>').join('')+'</ol>':'')+
      '</article>';
    const observations=m?(item.pair?item.pair.map(ranking).join(''):ranking(m,0))+
      '<article><small>Local demand</small><p>'+esc(item.pair?
        'Both searches use the same location. Small counts can round to zero. Overlapping estimates cannot be added.':m.note)+'</p>'+
      (!m.volume?'':'<time>Google Ads'+(m.volume.provider==='itseo'?' via ITSEO':'')+' · 12 mo · '+esc(m.volume.checkedAt)+'</time>')+
      '</article>':'';
    const evidence='<section class="module kd-evidence">'+titleBar('paper','Evidence',
      button('discoveryRead',icon('wave'),'icoBtn','Read that back'))+
      '<div class="kd-scroll" tabindex="0">'+observations+item.sources.map(s=>'<article><small>'+esc(s.label)+'</small>'+
        (s.url?'<a rel="noopener noreferrer" target="_blank" href="'+esc(s.url)+'">'+esc(new URL(s.url).pathname)+icon('out')+'</a>':'')+
        '<p>'+esc(s.detail)+'</p>'+(s.seed?'<p>From “'+esc(s.seed)+'”</p>':'')+
        (s.day?'<time>'+esc(s.day)+'</time>':'')+'</article>').join('')+
        '<p class="kd-caveat">'+(m?'One local result page. Search estimates may group variants and cannot count individual people.':
          'Rank and search volume are unknown. We prioritize supporting sources and new topics.')+'</p>'+
        (alert?'<p class="kd-alert">'+esc(alert)+'</p>':'')+'</div></section>';
    return '<div class="campaign-discovery">'+list+focus+evidence+'</div>';
  }
  const providers={serpapi:'SerpApi',serpclean:'SerpClean'};
  const movements={all:'All searches',up:'Up',down:'Down',next:'What to tackle'};
  function movement(data,report={},filter='all'){
    if(!Object.hasOwn(movements,filter))filter='all';
    const market=data.market,site=report.info?.site,all=[],feeds=[];
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
    const tracked=new Set(data.keywords.map(k=>k.term.trim().toLowerCase()));
    const ranked=r=>Number.isInteger(r?.position)&&r.position>0&&(!r.depth||r.position<=r.depth);
    const rank=r=>ranked(r)?'#'+r.position:r?.position===null&&r.depth?'Outside first '+r.depth:'Unknown';
    function addFeed(source,review){
      if(!source||!site||source.site!==site||report.marketMismatch||!sameMarket(source.market,market)||
         source.device!=='desktop'||!Object.hasOwn(providers,source.source))return;
      const {day,update,volume}=source,provider=providers[source.source];
      const stale=!!report.error||update?.due<=today||Date.parse(today)-Date.parse(day)>=7*86400000;
      const status=report.error?'Update unavailable':report.loading?'Checking':
        {checking:'Checking',limited:'Free allowance limited',paused:'Paused',unavailable:'Update unavailable',
          current:stale?'Refresh due':'Current'}[update?.state]||'Snapshot';
      const measured=review&&volume?.source==='google-ads'&&sameMarket(volume.market,market);
      const title=review?'Opportunities':'Tracked keywords';
      feeds.push({title,provider,day,stale,status,due:update?.due,volumeDay:measured?volume.checkedAt:''});
      function add(row,kind,cityRow){
        // Only the immediately preceding observation for this exact search can establish movement.
        const prior=row.history?.at(-1),check=row.crossCheck?.day===day?row.crossCheck:null;
        const conflict=!!check&&check.position!==row.position;
        const comparable=prior&&prior.day<day&&prior.source===source.source&&!conflict&&ranked(prior)&&ranked(row);
        const delta=comparable?prior.position-row.position:null;
        const direction=delta===null?'unknown':delta>0?'up':delta<0?'down':'same';
        const change=conflict?'Sources disagree':!prior?'No history':prior.day>=day?'No earlier date':
          prior.source!==source.source?'Provider changed':delta===null?'No comparison':
          delta===0?'Unchanged':movements[direction]+' '+Math.abs(delta);
        const monthly=measured&&Number.isInteger(row.monthly)&&row.monthly>=0?row.monthly:null;
        const demand=monthly===null?'Demand unknown':monthly===0?'0 reported':monthly.toLocaleString('en-US')+' est. / mo';
        const pos=ranked(row)?row.position:null;
        const leader=row.top?.[0];
        const compare=leader&&pos!==1?' Compare your page with '+leader+'.':'';
        const action=conflict?'The providers disagree. Check the next reading before editing the page.':
          delta<0?'Review recent changes to the ranking page.'+compare:
          pos===null?'Check whether the intended page appears deeper in the results.'+compare:
          pos===2&&monthly>0?'Compare the inquiry path with the leading page before testing one improvement.':
          pos<=3?'Protect the ranking page and check qualified visits before making changes.':
          pos<=10&&monthly>0?'Test one improvement and recheck.'+compare:
          pos<=10?'Verify local demand before targeting the top three.':'Check intent and the leading pages before planning new content.';
        // On baseline day, surface verified demand before same-day disagreements.
        const priority=delta<0?0:!conflict&&monthly>0&&pos!==1?(pos>3&&pos<=10?1:pos===null?2:3):
          conflict?4:pos>3&&pos<=10?5:pos===null||pos>10?6:7;
        all.push({term:row.term,kind,provider,day,position:pos,rank:rank(row),prior:prior?rank(prior):'—',
          priorDay:prior?.day,priorSource:providers[prior?.source]||'',delta,change,direction,conflict,
          cross:check?'Same day · '+providers[check.source]+' '+rank(check):'',monthly,demand,priority,
          cityTarget:ranked(cityRow)&&cityRow.position===4,
          action:stale?'Verify the latest reading first. '+action:action});
      }
      for(const row of source.rows){
        if(!review&&!tracked.has(row.term.trim().toLowerCase()))continue;
        add(row,review?'Opportunity':'Tracked');
        if(review&&row.local)add(row.local,'Local wording',row);
      }
    }
    addFeed(report.organic,false);
    addFeed(report.opportunityReview,true);
    const order=(a,b)=>a.priority-b.priority||(a.priority===0?a.delta-b.delta:0)||
      (b.monthly||0)-(a.monthly||0)||Number(b.cityTarget)-Number(a.cityTarget)||
      Number(a.position===null)-Number(b.position===null)||a.position-b.position;
    const changes=key=>all.filter(r=>r.direction===key).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
    const suggestions=all.slice().sort(order).slice(0,3);
    const groups={all,up:changes('up'),down:changes('down'),next:suggestions};
    const counts={all:all.length,up:groups.up.length,down:groups.down.length,next:suggestions.length,
      same:changes('same').length,unknown:changes('unknown').length};
    const rows=groups[filter],tip=filter==='all'?suggestions[0]:rows[0];
    const empty=report.loading?'Checking the latest results…':report.marketMismatch?'Check the campaign city and state.':
      !all.length?'No matching desktop search results are available.':
      'No confirmed '+(filter==='up'?'gains':'losses')+' in the latest comparisons.';
    const comparable=counts.all-counts.unknown;
    const due=feeds.filter(f=>f.status==='Current'&&f.due).map(f=>f.due).sort()[0];
    const readable=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'UTC'});
    const overview=!comparable?'No comparable rank history yet.'+(due?' Next check due '+readable(due)+'.':''):
      counts.up+' up, '+counts.down+' down and '+counts.same+' unchanged. '+comparable+' of '+counts.all+' searches have comparable readings.';
    const highlight=r=>r.term+' moved from '+r.prior+' to '+r.rank+'. ';
    const examples=filter==='all'?[groups.up[0],groups.down[0]].filter(r=>r&&r!==tip).map(highlight).join(''):'';
    const detail=tip&&(tip.delta?highlight(tip):tip.term+' on '+readable(tip.day)+', '+
      (tip.position?'position '+tip.position:tip.rank)+'. '+(!tip.conflict&&tip.priorDay?tip.change+'. ':''));
    const spoken=(report.error?'Refresh unavailable. ':feeds.some(f=>f.stale)?'Showing earlier readings. ':'')+
      (!tip?empty:(filter==='all'?overview+' '+examples+'Start with ':filter==='next'?'Tackle this first. ':'')+
      detail+(tip.monthly>0?'About '+tip.monthly+' searches a month. ':'')+tip.action);
    return {filter,market,loading:!!report.loading,feeds,rows,suggestions,counts,tip,overview,empty,spoken};
  }
  function movementView(state,{esc,button,icon,titleBar}){
    const {filter,market,feeds,rows,counts,tip,overview}=state;
    const head=titleBar('graph','Rank movement',button('movementRead',icon('wave'),'icoBtn','Read that back')+
      button('movementClose',icon('return')+'Back to campaign','kd-back'));
    const tabs=Object.entries(movements).map(([key,label])=>button('movement'+key[0].toUpperCase()+key.slice(1),
      label+' <b>'+esc(counts[key])+'</b>','kd-move-filter',label,'aria-pressed="'+(filter===key)+'"')).join('');
    const results=!rows.length?'<p role="status">'+esc(state.empty)+'</p>':
      '<table aria-label="Google desktop organic rank comparisons"><thead><tr><th>Search</th><th>Previous</th><th>Latest</th><th>Change</th></tr></thead><tbody>'+
      rows.map(r=>'<tr class="kd-move-row" data-direction="'+esc(r.direction)+'"><th scope="row">'+esc(r.term)+
        '<small>'+esc(r.kind+' · '+r.provider+' · '+r.demand)+'</small>'+
        (filter==='next'?'<p>'+esc(r.action)+'</p>':'')+'</th><td>'+esc(r.prior)+
        '<small>'+esc(r.priorDay||'')+(r.priorSource&&r.priorSource!==r.provider?' · '+esc(r.priorSource):'')+'</small></td>'+
        '<td>'+esc(r.rank)+'<small>'+esc(r.day)+'</small></td><td>'+esc(r.change)+
        (r.cross?'<small>'+esc(r.cross)+'</small>':'')+'</td></tr>').join('')+'</tbody></table>';
    const focus='<section class="module kd-focus">'+head+'<div class="kd-meta">'+icon('location')+esc(market||'This campaign')+
      '<span>Google desktop</span></div><div class="kd-move-tabs" role="group" aria-label="Rank filters">'+tabs+
      '</div><div class="kd-scroll" tabindex="0">'+results+'</div></section>';
    const status=feeds.map(f=>'<article class="kd-move-source"><small>'+esc(f.title)+'</small><time>'+
      esc(f.provider+' · '+f.day)+'</time><p>'+esc((f.stale?'Stale · ':'')+f.status+(f.due?' · Next due '+f.due:''))+'</p>'+
      (f.volumeDay?'<time>Google Ads · 12-month average · '+esc(f.volumeDay)+'</time>':'')+'</article>').join('');
    const side='<section class="module kd-evidence">'+titleBar('target','Next step')+
      '<div class="kd-scroll" tabindex="0" aria-live="polite">'+(tip?'<div class="kd-move-tip"><strong>'+esc(tip.term)+
        '</strong><small>'+esc(tip.rank+' · '+tip.change+' · '+tip.day)+'</small><p>'+esc(tip.action)+'</p></div>':'')+'<p>'+esc(overview)+'</p>'+status+
      '<p class="kd-caveat">Only numeric ranks from the same provider count as movement. A reported zero can reflect rounded demand.</p></div></section>';
    return '<div class="campaign-discovery kd-movement">'+focus+side+'</div>';
  }
  return {collect,topic,sameMarket,summary,view,note,movement,movementView};
});
