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

  function parse(text,context){
    if(unsafe(text)||text.length>320)return null;
    let request=clean(text).replace(/[.!?,]+$/,'').replace(/,? please$/i,'').trim();
    const active=context?.assistantName??scope?.desktopVoice?.assistantName;
    const names=['Ava'];
    if(!unsafe(active)&&active.length<=60&&active.trim())names.push(clean(active));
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
  const api={parse,resolve};
  if(scope)scope.studioBriefingIntent=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window);
