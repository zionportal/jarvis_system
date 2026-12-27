// Read-only routing. The optional paraphrase matcher can only select an evidence view.
(function(scope,factory){
  const parse=factory(scope?scope.studioFollowupFocus:require('./campaign-followups'));
  if(typeof module==='object'&&module.exports)module.exports=parse;
  if(scope)scope.studioInquiryIntent=parse;
})(typeof window==='undefined'?null:window,function(classify){
  'use strict';
  const channels={video:'video',videos:'video',youtube:'youtube',pinterest:'pinterest',bluesky:'bluesky',
    reddit:'reddit',twitch:'twitch',etsy:'etsy',website:'website'};
  function movementIntent(ask){
    if(/^(?:show|open|check|review|view)(?: me)? (?:our |the |my )?(?:keyword (?:ranking )?|rank(?:ing)? )(?:movement|changes)(?: and what should we tackle next)?$/.test(ask))
      return 'movementAll';
    if(/^(?:(?:tell|show) me )?(?:which|what) (?:our |the )?(?:keywords?|search terms?) should (?:we|i) (?:tackle|work on|focus on) next$/.test(ask))
      return 'movementNext';
    const move=/^(?:(?:tell|show) me )?(?:which|what) (?:of our |our |the )?(?:keywords?|search terms?) (?:have |has )?(?:moved|went|are moving)(?: (up or down|up and down|down or up|up|down))?(?: and what (?:should we|we should) tackle next)?$/.exec(ask);
    if(move)return move[1]==='up'?'movementUp':move[1]==='down'?'movementDown':'movementAll';
    return null;
  }
  function parse(phrase,context){
    if(!context || context.active!==true || !['','research','inquiry','performance','seo','discovery','movement',undefined,null].includes(context.editor) ||
      (context.editor==='discovery'&&context.discovery!==true&&context.movement!==true) ||
      (context.editor==='movement'&&context.movement!==true) ||
      typeof phrase!=='string' || !phrase.trim() || phrase.length>1200 || /[\r\n\0]/.test(phrase))return null;
    let text=phrase.trim().replace(/\s+/g,' ').replace(/[’]/g,"'");
    const assistant=typeof context.assistantName==='string'?context.assistantName.trim():'Ava';
    // Addressing a supplied assistant is optional and never interpreted as a topic.
    if(assistant && assistant.length<=60){
      const safe=assistant.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      text=text.replace(new RegExp('^(?:(?:hey|hi|okay|ok|well)[,.!? ]+)?'+safe+'[,.!? ]+','i'),'');
    }
    text=text.replace(/^(?:(?:okay|ok|well|um|uh)[,.! ]+)+/i,'')
      .replace(/^(?:(?:can|could|would|will) you |please )/i,'').trim();
    // Compound external actions must never be partially handled.
    if(/\b(?:publish|post|upload|send|email|save|delete|remove|edit|change my|change the|archive|erase|subscribe|buy|spend|share|dispatch|launch|deploy|purchase)\b/i.test(text))return null;
    // Parse the question separately so dictation pauses do not strip punctuation from a place.
    const request=text.replace(/[.!?,]+$/,'').replace(/,? please$/i,'').trim();
    const place=/[,.!? ]+(?:in|for|around|near)[,.!? ]+(.+)$/i.exec(request);
    const ask=(place?request.slice(0,place.index):request).toLowerCase().replace(/[,.!? ]+/g,' ').trim()
      .replace(/^(?:please |so )+/,'').replace(/\bkey word(s?)\b/g,'keyword$1');
    // A movement view compares only the open campaign. Never discard an explicit scope.
    const movement=movementIntent(ask);
    if(movement)return place||context.editor==='performance'?null:{action:movement};
    const question=/^(?:(?:tell|show) me )?(?:what|which) (?:local )?(?:keywords?|search terms?) (.+)$/.exec(ask);
    const priorities=/^(?:which keyword opportunities should we go after first|prioriti[sz]e (?:our |the )?keyword opportunities)$/.test(ask) ||
      /^show(?: me)? (?:our |the )?keyword (?:priorities|demand and rankings)$/.test(ask) ||
      /^compare (?:our |the |those )?(?:(?:ten|10) )?keyword opportunities$/.test(ask) ||
      /^(?:let's |let us )?(?:compare|rank|prioriti[sz]e|review) (?:the|these|those|our) (?:ten|10) opportunities$/.test(ask);
    if(priorities || question&&/^(?:(?:are we|am i|we're|we are) missing(?: out on)?|are we not tracking|aren't we tracking|are missing)$/.test(question[1]) ||
       /^(?:find|discover|show|identify|check)(?: me)? (?:our |the )?(?:missing keywords|keyword gaps|untracked keywords|new keyword opportunities)$/.test(ask)){
      if(context.editor==='performance'||(context.editor==='seo'&&!place&&/^show (?:me )?(?:the )?missing keywords$/.test(ask)))return null;
      if(!place)return {action:'discoverKeywords'};
      // Local dictation sometimes ends a question between a city and its state.
      const value=place[1].replace(/[!?]+(?= )/g,',');
      if(value.length>160||!/^[\p{L}\p{N}][\p{L}\p{M}\p{N}'., -]*$/u.test(value)||
        /\b(?:and|then|also|or(?= )|inbox|password|account|calendar|open|show|track|add|create|write|schedule|message|update|run|switch)\b/i.test(value))return null;
      return {action:'discoverKeywords',value};
    }
    // Discovery controls use the exact command grammar. The inquiry classifier cannot override them.
    if(context.movement===true||context.discovery===true||context.editor==='seo'||(question&&/\b(?:missing|tracking)\b/.test(question[1])))return null;
    text=text.replace(/\b(blue sky|you tube)\b/gi,s=>s.replace(' ',''));
    const lower=text.toLowerCase();
    if(/^(?:show|open|view|check) (?:the |my )?(?:rankings|opportunities|sources|links)[.!?]*$/i.test(lower))return null;
    // Any explicit named subject must match this project's title or first name.
    const folder=typeof context.folderName==='string'?context.folderName.trim().toLowerCase():'';
    const allowed=folder?new Set([folder,folder.split(/\s+/)[0]]):new Set();
    if(folder)allowed.add(folder.split(/\s+/).slice(0,2).join(' '));
    // Resolve an explicit goal before the inquiry paraphrase matcher can choose a different view.
    const build=/^(?:please )?(?:go ahead and )?(?:build|make|create|draft|give|put together)(?: me| us)? (?:a |the )?/i.exec(text);
    if(build&&/\btop[ -]?(?:3|three)\b/i.test(text)){
      if(context.editor==='performance')return null;
      const request=text.slice(build[0].length).replace(/[.!?]+$/,'').replace(/,? please$/i,'').trim();
      const plan=/^(?:plan to (?:get|move|bring) (?:(.{1,80}?) )?(?:into|in to|in|to) (?:the )?top[ -]?(?:3|three)|top[ -]?(?:3|three) plan)(?: for (.{1,160}))?$/i.exec(request);
      if(!plan)return null;
      const target=plan[1]?.toLowerCase();
      if(target&&!allowed.has(target)&&!['us','him','her','them','me','it','this site','our site','the site'].includes(target))return null;
      const keyword=plan[2];
      if(keyword&&(/\b(?:and|then|also|or|inbox|password|account|calendar)\b|[;!?]/i.test(keyword)||!/[\p{L}\p{N}]/u.test(keyword)))return null;
      return keyword?{action:'buildRankPlan',value:keyword}:{action:'buildRankPlan'};
    }
    const subject=/(?:\bwhere\s+(?:(?:is|does|are|do)\s+)?|\bhow\s+(?:is|are)\s+|\bdoes\s+)([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3}?)\s+(?:is\s+)?(?:actually\s+)?(?:ranking|rank|doing)\b/i.exec(text)
      || /\b(?:how (?:is|are)|what (?:does|do)|show(?: me)?)\s+([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,2}?)'s\s+(?:videos?|youtube|pinterest|bluesky|reddit|twitch|etsy|website)\b/i.exec(text)
      || /\bwho(?:'s| is| are) (?:beating|outranking|ahead of) ([a-z][a-z'-]*(?: [a-z][a-z'-]*){0,2}?)(?=[?!.,]|$| and | on | for )/i.exec(text);
    const normalize=s=>s.toLowerCase().replace(/\band\b/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const names=r=>[r.name,r.label].filter(Boolean).map(normalize).filter(Boolean);
    if(subject){
      const who=subject[1].toLowerCase().trim().replace(/'s (?:videos?|youtube|pinterest|bluesky|reddit|twitch|etsy|website)$/,'');
      const rival=context.editor==='inquiry'&&context.competitors?.some(r=>names(r).includes(normalize(who)))&&/^how /i.test(text);
      if(!rival&&!['we','our','i','him','them','us','me','he','she','they','it','his','her','their','the site','the website','the campaign','videos','my videos','our videos'].includes(who)&&!Object.hasOwn(channels,who)&&!/^(?:his|her|their|our|the) (?:videos?|youtube|pinterest|bluesky|reddit|twitch|etsy|website)$/.test(who)&&!allowed.has(who))return null;
    }
    const intent=(focus,topic='',channel)=>({action:'investigate',value:{topic,focus,...(channel?{channel}:{})}});
    if(/^(?:exactly )?how (?:(?:are (?:we|you)|is ava) doing|do (?:we|you) do) (?:our |the |this )?keyword research[?.!]*$/.test(lower))
      return intent('proof');
    let m=/\b(?:go|going|goes|go down|dive|dig|head|look)\s+(?:down\s+)?(?:the |this |that )?(.{1,160}?)\s+rabbit\s*hole\b/i.exec(text);
    if(m){
      const topic=m[1].replace(/^(?:about|on|into)\s+/i,'').trim().replace(/[,.;:!?]+$/,'');
      if(/^(?:the|this|that)$/i.test(topic))return (context.inquiry || ['inquiry','performance'].includes(context.editor))?intent('overview'):null;
      if(!topic || /\b(?:email|inbox|password|account|calendar)\b/i.test(topic))return null;
      return intent('overview',topic);
    }
    const continuation=!!context.inquiry || ['inquiry','performance'].includes(context.editor);
    if(continuation && /^(?:let's |let us )?(?:go|dive) down (?:the |this |that )?rabbit hole[.!?]*$/i.test(text))return intent('overview');
    const clean=lower.replace(/[?!.,;:]+$/,'').replace(/^(?:so|and|then)[ ,]+/,'').trim();
    if(continuation&&context.competitors?.length&&
        /^(?:what|how|why|compare|show|open|tell me|take a look|look at|break down|review)\b/.test(clean)){
      const question=' '+normalize(clean)+' ';
      const selected=context.competitors.filter(r=>names(r).some(n=>question.includes(' '+n+' ')));
      if(selected.length===1){
        const focus=/\b(?:different|better|differently|missing|page|doing|content)\b/.test(clean)?'gaps':'competitors';
        return {action:'investigate',value:{focus,topic:'',rival:selected[0].name}};
      }
    }
    if(subject&&/\bwho(?:'s| is| are) (?:beating|outranking|ahead of)\b/.test(clean)){
      if(/\bwhere\b.*\brank(?:ing)?\b|\bwhat\b.*\bdoing\b/.test(clean))return intent('overview');
      if(allowed.has(subject[1].toLowerCase()))return intent('competitors');
    }
    const rankFor=/^(?:find out |show me )?where (?:is |does |are |do )?.{1,45}? (?:is )?(?:actually )?rank(?:ing)? for (.{1,160})$/.exec(clean);
    if(rankFor&&subject&&(context.editor==='inquiry'||context.board&&allowed.has(subject[1].toLowerCase())))return intent('ranks',rankFor[1]);
    if(/^(?:open|show|start|resume)(?: me)? (?:the |a |my )?(?:investigation|campaign analysis|research brief)$/.test(clean))return intent('overview');
    if(/^(?:show|open|review|check)(?: me)? (?:our |the )?(?:performance|campaign metrics|video and social metrics|channel metrics)$/.test(clean))return intent('performance');
    const drill=/^(?:(?:let's|let us) )?(?:dig (?:deeper )?into|investigate|go deeper (?:on|into)|(?:now )?what about) (.{1,160})$/.exec(clean);
    if(drill&&!/\b(?:account|email|password|inbox|calendar|channel|videos?|metrics|pinterest|reddit|bluesky|youtube|twitch|etsy|website)\b/.test(drill[1]))
      return intent('overview',drill[1].replace(/^(?:the |that )/,''));
    if(continuation&&/^(?:why (?:is|are) (?:he|she|it|they|we|the results|the rankings) (?:behind|ahead|winning|losing|different|disputed)|why do (?:they|the sources|the results) disagree|(?:show|explain) (?:me )?(?:the )?(?:conflict|discrepancy)|how do you know|where did (?:that|this) come from)$/.test(clean))return intent('proof');
    const channelMatch=/\b(youtube|pinterest|bluesky|reddit|twitch|etsy|website|videos?)\b/i.exec(clean);
    if(channelMatch&&/^(?:how about|what about|and) (?:our |his |her |the )?(?:videos?|youtube|pinterest|bluesky|reddit|twitch|etsy|website)$/.test(clean))
      return intent('performance','',channels[channelMatch[1]]);
    if(channelMatch&&context.editor==='inquiry'&&/^(?:refresh|check|update) (?:the |my )?(?:youtube|video) (?:counts|stats|readings|metrics|data)$/.test(clean))return null;
    if(channelMatch && /^(?:how (?:is|are)|what(?:'s| is| are| does| do)|show(?: me)?|check|review|how(?:'s| do))\b/.test(clean) &&
       /\b(?:doing|performing|performance|metrics|views|results|working|look|numbers|changed|clicks|responses|comments|doing well|stats)\b/.test(clean))
      return intent('performance','',channels[channelMatch[1].toLowerCase()]);
    if(/^(?:how (?:is|are) (?:the |our |this )?campaign (?:doing|performing)|how (?:is|are) (?:we|it) doing|what(?:'s| is) working|what is performing well|what(?:'s| is) working (?:and |versus )?what(?:'s| is) not|how (?:are|do) (?:our|the) (?:channels|platforms|posts|links) (?:compare|performing|doing))$/.test(clean))
      return continuation?intent('performance'):null;
    if(/^(?:show|explain|provide|what are)(?: me)? (?:your |the )?(?:sources|evidence|proof|citations)$/.test(clean))
      return continuation?intent('proof'):null;
    if(/^(?:who(?:'s| is| are) (?:beating|outranking|ahead of) (?:us|him|her|them|me)|who are (?:our|the) competitors|which competitors are ahead|who(?: is|'s) winning|who ranks (?:above|ahead of) (?:us|him|her|them)|show(?: me)? (?:the |our )?competitors)$/.test(clean))
      return continuation?intent('competitors'):null;
    if(/^(?:what (?:are|is) (?:we|i|the campaign) missing|what(?:'s| is) missing|what (?:are|is) (?:they|competitors) doing that (?:we(?:'re| are) not|we do not|we aren't|we don't)(?: doing)?|how are they beating (?:us|him|her)|what (?:are they|is the competition) doing (?:differently|better)|(?:compare|show)(?: me)? (?:their |the |our )?(?:content |page )?(?:gaps|differences|pages))$/.test(clean))
      return continuation?intent('gaps'):null;
    if(/^(?:what should (?:we|i) do next|what (?:are|is) (?:our|the) next steps|what can (?:we|i) do next|what do you recommend|what do you think (?:we|i) should (?:probably )?(?:do(?: next)?|be doing)|what(?:'s| is) next|what should (?:we|i) (?:try|change|focus on)(?: next)?|show(?: me)? (?:a |the )?(?:next steps|recommendations))$/.test(clean))
      return continuation?intent('actions'):null;
    if(/^(?:what (?:are|is) (?:we|i|the campaign) already doing|what have (?:we|i) already done|what(?:'s| is) already being done)$/.test(clean))
      return continuation?intent('proof'):null;
    if(/^(?:what(?:'s| has| is) changed|what changed|what is different|show(?: me)? (?:the |our )?(?:trends|changes|progress)|what changed since (?:last time|then))$/.test(clean))
      return continuation?intent('changes'):null;
    if(/^(?:where (?:are|do) (?:we|i) (?:actually )?rank(?:ing)?|where (?:is|does) (?:he|she|it|the site|the website) (?:actually )?rank(?:ing)?|where (?:is|does) [a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3} (?:actually )?rank(?:ing)?)$/.test(clean))
      return intent('ranks');
    if(context.editor==='inquiry'&&classify&&!channelMatch&&!/\b(?:project|client|calendar|other account|another campaign|outside|inbox|password|files?)\b/i.test(text)){
      const focus=classify(text);
      if(['competitors','gaps','changes','proof','actions','ranks'].includes(focus))return intent(focus);
    }
    return null;
  }
  return parse;
});
