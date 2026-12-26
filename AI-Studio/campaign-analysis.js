// Pure campaign analysis. The UI and spoken answer use the very same evidence.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./campaign-metrics'));
  else root.studioCampaignAnalysis=factory(root.studioMetrics);
})(typeof window==='undefined'?null:window,function(metrics){
  'use strict';
  const key=s=>String(s||'').normalize('NFKC').toLowerCase().trim();
  const words=s=>key(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(' ').filter(Boolean);
  const host=domain=>key(domain).replace(/^www\./,'');
  function domain(url){
    try{return host(new URL(url).hostname);}catch{return '';}
  }
  const source=id=>id==='serpapi'?'SerpApi':id==='serpclean'?'SerpClean':'Manual';
  const channelNames={video:'Video',youtube:'YouTube',pinterest:'Pinterest',bluesky:'Bluesky',reddit:'Reddit',
    twitch:'Twitch',etsy:'Etsy',website:'Website'};
  const byTerm=(rows,term)=>rows?.find(r=>key(r.term)===key(term));
  const plural=(n,word)=>n+' '+word+(n===1?'':word.endsWith('search')?'es':'s');
  const rankText=hit=>!hit?'No reading':hit.position===null?'Outside first '+hit.depth:'#'+hit.position;
  const normalize=s=>s.length>4&&s.endsWith('s')&&!s.endsWith('ss')?s.slice(0,-1):s;
  const atoms=s=>words(s).map(normalize);
  function topicRows(rows,query){
    if(!query)return rows;
    const exact=rows.filter(r=>key(r.term)===key(query));
    if(exact.length)return exact;
    const terms=atoms(query);
    if(!terms.length)return [];
    const hits=rows.filter(r=>{
      const tokens=atoms(r.term);
      return terms.every(w=>tokens.includes(w));
    });
    // A reviewed destination, never just a shared city or generic homepage, can
    // connect alternate wording to a broad topic. An exact phrase stays exact.
    if(hits.length<2||!hits[0].url||!hits.every(r=>r.url===hits[0].url))return hits;
    const url=hits[0].url;
    if(new URL(url).pathname==='/')return hits;
    return rows.filter(r=>r.url===url).map(r=>hits.includes(r)?r:{...r,related:true});
  }
  function observation(keyword,index,report){
    const term=keyword.term,hit=byTerm(report.organic?.rows,term);
    const log=(keyword.ranks||[]).slice().sort((a,b)=>a.day.localeCompare(b.day));
    const manual=log.at(-1),primary=hit||manual;
    const check=hit?.crossCheck;
    const dispute=!!check&&check.position!==hit.position;
    const prior=hit?hit.history?.at(-1):log.at(-2);
    const comparable=!!prior&&!dispute&&prior.position!=null&&primary.position!=null&&
      (!hit||prior.source===report.organic.source);
    const url=byTerm(report.info?.matches,term)?.url||'';
    return {term,index,hit,manual,primary,prior,dispute,check,url,rank:rankText(primary),
      day:hit?report.organic.day:manual?.day,delta:comparable?prior.position-primary.position:null};
  }
  function rivals(rows,site){
    const aggregate=new Map();
    for(const row of rows){
      const seen=new Set();
      for(const [i,name] of (row.hit?.top||[]).entries()){
        const rival=host(name);
        if(!rival||seen.has(rival)||rival===site||(row.hit.position!=null&&i+1>=row.hit.position))continue;
        seen.add(rival);
        if(!aggregate.has(rival))aggregate.set(rival,{name:rival,places:[],wins:0});
        const rec=aggregate.get(rival);
        rec.places.push({index:row.index,rank:i+1,dispute:row.dispute});
        if(i===0)rec.wins++;
      }
    }
    return [...aggregate.values()].sort((a,b)=>b.places.length-a.places.length||b.wins-a.wins||a.name.localeCompare(b.name));
  }
  function analyze(data,report={},view={}){
    const rows=data.keywords.map((k,i)=>observation(k,i,report));
    const group=topicRows(rows,view.topic);
    const scope=view.index==null?group:group.filter(r=>r.index===view.index);
    const site=domain(report.organic?.site||report.info?.site);
    const measured=scope.filter(r=>r.hit);
    const conflicts=measured.filter(r=>r.dispute);
    const leaders=rivals(measured,site);
    const available=(report.reviews||[]).filter(review=>domain(review.ownUrl)===site&&
      scope.some(row=>row.url===review.ownUrl&&review.terms.some(term=>key(term)===key(row.term))))
      .map(item=>({...item,domain:domain(item.otherUrl)}));
    for(const rival of leaders)rival.label=available.find(r=>r.domain===rival.name)?.otherName||rival.name;
    const selected=leaders.find(r=>r.name===view.rival);
    const reviews=selected?available.filter(r=>r.domain===selected.name):available;
    const candidates=measured.filter(r=>!r.dispute&&r.hit.position!=null&&r.hit.position>3);
    const priority=candidates.sort((a,b)=>a.hit.position-b.hit.position||a.index-b.index)[0];
    const choice=priority||scope.find(r=>!r.dispute&&r.hit?.position==null&&r.hit)||scope.find(r=>!r.dispute)||scope[0];
    const evidence=reviews.find(r=>r.terms.some(s=>key(s)===key(choice?.term)));
    const first=measured.filter(r=>r.hit.position===1&&!r.dispute);
    const top=measured.filter(r=>!r.dispute&&r.hit.position!=null&&r.hit.position<=3);
    const channel=Object.hasOwn(channelNames,view.channel)?view.channel:'';
    const items=(data.tracking||[]).map((item,index)=>({...item,index,...metrics.summarize(item)})).filter(item=>
      scope.some(r=>r.term===item.term)&&(!channel||channel===item.channel||(channel==='video'&&item.channel==='youtube')));
    const changes=scope.filter(row=>row.delta!==null);
    const outstanding=scope.filter(row=>!row.hit);
    const videos=scope.flatMap(row=>data.keywords[row.index].angles.map(a=>a.assets?.video).filter(Boolean));
    const awaiting=!measured.length&&report.loading;
    let ranks='';
    if(!scope.length)ranks='No tracked keyword matches this topic. Try a shorter phrase or choose another keyword.';
    else if(awaiting)ranks='Checking the latest saved results for this campaign…';
    else if(!measured.length){
      const recorded=scope.filter(r=>r.manual);
      ranks=(recorded.length?plural(recorded.length,'manual reading')+'. ':'')+
        'No verified local organic results are available for '+(scope.length===1?'this keyword.':'these keywords.');
      if(report.marketMismatch)ranks+=' The reviewed search market differs from the selected campaign. Check the city and state.';
    }else if(scope.length===1){
      const row=scope[0];
      ranks=source(report.organic.source)+' recorded '+row.rank+' for “'+row.term+'”.';
    }else{
      ranks=top.length+' of '+measured.length+' measured searches reached the top three.'+
        (first.length?' '+(first.length===1?'One':first.length)+' ranked first.':'');
      if(outstanding.length)ranks+=' '+outstanding.length+' still unmeasured.';
    }
    if(conflicts.length){
      const c=conflicts[0],other=c.check;
      ranks+=' '+(scope.length>1?'Keyword '+(c.index+1)+' needs verification. '+source(report.organic.source)+' recorded '+c.rank+'. ':'')+
        source(other.source)+(other.position===null?' missed the site in its first '+other.depth+' results.':' recorded #'+other.position+'.');
      if(conflicts.length>1)ranks+=' '+(conflicts.length-1)+' more need verification.';
    }
    const firstPlace=leaders[0],tied=leaders.filter(c=>c.places.length===firstPlace?.places.length);
    const competitors=firstPlace?
      tied.slice(0,2).map(s=>s.label).join(' and ')+(tied.length>2?' and '+(tied.length-2)+' more':'')+
        (tied.length>1?' each appeared ahead on ':' appeared ahead on ')+firstPlace.places.length+' of '+plural(measured.length,'search')+
        (conflicts.length?' in the primary check.':'.'):
      measured.length?'No other site appeared ahead in the recorded top results.':'A local result with competing domains is needed to compare sites.';
    const gaps=evidence?evidence.difference:reviews.length?reviews[0].difference:
      'No reviewed page comparison for this selection. Rankings alone cannot explain a content gap.';
    const steps=[];
    if(conflicts.length)steps.push('Recheck '+conflicts.map(c=>'keyword '+(c.index+1)).join(', ')+' in the same market and device before acting on the discrepancy.');
    if(priority)steps.push('Focus on “'+priority.term+'”. At '+priority.rank+', it is the closest result outside the top three without a conflict.');
    else if(!measured.length&&scope.length)steps.push('Collect a comparable organic result for “'+choice.term+'” before judging progress.');
    else if(measured.some(r=>r.hit.position===null&&!r.dispute))steps.push('Verify which page targets the missing search and whether it is indexed.');
    else if(!conflicts.length&&top.length)steps.push('Keep the current page as a baseline. Check visits and responses before changing a top-three result.');
    if(evidence)steps.push(evidence.next);
    if(first.length&&scope.length>1)steps.push('Protect the #1 result for “'+first[0].term+'”. Change one thing at a time and compare the next reading.');
    const actions=steps.slice(0,3).join(' ');
    const moves=changes.filter(r=>r.delta);
    const movement=changes.length?moves.length?
      moves.filter(r=>r.delta>0).length+' moved up and '+moves.filter(r=>r.delta<0).length+' moved down across '+plural(changes.length,'comparable search')+'.':
      'Positions held steady across '+plural(changes.length,'comparable search')+'.':
      'We need two comparable readings. Changes of provider and disputed positions are excluded from trends.';
    const proof=measured.length?'We check tracked phrases in Google’s desktop organic results for '+
      (data.market||report.organic.market||'the campaign market')+
      '. '+source(report.organic.source)+' supplied the domain positions on '+report.organic.day+'. We exclude ads and Maps. '+
      'Drive matches count project file titles. Search volume is unknown. '+
      (conflicts.length?'The sources disagree on '+plural(conflicts.length,'search')+'. Compare the two result lists below. ':'')+
      'A domain result does not identify the exact page that ranked.':'Only saved project evidence is available for this selection.';
    let performance='';
    const channelLabel=channel==='video'?'video':channel==='website'?'website':channelNames[channel];
    if(!items.length){
      performance='No '+(channel?channelLabel+' ':'')+'measurements are linked to '+(view.topic||view.index!=null?'this selection.':'this campaign.');
      if((!channel||['video','youtube'].includes(channel))&&videos.length)
        performance+=' I found '+plural(videos.length,'video plan')+' here. Publication is unverified.';
      performance+=['video','youtube'].includes(channel)?' Link a public video to check its counts.':' Link a public item and record its first reading.';
    }else{
      const paired=items.filter(v=>v.previous&&Object.values(v.delta).some(n=>n!==null));
      performance=plural(items.length,'linked item')+'. '+(paired.length?paired.length+' with comparable manual readings.':
        items.some(v=>v.latest)?'Record a second dated reading to see change.':'No manual campaign history yet.');
      if(paired.length){
        // Compare like with like. A view on one platform is never a conversion
        // on another, and different measurement windows cannot pick a winner.
        const periods=new Map();
        for(const item of paired){
          const k=[item.channel,item.previous.day,item.latest.day].join('|');
          if(!periods.has(k))periods.set(k,[]);
          periods.get(k).push(item);
        }
        const ordered=[...periods.values()].sort((a,b)=>b.length-a.length||b[0].latest.day.localeCompare(a[0].latest.day));
        const set=ordered[0],keys=['responses','clicks','views'];
        const metric=keys.find(k=>set.length>1&&set.every(v=>v.delta[k]!==null))||
          keys.find(k=>set[0].delta[k]!==null);
        const canCompare=set.length>1&&set.every(v=>v.delta[metric]!==null);
        const first=canCompare?set.slice().sort((a,b)=>b.delta[metric]-a.delta[metric])[0]:set[0];
        const diff=first.delta[metric];
        const label=channelNames[first.channel];
        const window=first.previous.day+' to '+first.latest.day;
        performance+=' “'+first.title+'” '+(diff?'had '+Math.abs(diff).toLocaleString('en-US')+(diff>0?' more ':' fewer '):'had no change in ')+metric+' from '+window+'.';
        if(diff>0&&canCompare&&set.filter(v=>v.delta[metric]===diff).length===1)
          performance+=' That was the largest increase among '+plural(set.length,label+' item')+' measured in that period.';
        else if(paired.length>1&&!canCompare)performance+=' The readings do not support a like-for-like comparison.';
        if(first.delta.views>0&&first.delta.clicks===0)
          performance+=' Views rose without more clicks. Test the link placement before increasing distribution.';
        else if(first.delta.clicks>0&&first.delta.responses===0)
          performance+=' Clicks rose without additional responses. Review what happens after the click.';
      }
    }
    if(!channel&&measured.length){
      const strength=first.length?'“'+first[0].term+'” ranked first. ':
        top.length?plural(top.length,'search')+' in the top three. ':'';
      performance=source(report.organic.source)+' on '+report.organic.day+' · '+strength+
        'Search positions alone cannot show visits or conversions. '+performance;
    }
    const overview=[ranks,measured.length&&competitors,reviews.length&&gaps].filter(Boolean).join(' ');
    const summaries={overview,ranks,competitors,gaps,actions,proof,changes:movement,performance};
    const placements=scope.length>1&&scope.length<=5?scope.filter(r=>r.hit&&!r.dispute).map(r=>r.term+' was '+r.rank+'.').join(' '):'';
    const answer=!scope.length?ranks:summaries[view.focus]||overview;
    return {group,scope,site,measured,leaders,selected,reviews,first,top,priority,choice,evidence,conflicts,steps,items,channel,videos,
      summaries,answer,placements};
  }
  return {analyze,source,rankText,channelNames};
});
