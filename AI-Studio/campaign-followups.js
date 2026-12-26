// Small, deterministic, local-only classifier for questions within an open inquiry.
// The examples are synthetic; output is a suggested focus, never an action.
(function(scope,factory){
  const classify=factory();
  if(typeof module==='object'&&module.exports)module.exports=classify;
  if(scope)scope.studioFollowupFocus=classify;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const examples={
    competitors:[
      'who is ahead of us in search','which competitors outrank our site','who is ranking above our page',
      'who are our closest competitors','which sites are beating us','who shows up before us',
      'which businesses are winning those searches','who else appears higher in results',
      'which rivals are ahead of our campaign','who is performing better than us',
      'who is showing up above us','which websites appear above our results','who is outpacing our site'],
    gaps:[
      'where can we improve our campaign','what opportunities are we missing','what are the gaps in our content',
      'what do their pages include that ours lacks','what topics are missing from our site',
      'what do competitors cover that we do not','where is our content weaker than theirs',
      'how can our pages be more complete','what are they doing that we are not',
      'what could be improved on our website','is there room to improve our site',
      'what content are we lacking on our site','what are the weak spots in our content'],
    changes:[
      'how has our ranking changed','did our search position move','what changed since the last check',
      'has our visibility increased or decreased','are we moving up or down in rankings',
      'is our position different from before','how much did our rank shift',
      'what has changed for our campaign recently','have our results moved over time','did our standing improve',
      'has our position shifted since before','did our organic position change since last month','are our results rising or falling'],
    proof:[
      'what evidence supports those findings','which sources support that conclusion','show me the supporting evidence',
      'how do we know that is true','where did those numbers come from','what is the basis for this finding',
      'what proof is there for those claims','which sources did you use for that','what have we already done',
      'what activity have we completed so far','what evidence supports that claim'],
    actions:[
      'what should we do next','which steps should we take','what is the next action for us',
      'how should we proceed from here','what would you recommend we do','what should our next steps be',
      'what can we prioritize next','which improvements should we tackle first',
      'what is the best next step','how do we address these findings'],
    ranks:[
      'where do we rank in search','what is our current search position','where does our site appear in results',
      'how high is our page ranking','what are our current organic positions','how are we ranking right now',
      'which position does our page hold','where is our website placed in search',
      'what position are we in','how well does our site rank','where does our site currently rank in results',
      'how visible is our site in organic search']
  };
  const stop=new Set('a an the in of to for on at is are was were do does did can could would should have has had that this these those what where how which who why me you please our we us it its they them their theirs ours'.split(' '));
  function tokens(text){return text.toLowerCase().replace(/[’]/g,"'").replace(/\bwhat's\b/g,'what is').replace(/\bwe're\b/g,'we are').replace(/\bdoesn't\b/g,'does not').replace(/\bwe've\b/g,'we have').match(/[a-z0-9]+/g)||[];}
  function features(text){
    const words=tokens(text).filter(w=>!stop.has(w));
    const f=new Set(words.map(w=>'w:'+w));
    for(let i=0;i<words.length-1;i++)f.add('b:'+words[i]+' '+words[i+1]);
    return f;
  }
  const rows=Object.entries(examples).flatMap(([label,items])=>items.map(text=>({label,f:features(text)})));
  const frequency=new Map();for(const row of rows)for(const x of row.f)frequency.set(x,(frequency.get(x)||0)+1);
  const weight=x=>Math.log((rows.length+1)/((frequency.get(x)||0)+1))+1;
  function score(a,b){
    let dot=0,na=0,nb=0;
    for(const x of a){const w=weight(x);na+=w*w;if(b.has(x))dot+=w*w;}
    for(const x of b){const w=weight(x);nb+=w*w;}
    return na&&nb?dot/Math.sqrt(na*nb):0;
  }
  return function(text){
    if(typeof text!=='string'||text.length>280||/[\r\n\0]/.test(text))return null;
    const q=text.trim();if(!q||!/[a-z]/i.test(q))return null;
    if(/\b(?:publish|post|upload|send|email|delete|remove|share|buy|purchase|spend|launch|deploy|subscribe|save|update|edit|write|create|schedule|message|call)\b/i.test(q))return null;
    if(/\b(?:and then|after that|followed by)\b/i.test(q))return null;
    if(!/^(?:(?:hey|okay|ok|well|please)[, ]+)*(?:who|what|where|which|how|has|have|did|does|is|are|can|could)\b/i.test(q))return null;
    // Explicit unfamiliar proper names in the middle can refer to another client.
    if(/\b[A-Z][a-z]{2,}(?:'s)?\b/.test(q.replace(/^(?:(?:Hey|Okay|Ok|Well|Please)[, ]+)*(?:Who|What|Where|Which|How|Has|Have|Did|Does|Is|Are|Can|Could)\b/,'')))return null;
    const lower=q.toLowerCase().replace(/[’]/g,"'");
    if(!/\b(?:we|us|our|ours|they|them|their|theirs|our\s+site|this|that|those|evidence|sources|proof|findings|results|ranking|rank|position|competitors|search)\b/.test(lower))return null;
    const namedSubject=/\b(?:where|what|how) (?:does|is|did|has) ([a-z]+) (?:do|rank|ranking|perform|doing)\b/.exec(lower);
    if(namedSubject&&!['we','our','they','their','it','he','she'].includes(namedSubject[1]))return null;
    const target=/\b(?:beating|outranking|outrank|ahead of)\s+([a-z]+)\b/.exec(lower);
    if(target&&!['us','our','me','them','him','her','the','this','that'].includes(target[1]))return null;
    const f=features(q), scores={};
    for(const row of rows)scores[row.label]=Math.max(scores[row.label]||0,score(f,row.f));
    const ordered=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
    if(!ordered.length||ordered[0][1]<.25||ordered[0][1]-(ordered[1]?.[1]||0)<.04)return null;
    // A person/site-identity question is not a position value.
    if(/^who\b/.test(lower) && ordered[0][0]==='ranks')return null;
    return ordered[0][0];
  };
});
