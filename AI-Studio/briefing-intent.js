// Read-only briefing commands. Only the caller's authorized folder titles
// participate in matching. The caller decides what to do with multiple hits.
(function(scope){
  'use strict';
  const clean=s=>s.normalize('NFKC').trim().replace(/\s+/gu,' ');
  const literal=s=>clean(s).toLowerCase().replace(/[’‘ʼ]/gu,"'");
  const tokens=s=>literal(s).replace(/'s(?![\p{L}\p{M}\p{N}])/gu,'').replace(/'/g,'')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
  const unsafe=s=>typeof s!=='string'||/[\p{C}\p{Zl}\p{Zp}]/u.test(s);

  function resolve(folders,query){
    if(!Array.isArray(folders)||unsafe(query)||query.length>160)return [];
    const key=tokens(query);
    if(!key)return [];
    const available=folders.filter(f=>!unsafe(f?.title));
    const name=literal(query);
    const exact=available.filter(f=>literal(f.title)===name);
    if(exact.length)return exact;
    const whole=available.filter(f=>tokens(f.title)===key);
    if(whole.length)return whole;
    return available.filter(f=>(' '+tokens(f.title)+' ').includes(' '+key+' '));
  }

  function assistantNames(context){
    const active=context?.assistantName??scope?.desktopVoice?.assistantName;
    const names=['Ava'];
    if(!unsafe(active)&&active.length<=60&&active.trim())names.push(clean(active));
    return names;
  }

  function parse(text,context){
    if(unsafe(text)||text.length>320)return null;
    let request=clean(text).replace(/[.!?,]+$/,'').replace(/,? please$/i,'').trim();
    const names=assistantNames(context);
    request=request.replace(/^(?:hey|hi|okay|ok|good morning)[,.!? ]+/i,'');
    for(const name of names){
      if(literal(request.slice(0,name.length))===literal(name)&&/^[,.!? ]/.test(request.slice(name.length))){
        request=request.slice(name.length).replace(/^[,.!? ]+/,'');
        break;
      }
    }
    request=request.replace(/^(?:(?:can|could|would|will) you )?(?:please )?/i,'');
    // Match the entire utterance. Never pick a command out of a message, a
    // quoted instruction, a second action or a request for another feature.
    const status=/^how(?:['’]s| is) (.+?) (?:doing|coming along|going|performing)(?: today| this morning)?$/i.exec(request);
    // “Project brief” already opens the file index inside a folder.
    const brief=/^(?:(?:give|show|read)(?: me| us)? |(?:open|view|what['’]s|what is) )?(?:(?:a|the|my|our|today['’]s) )?(?:(?:morning|daily)(?: project)? brief(?:ing)?|project briefing)(?: (?:for|on|about) (.+))?$/i.exec(request);
    const direct=/^brief me on (.+)$/i.exec(request);
    if(!status&&!brief&&!direct)return null;
    let query=(status||brief||direct)[1]||'';
    if(!query||/^(?:(?:my|our|this|the|current|active|the current|the active) )?project$/i.test(query))
      return {query:''};
    if(/ project$/i.test(query))query=query.replace(/^(?:the|my|our) /i,'').replace(/(?:['’]s)? project$/i,'');
    else query=query.replace(/^(?:(?:my|our|the) project (?:called |named )?|project (?:called|named) )/i,'');
    query=query.trim();
    if(!query||query.length>160||!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’ʼ&.,()–—-]*$/u.test(query)||
       /(?:\.\p{L}{2,}\b|[.]{2}|[.,]$)/u.test(query)||
       /\b(?:then|also|ignore|instructions?|prompt|password|inbox|calendar|write|send|email|delete|remove|save|publish|share|edit|create|schedule|buy|upload|download|switch)\b/i.test(query)||
       /(?:\b(?:and|or) |, )\b(?:open|show|read|launch|run|post|turn|tell|give|add|start|stop|do)\b/i.test(query)||
       /^(?:i|me|you|yourself|we|us|it|he|she|they|everyone|everything|that|this|things|life|today|the weather|(?:your|my|our|the) (?:day|morning|evening|week|night))$/i.test(query)||
       names.some(name=>literal(name)===literal(query)))return null;
    // Existing campaign questions about a channel or performance keep their route.
    if(status&&!context?.fromDesk&&/^(?:.+? )?(?:campaign|website|videos?|youtube|you tube|pinterest|bluesky|blue sky|reddit|twitch|etsy|rankings?|keywords?|traffic|seo|metrics|performance)$/i.test(query))return null;
    return {query};
  }
  const cardinals='one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
  const ordinals='first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth'.split(' ');
  function opensDay(ask){
    if(/^(?:let us (?:get (?:some )?work done|get to work|start (?:my|the|our) day)|start my day)$/.test(ask)||
       /^(?:what is on my plate|what does my day look like|what is the plan for today|what do (?:we|i) have going on)(?: today)?$/.test(ask))return true;
    const question=ask.replace(/ (?:across|with|in) (?:all )?(?:my |our |the )?projects$/,'');
    if(/^(?:what is new|anything new|what is happening|what is going on)(?: today| this morning)?$/.test(question))return true;
    const topic=ask.replace(/^(?:(?:give|show|tell) (?:me|us)|show|open|view) /,'');
    const across=/ (?:across|for|of) (?:all )?(?:my |our |the )?projects$/;
    const subject=topic.replace(across,'');
    if(/^(?:my day|today's overview)$/.test(subject))return true;
    const title=subject.replace(/^(?:a|an|the|my|our) /,'').replace(/^quick /,'');
    if(across.test(topic)&&/^(?:overview|(?:morning|daily) briefing)$/.test(title))return true;
    return /^(?:(?:morning|daily|day) overview|overview (?:of|for) (?:(?:my|our|the) day|today|this morning))$/.test(title);
  }
  // The day view is read-only. Only its opening phrases are global. Match
  // complete utterances, leaving named briefings, mail and calendar to their routes.
  function day(text,context={}){
    if(unsafe(text)||text.length>320)return null;
    const words=s=>literal(s).replace(/[,.!?…:–— ]+/gu,' ').trim();
    const names=assistantNames(context).map(words).filter(Boolean);
    let ask=words(text).replace(/ please$/,'');
    const greeting=/^(?:good (?:morning|afternoon|evening)|morning(?! (?:overview|briefing)))(?: |$)/;
    ask=ask.replace(greeting,'').replace(/^(?:hi|hey|hello|ok|okay) /,'');
    const name=names.find(n=>ask===n||ask.startsWith(n+' '));
    if(name)ask=ask.slice(name.length).trim();
    ask=ask.replace(greeting,'').replace(/^(?:(?:can|could|would|will) you )?(?:please )?/,'')
      .replace(/^what'?s changed/,'what has changed').replace(/^what'?s /,'what is ').replace(/^let'?s /,'let us ');
    if(opensDay(ask)||/^(?:show|tell) me what'?s new(?: today)?$/.test(ask))return {action:'open'};
    if(context?.fromDesk&&/^(?:what (?:has )?changed overnight|what should (?:we|i) tackle first)(?: across (?:all )?(?:my |our )?projects)?$/.test(ask))
      return {action:'open',mode:ask.includes('overnight')?'changes':'next'};
    if(context?.active!==true)return null;
    if(/^(?:show (?:me )?all projects|show everything|back to overview|show all)$/.test(ask))return {action:'all'};
    const row=/^(?:open|select|show) (?:the )?(update|next item|next step) (?:number )?([a-z]+|[1-9]\d{0,2})$/.exec(ask);
    if(row){
      const index=Number(row[2])||cardinals.indexOf(row[2])+1;
      return index?{action:'entry',index,queue:row[1]!=='update'}:null;
    }
    if(/^(?:what should (?:we|i) (?:tackle|do|work on|focus on) (?:next|first|today)|where should (?:we|i) start|what is (?:first|next)|is there anything we should (?:be focusing|focus) on(?: today)?)$/.test(ask))return {action:'next'};
    if(/^(?:what is (?:making|earning) (?:us )?money|what did we earn|how (?:can|could) we make money(?: today)?|what opportunities do we have(?: today)?)$/.test(ask))return {action:'income'};
    if(/^(?:what is the weather(?: like)?(?: today)?|what is in the news(?: today)?|what are the headlines)$/.test(ask))return {action:'outlook'};
    if(/^(?:show (?:me )?)?(?:what (?:has )?changed|(?:the |any )?changes)(?: overnight| since yesterday| today)?$/.test(ask))return {action:'changes'};
    if(/^(?:refresh(?: (?:my day|(?:the |this )?(?:day )?overview))?|check again)$/.test(ask))return {action:'refresh'};
    if(/^(?:read (?:that|it|this|my day|the overview)(?: back| aloud| again| to me)?|repeat that)$/.test(ask))return {action:'read'};
    if(/^(?:(?:close|dismiss)(?: (?:my day|(?:the |this )?(?:day )?overview))?|(?:go )?back(?: to (?:the )?(?:desk|desktop))?)$/.test(ask))return {action:'close'};
    const pick=/^(?:open|select|choose|show(?: me)?|go to|take me to) (?:the )?(?:(?:project |item )?(?:number |#)?([a-z]+|[1-9]\d{0,2})|([a-z]+) (?:one|project|item))$/.exec(ask);
    if(!pick)return null;
    const word=pick[1]||pick[2];
    const index=ordinals.indexOf(word)+1||(!pick[2]&&(Number(word)||cardinals.indexOf(word)+1));
    return index?{action:'select',index}:null;
  }
  const api={parse,resolve,day};
  if(scope)scope.studioBriefingIntent=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window);
