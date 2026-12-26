// Build an editable, private experiment from the active campaign's saved observations.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./campaign-analysis'));
  else root.studioRankPlan=factory(root.studioCampaignAnalysis);
})(typeof window==='undefined'?null:window,function(analysis){
  'use strict';
  const {analyze,source}=analysis;
  const words=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    .replace(/\beighteen\b/g,'18').replace(/\bwheelers\b/g,'wheeler');
  const eligible=r=>r.hit?.position>3&&!r.dispute;
  function select(data,report,{index,query,stored=[]}={}){
    const all=analyze(data,report);
    if(query){
      const name=words(query);
      const same=all.scope.filter(r=>words(r.term)===name);
      const matches=same.length?same:all.scope.filter(r=>(' '+words(r.term)+' ').includes(' '+name+' '));
      if(matches.length!==1)return {error:matches.length?'Several keywords match. Select one in the tracker first.':
        'That keyword is not tracked here. Select a keyword in this campaign.'};
      index=matches[0].index;
    }
    if(index!=null)return all.scope[index]?{index}:{error:'Select a keyword in this campaign.'};
    // No explicit focus. Prefer work already started. Never use list order to break a tie.
    const existing=all.scope.filter(r=>data.keywords[r.index].rankPlan||stored.includes(r.term));
    if(existing.length===1)return {index:existing[0].index};
    if(existing.length>1)return {error:'Select the keyword for the plan you want to open.'};
    if(!all.priority)return {error:'Select a keyword with a verified organic position outside the top three.'};
    const peers=all.scope.filter(r=>eligible(r)&&r.hit.position===all.priority.hit.position);
    const reviewed=peers.filter(r=>all.reviews.some(v=>v.ownUrl===r.url&&v.terms.some(t=>words(t)===words(r.term))));
    const matches=reviewed.length?reviewed:peers;
    return matches.length===1?{index:matches[0].index}:
      {error:'Several keywords are equally close. Select one in the tracker, then ask again.'};
  }
  function build(data,report,index,start,rival){
    const a=analyze(data,report,{index,rival}), r=a.choice;
    if(report.marketMismatch)return {error:'Check the campaign market before building a ranking plan.'};
    if(!r?.hit||r.hit.position==null)return {error:'This keyword needs a measured organic rank. Check the rankings first.'};
    if(r.dispute)return {error:'The sources disagree for this keyword. Verify the position before planning.'};
    if(!eligible(r))return {error:'This keyword is already in the top three. Choose a keyword outside the top three.'};
    const {day,source:id}=report.organic;
    const date=offset=>{
      const d=new Date(start+'T12:00:00Z');
      d.setUTCDate(d.getUTCDate()+offset);
      return d.toISOString().slice(0,10);
    };
    const top=a.leaders.slice().sort((x,y)=>x.places[0].rank-y.places[0].rank).slice(0,3);
    const ahead=top.map(c=>'#'+c.places[0].rank+' '+c.label).join(', ');
    const evidence=a.evidence;
    const peer=r.url&&analyze(data,report).first.find(t=>t.url===r.url);
    const step=(offset,title,detail)=>({title,detail,day:date(offset),done:false});
    const page=r.url?' The project points to '+new URL(r.url).pathname.slice(0,180)+'. Verify which URL actually appeared.':' Record the exact URL that appeared.';
    const test=evidence?evidence.next:'Draft one clearer heading and a short answer for the question the comparison uncovered. Keep other elements unchanged.';
    const guard=peer?' Watch “'+peer.term+'” on the same target page. It started at #1.':' Check related searches for losses.';
    return {plan:{source:id,observed:day,position:r.hit.position,steps:[
      step(0,'Confirm the ranking page',source(id)+' recorded '+r.rank+' in '+(data.market||report.organic.market||'the campaign market')+' on desktop.'+page+' Keep a copy of the current page. Note visits and qualified inquiries if available.'),
      step(1,'Compare the top three',(ahead?'Recorded ahead '+ahead+'. ':'Check the first three organic pages. ')+
        (evidence?evidence.difference:'Compare the answer, local detail and supporting evidence a reader finds on each page. Record one useful difference.')),
      step(2,'Draft one improvement',test+' Keep the original wording for comparison.'),
      step(3,'Review the change','Verify the facts and get subject-matter and owner approval before any site edit. Record the URL and actual change date if approved. This plan never publishes.'+guard),
      step(10,'Check the first result','Seven days after the change, check the same phrase, market and device. Compare with '+source(id)+' at '+r.rank+' on '+day+' only if the provider matches. Start a separate baseline for a new provider.'),
      step(17,'Verify the top three','Aim for #3 or better on two consecutive comparable weekly checks. Compare visits and qualified inquiries separately. If the result stalls, review internal links to the page before testing another change.'+guard)
    ]}};
  }
  return {select,build};
});
