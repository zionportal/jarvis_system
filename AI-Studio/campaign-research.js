/* In-memory research trail. No model calls or writes; the campaign owns edits. */
(() => {
  'use strict';
  const key=s=>s.trim().toLowerCase();
  const provider=id=>id==='serpapi'?'SerpApi':'SerpClean';
  const lookup=(data,k)=>data?.rows?.find(row=>key(row.term)===key(k.term));
  const hostKey=name=>name.replace(/^www\./,'');
  function domainUrl(name){
    if(typeof name!=='string'||name.length>253||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name)||
      /\.(?:local|internal|test|invalid|home|lan|localhost|onion|arpa|example)$/.test(name))return '';
    try{const u=new URL('https://'+name+'/');return u.hostname===name?u.href:'';}catch{return '';}
  }
  function comparable(data,row){
    const prior=row?.history.at(-1);
    return prior && prior.source===data.source && row.position!=null && prior.position!=null
      ? prior.position-row.position : null;
  }
  function present(data,word){
    const hit=lookup(data,word);
    if(!hit)return null;
    const delta=comparable(data,hit);
    const log=[];
    if(hit.position!=null){
      log.push({day:data.day,position:hit.position});
      for(const prior of hit.history.slice().reverse()){
        if(prior.source!==data.source || prior.position==null)break;
        log.unshift(prior);
      }
    }
    return {log,rank:hit.position==null?'—':'#'+hit.position,depth:hit.depth,
      delta:delta===null?'':delta>0?'↑ '+delta:delta<0?'↓ '+(-delta):'–',color:delta>0?'gain':delta<0?'loss':'',
      disputed:!!hit.crossCheck&&hit.crossCheck.position!==hit.position};
  }
  function summary(data){
    const count=n=>data.rows.filter(r=>r.position!=null&&r.position<=n).length;
    return count(1)+' first · '+count(3)+' top three · '+data.rows.length+' checked';
  }
  function mount({el,keywords,initial,read,esc,button,icon,normal,matches,files,restore,warn}){
    const container=el.querySelector('.kr-body');
    const trail=restore?.trail||[];
    let view=restore?.view||{index:initial,filter:'all',query:'',domain:'',offset:0};
    let list=[],related=[],sites=[];
    container.innerHTML='<div class="kr-summary" role="status"></div><div class="kr-columns">'+
      '<section class="kr-shelf" aria-label="Tracked keywords"><div class="kr-query">'+icon('search')+
      '<input type="search" name="findTerm" maxlength="160" placeholder="Find a tracked keyword" aria-label="Find a tracked keyword">'+
      button('driveIdeas',icon('plus'),'icoBtn','Track a keyword or browse Drive ideas')+'</div>'+
      '<div class="kr-filters"></div><div class="kr-list" tabindex="0" aria-label="Keyword results"></div></section>'+
      '<section class="kr-detail" aria-label="Keyword evidence" tabindex="0"></section></div>'+
      '<div class="kr-bottom"></div>';
    const q=s=>container.querySelector(s);
    const search=q('input'),shelf=q('.kr-list'),detail=q('.kr-detail');
    const terms=keywords.map((keyword,index)=>({keyword,index}));
    const current=()=>keywords[view.index];
    const where=()=>({view:{...view,offset:shelf.scrollTop},trail:trail.slice()});
    const top=(row,domain)=>row?.top.findIndex(h=>hostKey(h)===hostKey(domain))??-1;
    const badge=hit=>hit?.position!=null?'#'+hit.position:'—';
    function line(v){
      const {keyword:k,index:i,hit,place}=v;
      const marked=hit?.crossCheck&&hit.crossCheck.position!==hit.position;
      const rank=hit?.position!=null?'#'+hit.position:hit?'—':'';
      const name=(i+1)+' · '+k.term;
      return button('inspectKeyword-'+i,
        '<small>'+String(i+1).padStart(2,'0')+'</small><span>'+esc(k.term)+'</span>'+
        (view.domain?'<em>#'+(place+1)+'</em>':'')+
        '<b class="'+(marked?'kr-uncertain':hit?.position===1?'kr-first':'')+'">'+(marked?'! ':'')+(rank||'—')+'</b>',
        'kr-term',name+(hit?' · '+(hit.position?'Organic rank '+hit.position:'Absent from first '+hit.depth):' · No measurement')+
        (marked?' · Sources differ':''),'aria-pressed="'+(view.index===i)+'"');
    }
    function fillList(moveToResult=false){
      const data=read().organic;
      const query=normal(view.query);
      list=terms.map(v=>{
        const hit=lookup(data,v.keyword);
        return {...v,hit,place:top(hit,view.domain)};
      }).filter(({keyword:k,hit,place})=>{
        if(view.domain&&place<0)return false;
        if(query&&!normal(k.term).includes(query))return false;
        if(view.filter==='gaps')return hit&&(hit.position===null||hit.position>3);
        if(view.filter==='review')return hit?.crossCheck && hit.position!==hit.crossCheck.position;
        return true;
      });
      if(view.filter==='gaps')list.sort((a,b)=>(b.hit.position??99)-(a.hit.position??99));
      if(list.length&&!list.some(v=>v.index===view.index))view.index=list[0].index;
      const old=shelf.scrollTop;
      shelf.innerHTML=list.map(line).join('')||'<p class="kr-dim">No matches. Clear the filter or track a new keyword.</p>';
      shelf.scrollTop=old;
      if(moveToResult){
        const selected=shelf.querySelector('[aria-pressed=true]');
        if(selected){
          const a=selected.getBoundingClientRect(),b=shelf.getBoundingClientRect();
          if(a.top<b.top || a.bottom>b.bottom)shelf.scrollTop+=a.top-b.top-12;
        }
      }
    }
    function filters(){
      const {organic:data}=read();
      const hasAlert=data?.rows.some(h=>h.crossCheck&&h.position!==h.crossCheck.position);
      const chip=(action,label,filter)=>button(action,label,'','', 'aria-pressed="'+(view.filter===filter&&!view.domain)+'"');
      q('.kr-filters').innerHTML=view.domain?
        button('researchBack',icon('back')+esc(view.domain),'kr-crumb','Back from '+view.domain)+
        '<small>Site · Yours</small>':
        chip('researchAll','All '+terms.length,'all')+(data?chip('researchGaps','Outside top 3','gaps'):'')+
        (hasAlert?chip('researchReview','Verify','review'):'');
    }
    function sourceBar(){
      const {organic:d,loading,error}=read();
      const info=d?d.market.split(',').slice(0,2).join(', ')+' · Desktop · '+d.day:'Google organic';
      const content=d?summary(d):loading?'Checking Jupiter…':error?'Jupiter unavailable':'No local ranking snapshot';
      const state=d?.update?.state;
      const labels={current:'Next check '+(d?.update?.due||''),checking:'Updating on Jupiter…',limited:'Free quota low',
        unavailable:'Last check failed',paused:'Updates paused'};
      const status=error?(d?'Refresh failed · showing saved results':'Refresh failed'):d?provider(d.source)+' · '+(labels[state]||'Saved snapshot'):'';
      q('.kr-summary').innerHTML='<div><b>'+esc(content)+'</b><span>'+esc(info)+'</span></div>'+
        '<div><small>'+esc(status)+'</small>'+button('refreshResearch',icon('refresh'),'icoBtn','Refresh rankings')+'</div>';
    }
    function findRelated(data){
      // Prefer shared subject words over the market or phrases common to the entire project.
      const ignore=new Set(normal(data?.market||'').split(' '));
      const words=k=>new Set(normal(k.term).split(' ').filter(w=>w.length>=3&&!ignore.has(w)));
      const selected=words(current()),sets=keywords.map(words);
      const scores=new Map([...selected].map(w=>[w,Math.log((sets.length+1)/(sets.filter(s=>s.has(w)).length+1))]));
      return terms.map(({index})=>({index,score:[...sets[index]].reduce((n,w)=>n+(scores.get(w)||0),0)}))
        .filter(r=>r.index!==view.index&&r.score>0).sort((a,b)=>b.score-a.score).slice(0,3);
    }
    function drawDetail(reset){
      if(!list.length){
        sites=[];related=[];
        detail.innerHTML=(trail.length?button('researchBack',icon('back')+'Back','kr-back'):'')+
          '<h3 class="kr-name">No matching keywords</h3>'+
          '<p class="kr-dim">Try a shorter phrase or clear the filters.</p>'+
          button('researchAll','Show all keywords','btn');
        q('.kr-bottom').innerHTML='';
        return;
      }
      const old=detail.scrollTop;
      const {organic:data,info}=read(),word=current(),r=lookup(data,word),c=r?.crossCheck;
      const page=window.studioSeoView.pageFor(word,info);
      const owner=data?hostKey(new URL(data.site).hostname):'';
      const change=comparable(data,r);
      const manual=word.ranks.slice().sort((a,b)=>a.day.localeCompare(b.day)).at(-1);
      const rank=r?.position?'#'+r.position:r?'Outside first '+r.depth:'Unmeasured';
      const blurb=r?.position?'Organic · '+r.depth+' results checked':r?'No domain match':'No city result for this phrase';
      const openLink=(url,label,id)=>'<a href="'+esc(url)+'" data-kr-link="'+id+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+esc(label)+' '+icon('out')+'</a>';
      const from=trail.length?button('researchBack',icon('back')+'Back','kr-back'):'';
      const provisional=c&&r.position!==c.position;
      sites=r?.top||[];
      related=findRelated(data);
      const other=sites.map((site,i)=>{
        const owned=hostKey(site)===owner;
        const n=data.rows.filter(x=>top(x,site)>=0).length;
        return button('compareSite-'+i,'<small>'+(i+1)+'</small><span>'+esc(site)+'</span><em>'+
          (owned?'Your site':n+' '+(n===1?'term':'terms'))+'</em>'+icon('right'),'kr-site'+(owned?' kr-own':''),
          'Compare result '+(i+1)+' · '+site);
      }).join('');
      const probe=c?(c.position===null?'returned '+c.depth+' results without your site':'reported #'+c.position):'';
      const extra=[change===null?'':change>0?'Up '+change:change<0?'Down '+(-change):'Unchanged',
        r?.second?'Second listing #'+r.second:'',manual?'Manual #'+manual.position+' on '+esc(manual.day):''].filter(Boolean);
      const hist=r?.history?.length?'<div class="kr-log"><h3>Earlier checks</h3>'+r.history.slice().reverse().map(o=>
        '<p><time>'+esc(o.day)+'</time><span>'+provider(o.source)+'</span><b>'+(o.position?'#'+o.position:'Outside first '+(o.depth||20))+'</b></p>').join('')+'</div>':'';
      const pivot=view.domain;
      const ahead=pivot?data?.rows.filter(h=>{const i=top(h,pivot);return i>=0&&(!h.position||i+1<h.position);}).length:0;
      detail.innerHTML=from+
        (pivot?'<div class="kr-pivot">'+(domainUrl(pivot)?openLink(domainUrl(pivot),pivot,'domain'):esc(pivot))+
          '<p>'+data.rows.filter(h=>top(h,pivot)>=0).length+' top-five appearances'+(hostKey(pivot)===owner?'':' · Ahead on '+ahead+' searches')+'</p></div>':'')+
        '<h3 class="kr-name">'+esc(word.term)+'</h3>'+
        '<div class="kr-position"><strong>'+rank+'</strong><div><b>'+blurb+'</b><span>'+
        extra.join(' · ')+'</span></div></div>'+
        (provisional?'<p class="kr-verify"><b>Sources differ</b> · '+provider(data.source)+' reported #'+r.position+
          '. '+provider(c.source)+' '+probe+' on the same day. Verify before changing the page.</p>':'')+
        (r?.title?'<p class="kr-caption">Result title · '+esc(r.title)+'</p>':'')+
        (page?'<div class="kr-page"><small>Suggested page</small>'+openLink(page.url,page.path==='/'?'Homepage':page.path,'page')+
          '<span>'+esc(page.caption)+'</span></div>':'')+
        (other?'<h3>Top five <small>Choose a site to compare keywords</small></h3><div class="kr-sites">'+other+'</div>':'')+
        (related.length?'<h3>Related keywords</h3><div class="kr-related">'+related.map(({index},i)=>
          button('relatedTerm-'+i,'<small>'+(i+1)+'</small><span>'+esc(keywords[index].term)+'</span><b>'+
            esc(badge(lookup(data,keywords[index])))+'</b>','kr-site')).join('')+'</div>':'')+hist;
      detail.scrollTop=reset?0:old;
      // Only replace the count on a Drive refresh. Preserve focus, filters and scroll.
      q('.kr-bottom').innerHTML=button('workKeyword','Work on keyword '+icon('arrow'),'btn hot')+
        button('investigate',icon('graph')+'Investigate','btn','Investigate this keyword')+
        button('researchFiles',icon('folder')+'<span class="kr-file-count"></span>','btn','Show project sources')+
        button('researchNote',icon('edit')+'Note','btn','Edit the campaign note')+
        button('researchAngle',icon('light')+'New angle','btn')+
        button('showSeoBaseline','Search Console','btn');
      updateFiles();
    }
    function updateFiles(){
      const label=q('.kr-file-count');
      if(!label)return;
      const count=files?.snapshot?matches(current()).length:0;
      label.textContent=files?.failure?'Drive unavailable':count?count+(files.snapshot.partial?'+':'')+
        ' Drive '+(count===1&&!files.snapshot.partial?'match':'matches'):'Project files';
    }
    function draw(reset=false){
      search.value=view.query;
      sourceBar();filters();fillList(true);drawDetail(reset);
    }
    function jump(fields,saveTrail=true){
      if(saveTrail){
        trail.push(where().view);
        if(trail.length>32)trail.shift();
      }
      view={...view,...fields};warn('');draw(true);
      if(fields.offset!=null)shelf.scrollTop=fields.offset;
    }
    function inspect(index){
      if(!keywords[index])return warn('Choose a tracked keyword number.');
      jump({index,...(!list.some(v=>v.index===index)?{query:'',filter:'all',domain:''}:{})});
      if(matchMedia('(max-width:760px),(max-height:439px)').matches)detail.scrollIntoView({block:'start'});
      detail.focus({preventScroll:true});
    }
    function filter(query){
      view.query=query;search.value=query;warn('');fillList();drawDetail(true);
      shelf.scrollTop=0;
    }
    function act(action,value){
      if(action==='researchBack'){
        if(!trail.length)return false;
        jump(trail.pop(),false);
      }else if(['researchGaps','researchAll','researchReview'].includes(action)){
        const mode={researchGaps:'gaps',researchAll:'all',researchReview:'review'}[action];
        jump({filter:mode,query:'',domain:'',offset:0});
        if(list.length)fillList(true);
      }else if(action==='compareSite'){
        const domain=sites[value];
        if(domain)jump({domain,query:'',filter:'all',offset:0});
        else warn('Choose one of the five results.');
      }else if(action==='relatedTerm'){
        inspect(related[value]?.index);
      }else if(action==='researchFilter'){
        filter(value);
      }else if(action==='inspectKeyword'||action==='selectKeyword'){
        inspect(value);
      }else if(action==='openResearchPage'||action==='visitDomain'){
        const a=detail.querySelector(action==='visitDomain'?'[data-kr-link=domain]':'[data-kr-link=page]');
        if(a){a.focus();a.click();}else warn('Select a page or a site first.');
      }else return false;
      return true;
    }
    search.addEventListener('input',()=>filter(search.value));
    search.addEventListener('keydown',event=>{
      if(event.key==='Enter'){event.preventDefault();if(list.length)inspect(list[0].index);}
    });
    draw(true);
    if(restore)shelf.scrollTop=view.offset;
    return {draw,act,where,updateFiles,get index(){return list.length?view.index:null;}};
  }
  window.studioKeywordResearch={mount,present,summary};
})();
