// A single typed or transcribed instruction. The caller resolves open views,
// connected devices and any pending permission before acting on this intent.
(function(scope){
  'use strict';

  function device(label, directions=false){
    const location=label.replace(/^(?:my|the) /,'');
    const name=location.replace(/ (?:screen|display)$/,'');
    if(/^(?:tv|television|roku(?: tv)?)$/.test(name))return 'tv';
    if(/^(?:tablet|(?:samsung )?galaxy tab(?:let)?|samsung tablet)$/.test(name))return 'tablet';
    if(/^(?:laptop|home)$/.test(name)||/^(?:main|primary) (?:screen|display)$/.test(location))return 'laptop';
    if(directions||name!==location){
      if(/^(?:up|above|north)$/.test(name))return 'tv';
      if(/^(?:right|east)$/.test(name))return 'tablet';
    }
    if(/^(?:screen|display) (?:above|up|north)$/.test(name))return 'tv';
    if(/^(?:screen|display) (?:on (?:my|the) right|east)$/.test(name))return 'tablet';
    return null;
  }

  const views={
    current:/^(?:this|that|it|(?:(?:current|active) )?(?:view|window|card))$/,
    mail:/^(?:inbox|gmail|mail|(?:unread )?emails|email list|messages)$/,
    email:/^(?:(?:focused|selected|current|open) )?(?:email|message)$/,
    contacts:/^(?:contacts|contact list|address book)$/,
    calendar:/^(?:calendar|schedule|agenda)$/,
    day:/^(?:day|today|day overview|daily overview|overview of the day)$/,
    radar:/^(?:(?:market|marketing) )?(?:radar|scanner)$/,
    cabinet:/^cabinet$/,
    campaign:/^campaign(?: tracker| board)?$/,
    study:/^(?:bible study|study(?: board)?)$/,
    research:/^research(?: desk| board)?$/,
    income:/^(?:income(?: ideas)?|opportunities|opportunity desk)$/,
    audio:/^audio(?: studio| library)?$/
  };

  function route(action, subject, target){
    if(!target)return null;
    const source=/^(.*?) from (.+)$/.exec(subject);
    let from;
    if(source){
      subject=source[1];
      from=device(source[2]);
      if(!from)return null;
    }else if(action==='back'&&(from=device(subject))){
      subject='it';
    }
    if(target===from)return null;
    const name=subject.replace(/^(this|that) one$/,'$1').replace(/^(?:the|my|this|that) /,'');
    const kind=Object.keys(views).find(key=>views[key].test(name));
    if(!kind)return null;
    return from?{action,target,kind,from}:{action,target,kind};
  }

  function parse(text){
    if(typeof text!=='string'||text.length>240||/[\p{C}\p{Zl}\p{Zp}]/u.test(text))return null;
    const phrase=text.normalize('NFKC').trim().replace(/\s+/g,' ')
      .replace(/^(?:hey|hi|okay|ok)[,.! ]+/i,'').replace(/^ava[,.! ]+/i,'')
      .replace(/[.!]+$/,'');
    const words=phrase.toLowerCase();
    // Never treat conversational assent or a question as permission.
    if(words==='confirm sharing')return {action:'approve'};
    if(words==='cancel sharing')return {action:'cancel'};
    if(/^(?:the )?words match$/.test(words))return {action:'match'};
    if(words==='confirm forget')return {action:'revoke'};
    if(words==='cancel connection')return {action:'cancel'};
    const request=phrase.replace(/[.?!]+$/,'').replace(/,? please$/i,'')
      .replace(/^(?:(?:can|could|would|will) you )?(?:please )?/i,'');
    const ask=request.toLowerCase().replace(/\bt(?:\.? |\.)v\b/g,'tv').replace(/\be[- ]mail(s?)\b/g,'email$1');

    // Bare Explode and Gather belong to the current project or mail view.
    const layout=request.replace(/^(?:now[, ]+)?(?:let['’]s |let us )?/i,'');
    if(/^(?:show (?:me )?)?(?:the )?full board$/i.test(layout))return {action:'layout',focus:false};
    if(/^focus (?:the )?editor$/i.test(layout))return {action:'layout',focus:true};
    // A bare or named Expand is a direct instruction. Keep questions out,
    // including a recognizer's "can you" without the final question mark.
    const spread=/^(?:expand|spread|explode) (.+?) (?:across|on) (?:all|both)(?: of)?(?: my| the)? (?:screens|displays)$/i.exec(layout);
    const questionForm=phrase.includes('?') || /^(?:can|could|would|will) you /i.test(phrase);
    if(questionForm && /^(?:expand|spread|explode)(?: |$)/i.test(layout) &&
       !(spread && /\bplease\b/i.test(phrase)))return null;
    if(/^expand(?: across all screens)?$/i.test(layout))return {action:'spread',name:''};
    if(/^stop (?:syncing(?: (?:this |the )?campaign)?|sharing (?:this |the )?campaign)$/i.test(layout))
      return {action:'gather'};
    // "Expand Kings" opens a subject in Study. The explicit all-screen
    // wording still selects a project from that workspace.
    const named=!spread && !scope?.studioCabinet?.studyActive && /^expand (.+)$/i.exec(layout);
    if(spread || named){
      const subject=(spread||named)[1];
      if(spread && /^(?:this|it|(?:this|the|my)(?: current| active)? (?:project|campaign|board|folder))$/i.test(subject))
        return {action:'spread',name:''};
      // Leave local navigation, view names and single-display requests to
      // their own handlers. Preserve words such as Project in a real title.
      if(named && (/^(?:this|that|it|my|our|your|on|upon|across|what|why|how|which|when|where)\b/i.test(subject) ||
         /^(?:the )?(?:(?:active|current|selected) )?(?:folder|project|board|editor|settings|notebook|selection|file|plan|task|note|article|script|keyword|angle|idea|avenue|option|subject|topic|card|item|source|number)$/i.test(subject) ||
         /^(?:the )?(?:(?:folder|project|file|task|note|keyword|angle|idea|avenue|option|subject|topic|card|item|source) )?(?:number )?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/i.test(subject) ||
         device(subject.toLowerCase()) || /\b(?:on|onto|to|across) (?:my |the )?(?:tv|television|roku|tablet|laptop|right|left|all|both)\b/i.test(subject)))return null;
      const name=subject;
      if(!/^[\p{L}\p{N}][\p{L}\p{N}'’&. -]{0,99}$/u.test(name) ||
         /\b(?:e[- ]?mails?|messages?|inbox|drafts?|send|share|confirm|delete|publish|upload|post|write|then|screens?|displays?)\b/i.test(name) ||
         /\b(?:and|or) (?:open|show|move|expand|copy|clear|gather|disconnect|cancel|select|close)\b/i.test(name) ||
         Object.values(views).some(pattern=>pattern.test(name.toLowerCase().replace(/^(?:the|my|this|that) /,''))))return null;
      return {action:'spread',name};
    }
    if(/^gather (?:(?:this|it|everything|(?:this|the|my) (?:project|campaign|board)) )?(?:back )?from (?:all|both)(?: of)?(?: my| the)? (?:screens|displays)$/i.test(layout))
      return {action:'gather'};

    // Only the short "what's connected" can omit the screen noun. Leave
    // account, service and Connections questions to their own handlers.
    const question=ask.replace(/^(?:show|tell) me /,'').replace(/ (?:right )?now$/,'');
    if(/^what(?:['’]?s| is) (?:currently )?connected$/.test(question)||
       /^(?:which|what) (?:of my |of the )?(?:screens|displays) are (?:currently )?(?:online|connected|available)$/.test(question)||
       // The local recognizer sometimes hears "which" as "switch".
       /^switch (?:screens|displays) are (?:online|connected|available)$/.test(question)||
       /^show (?:me )?(?:my |the )?(?:connected|online|available) (?:screens|displays)$/.test(ask))
      return {action:'status'};
    if(/^(?:(?:open|show(?: me)?|manage|connect|set up|pair) (?:my |the |a (?:new )?)?(?:screens?|displays?)(?: settings)?|(?:screen|display) settings)$/.test(ask))
      return {action:'settings'};
    const connect=/^(?:connect|pair|set up) (.+)$/.exec(ask);
    if(connect&&['tv','tablet'].includes(device(connect[1])))return {action:'settings',target:device(connect[1])};
    const home=/^(remember|forget|reconnect) (.+)$/.exec(ask);
    if(home&&['tv','tablet'].includes(device(home[2])))return {action:home[1],target:device(home[2])};

    const control=/^(clear|blank|disconnect) (.+)$/.exec(ask);
    if(control){
      const target=/^(?:(?:both|all) )?(?:my |the )?(?:screens|displays)$/.test(control[2])?'all':device(control[2]);
      if(!target||target==='laptop')return null;
      return {action:control[1]==='blank'?'clear':control[1],target};
    }
    const page=/^(?:scroll|page) (up|down) (?:on )?(.+)$/.exec(ask)
      ||/^(next|previous) page (?:on )?(.+)$/.exec(ask);
    const scroll=/^(?:scroll|page) (.+) (up|down)$/.exec(ask);
    if(page||scroll){
      const target=device(page?page[2]:scroll[1]);
      if(!target||target==='laptop')return null;
      return {action:'page',target,delta:/^(?:down|next)$/.test(page?page[1]:scroll[2])?1:-1};
    }

    const back=/^(?:bring|move|put) (.+?) back(?: to (.+))?$/.exec(ask);
    if(back)return !back[2]||device(back[2])==='laptop'?route('back',back[1],'laptop'):null;
    const fromOnly=/^bring back from (.+)$/.exec(ask);
    if(fromOnly)return route('back','it from '+fromOnly[1],'laptop');
    const bring=/^bring (?:back (.+)|(.+?) back from (.+))$/.exec(ask);
    if(bring)return route('back',bring[1]||bring[2]+' from '+bring[3],'laptop');

    const share=/^(move|send|put|show(?: me)?|open|display|copy|bring) (.+?) (?:to|on|onto) (.+)$/.exec(ask);
    if(share){
      const [,verb,subject,label]=share;
      // Keep send-mail requests, draft wording and other recipients out.
      if(verb==='send'&&!/^(?:this|that|it)(?: window| view)?$/.test(subject))return null;
      const target=device(label,true);
      if(target==='laptop')return /^(?:move|bring)$/.test(verb)?route('back',subject,target):null;
      if(verb==='bring')return null;
      return route(verb==='move'||verb==='send'?'move':'copy',subject,target);
    }
    const step=/^move (.+) (up|right|above|north|east)$/.exec(ask);
    return step?route('move',step[1],device(step[2],true)):null;
  }

  const api={parse};
  if(scope)scope.StudioScreenIntent=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window);
