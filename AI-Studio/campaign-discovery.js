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
    return ordered;
  }

  const number=n=>String(n).padStart(2,'0');
  function summary(state,why=false){
    const {ideas,index,market,loading}=state,item=ideas[index];
    if(loading)return 'Checking the project sources…';
    if(!item)return state.empty;
    const count=ideas.length+' untracked '+(ideas.length===1?'phrase':'phrases');
    return (why?'':count+(market?' for '+market:'')+'. ')+(index?'Opportunity '+(index+1)+'. ':'Start with ')+
      item.term+'. '+item.why+' '+item.next+' Search volume is unknown.';
  }
  function note(item){
    const s=item.sources[0];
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
    const list='<section class="module kd-index">'+titleBar('stack','Opportunities','<b>'+ideas.length+'</b>')+
      '<div class="kd-scroll kd-picks">'+ideas.map((x,i)=>button('discoveryPick-'+(i+1),
        '<span>'+number(i+1)+'</span><strong>'+esc(x.term)+'</strong><small>'+x.label+'</small>','kd-pick',
        'Opportunity '+(i+1)+' · '+x.term,'data-discovery-pick="'+(i+1)+'" aria-pressed="'+(i===index)+'"')).join('')+'</div></section>';
    const focus='<section class="module kd-focus">'+head+subtitle+
      '<div class="kd-scroll kd-body" tabindex="0" aria-live="polite"><div class="kd-overline">'+
      (index?'Opportunity '+number(index+1):'Check first')+'<i></i>'+item.label+'</div><h3>'+esc(item.term)+'</h3>'+
      '<p>'+esc(item.why)+'</p><div class="kd-action"><strong>'+icon('target')+'Next step</strong><p>'+esc(item.next)+'</p></div></div>'+
      '<div class="kd-actions"><div class="kd-nav">'+nav+'</div>'+button('discoveryTrack',icon('plus')+'Track this keyword','btn hot','Track this keyword')+'</div></section>';
    const evidence='<section class="module kd-evidence">'+titleBar('paper','Evidence',
      button('discoveryRead',icon('wave'),'icoBtn','Read that back'))+
      '<div class="kd-scroll" tabindex="0">'+item.sources.map(s=>'<article><small>'+esc(s.label)+'</small>'+
        (s.url?'<a rel="noopener noreferrer" target="_blank" href="'+esc(s.url)+'">'+esc(new URL(s.url).pathname)+icon('out')+'</a>':'')+
        '<p>'+esc(s.detail)+'</p>'+(s.seed?'<p>From “'+esc(s.seed)+'”</p>':'')+
        (s.day?'<time>'+esc(s.day)+'</time>':'')+'</article>').join('')+
        '<p class="kd-caveat">Rank and search volume are unknown. We prioritize supporting sources and new topics.</p>'+
        (alert?'<p class="kd-alert">'+esc(alert)+'</p>':'')+'</div></section>';
    return '<div class="campaign-discovery">'+list+focus+evidence+'</div>';
  }
  return {collect,topic,sameMarket,summary,view,note};
});
