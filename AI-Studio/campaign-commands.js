// Deterministic routing only: no effects, storage, network or model calls.
(function (scope) {
  'use strict';
  const numbers = ['zero','one','two','three','four','five','six','seven','eight','nine','ten',
    'eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
  function number(value) {
    const s=value.toLowerCase();
    const n=/^\d+$/.test(s)?Number(s):numbers.indexOf(s);
    return Number.isSafeInteger(n) && n>=1 && n<=1000?n:null;
  }
  function movementCommand(phrase) {
    const ask=phrase.replace(/[,.!? ]+/g,' ').trim().replace(/ please$/,'');
    if(/^what should (?:we|i) (?:tackle|work on|focus on) next$/.test(ask))return {action:'movementNext'};
    if(/^show(?: me)? (?:the |our )?gains$/.test(ask))return {action:'movementUp'};
    if(/^show(?: me)? (?:the |our )?(?:drops|losses)$/.test(ask))return {action:'movementDown'};
    if(/^show(?: me)? all(?: changes)?$/.test(ask))return {action:'movementAll'};
    if(/^(?:(?:go )?back to (?:the )?campaign|close (?:keyword |rank )?movement)$/.test(ask))return {action:'movementClose'};
    if(/^(?:read (?:that|this|it|the answer)(?: back| aloud)?|read back|speak)$/.test(ask))return {action:'movementRead'};
    if(/^(?:stop|stop speaking|stop reading|quiet)$/.test(ask))return {action:'movementStop'};
    return null;
  }
  function discoveryCommand(phrase) {
    const ask=phrase.replace(/[,.!? ]+/g,' ').trim().replace(/ please$/,'').replace(/’/g,"'");
    if(/^(?:what (?:do|would) you recommend|which ones? should we go after first)$/.test(ask))return {action:'discoveryRecommend'};
    if(/^where do we rank(?: for this key ?word)?$/.test(ask) ||
       /^how many people are searching for this(?: key ?word)?$/.test(ask) ||
       /^what(?:'s| is) the search volume(?: for this(?: key ?word)?)?$/.test(ask))return {action:'discoveryRead'};
    if(/^why (?:this|that) (?:one|keyword|opportunity)$/.test(ask))return {action:'discoveryWhy'};
    if(/^(?:show (?:me )?(?:the )?)?next opportunity$/.test(ask))return {action:'discoveryNext'};
    if(/^(?:show (?:me )?(?:the )?)?previous opportunity$/.test(ask))return {action:'discoveryPrevious'};
    if(/^(?:(?:go )?back to (?:the )?campaign|close (?:keyword )?discovery)$/.test(ask))return {action:'discoveryClose'};
    if(/^(?:read (?:that|this|it|the answer)(?: back| aloud)?|read back|speak)$/.test(ask))return {action:'discoveryRead'};
    if(/^(?:stop|stop speaking|stop reading|quiet)$/.test(ask))return {action:'discoveryStop'};
    if(/^track this (?:keyword|opportunity)$/.test(ask))return {action:'discoveryTrack'};
    const pick=/^(show(?: me)?|select|open|tell me about|track) (?:the )?(?:opportunity (?:number )?|number )#?(\d+|[a-z]+)$/.exec(ask);
    const value=pick&&number(pick[2]);
    return value?{action:pick[1]==='track'?'discoveryTrack':'discoveryPick',value}:null;
  }
  function calendarDay(raw) {
    const months='january february march april may june july august september october november december'.split(' ');
    let value=raw.toLowerCase().replace(/[.!?]+$/,'').trim();
    const date=/^([a-z]+) (?:the )?(\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(value);
    if(date){
      const month=months.indexOf(date[1])+1;
      value=[date[3],String(month).padStart(2,'0'),date[2].padStart(2,'0')].join('-');
    }
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return null;
    const d=new Date(value+'T00:00:00Z');
    return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===value?value:null;
  }
  function parse(text, context) {
    if(typeof text!=='string'||!context||typeof context!=='object')return null;
    let input=text.trim().replace(/\s+/g,' ')
      .replace(/^(?:(?:hey|okay|ok)[,.!? ]+)?ava[,.!? ]+/i,'')
      .replace(/^(?:(?:can|could|would|will) you )?(?:please )?/i,'')
      .replace(/^(?:go ahead and )/i,'').trim();
    // Local dictation can echo a short question. Only collapse exact read-only repetitions.
    input=input.replace(/^(show (?:rankings|opportunities|conflicts|drive ideas))[.!?]+ \1[.!?]*$/i,'$1');
    if(!input||input.length>4000||/[\r\n\0]/.test(input))return null;
    const phrase=input.replace(/[.!?]+$/,'').trim(), lower=phrase.toLowerCase();
    // Compound instructions must be handled separately, never partially executed.
    if(/\b(?:and then|(?:and|then) (?:send|publish|post|delete|upload|share|buy|spend))\b/i.test(phrase))return null;
    if(context.briefing===true&&!context.editor){
      if(/[\r\n\0]/.test(text))return null;
      if(/^(?:back to (?:the )?notebook|close (?:the )?(?:morning )?briefing|go back|cancel)$/.test(lower))return {action:'briefClose'};
      if(/^(?:refresh|update|reload) (?:the |my )?(?:morning )?briefing$/.test(lower))return {action:'briefRefresh'};
      if(/^(?:what(?:'s| has)? changed|show (?:me )?(?:the )?changes)$/.test(lower))return {action:context.active?'movementAll':'briefRead'};
      const command=movementCommand(lower);
      if(command){
        const mapped={movementStop:'briefStop',movementClose:'briefClose',movementRead:'briefRead'};
        return {action:mapped[command.action]||(context.active?command.action:'briefRead')};
      }
    }
    if(context.active===true&&context.movement===true&&(!context.editor||['movement','discovery','research','inquiry','seo'].includes(context.editor))){
      if(/[\r\n\0]/.test(text))return null;
      const control=movementCommand(lower);
      if(control)return control;
    }
    if(context.editor==='movement')return null;
    if(context.active===true&&context.discovery===true&&context.movement!==true&&(!context.editor||['discovery','research','inquiry','seo'].includes(context.editor))){
      if(/[\r\n\0]/.test(text))return null;
      const control=discoveryCommand(lower);
      if(control)return control;
    }
    if(context.editor==='discovery')return null;
    let match;
    if(!context.active&&!context.project) {
      if(context.home && /^(?:open|show)(?: me)? (?:the |my )?campaign tracker$/.test(lower))return {action:'openTracker'};
      match=/^open (?:the )?([\p{L}\p{N}][\p{L}\p{N}'’&. -]{0,99}?) campaign(?: tracker)?$/iu.exec(phrase);
      if(match && !/\b(?:email|mail|inbox|message|publish|send|delete|upload|share|post)\b/i.test(match[1]))
        return {action:'openProject',value:match[1].trim()};
      return null;
    }
    if(context.active&&!context.editor){
      if(/^(?:open|show|resume)(?: me)? (?:my |the )?top[ -]?(?:three|3) plan$/.test(lower))return {action:'openRankPlan'};
      if(context.rankPlan){
        if(/^save (?:the |my |this )?(?:top[ -]?(?:3|three) )?plan$/.test(lower))return {action:'rankSave'};
        if(/^(?:(?:return|go back|switch) to|open|show) (?:the )?(?:content studio|content plan)$/.test(lower))return {action:'exitRankPlan'};
        if(/^(?:next|previous|prior) step$/.test(lower))return {action:lower.startsWith('next')?'rankNext':'rankPrev'};
        if(/^(?:read (?:that|this|it|the step)(?: back| aloud)?|read back)$/.test(lower))return {action:'rankSpeak'};
        if(/^(?:stop|stop speaking|stop reading|quiet)$/.test(lower))return {action:'rankStop'};
        if(/^(?:show|open) (?:the )?evidence$/.test(lower))return {action:'rankEvidence'};
        const step=/^(?:(open|show|review|read|edit|complete|reopen|mark) )?(?:this |the )?step(?: (\d+|one|two|three|four|five|six))?(?: (done|complete))?$/.exec(lower);
        if(step&&step[1]&&(step[1]==='mark')===!!step[3]&&(!step[2]||number(step[2]))){
          const action=({complete:'rankComplete',mark:'rankComplete',reopen:'rankReopen',edit:'rankEdit',read:'rankSpeak'})[step[1]]||'rankStep';
          return {action,value:step[2]?number(step[2])-1:undefined};
        }
      }
    }
    if(context.active && (!context.editor||['research','seo','keywords'].includes(context.editor))){
      if(/^(?:show|open|check|view)(?: me)? (?:the |my )?(?:(?:keyword|google|organic|local|desktop) )?(?:rankings|keyword research|research desk)$/.test(lower))
        return {action:'researchKeywords'};
      if(/^(?:show|open)(?: me)? (?:the )?(?:drive ideas|keyword suggestions)$/.test(lower))return {action:'driveIdeas'};
      if(/^(?:show|find)(?: me)? (?:the )?(?:opportunities|keywords outside (?:the )?top (?:three|3))$/.test(lower))return {action:'researchGaps'};
      if(/^(?:show|review)(?: me)? (?:the )?(?:conflicts|disagreements|disputed rankings|rank conflicts)$/.test(lower))return {action:'researchReview'};
      if(/^(?:refresh|update|reload) (?:the )?(?:keyword |organic )?rankings$/.test(lower))return {action:'refreshResearch'};
      match=/^(?:research|inspect|explore|open|show)(?: me)? (?:the )?keyword (\d+|[a-z]+)$/.exec(lower);
      if(match&&number(match[1]))return {action:'inspectKeyword',value:number(match[1])-1};
      match=/^(?:research (?!keywords?$|angles?$|sources?$|desk$)(?:keywords? (?:for |about )?)?|find keywords? (?:for |about )|where (?:do we|does [\p{L} ]{1,40}) rank for )(.+)$/iu.exec(phrase);
      if(match&&!/^(?:keywords?|angles?|sources?|desk)$/i.test(match[1])&&match[1].length<=160)
        return {action:'researchFilter',value:match[1].trim()};
    }
    if(context.editor==='inquiry'){
      const controls=[
        [/^(?:go back|back|previous view|previous question)$/,'iqBack'],
        [/^(?:cancel|close|close (?:the )?(?:research|analysis|investigation|brief))$/,'cancel'],
        [/^(?:show|check|open|view)(?: me)? (?:the |my )?(?:rankings|ranks|positions)$/,'iqTab','ranks'],
        [/^(?:show|check|open|view)(?: me)? (?:the |my )?(?:sources|links)$/,'iqTab','proof'],
        [/^(?:show|open|review)(?: me)? (?:the |my )?(?:summary|overview|brief)$/,'iqTab','overview'],
        [/^(?:show|review)(?: me)? (?:all |the )?(?:channels|platforms)$/,'iqAllChannels'],
        [/^(?:show|review)(?: me)? (?:all |the )?(?:keywords|searches)$/,'iqReset'],
        [/^(?:show|review)(?: me)? (?:the )?(?:whole (?:topic|group)|related (?:keywords|searches))$/,'iqGroup'],
        [/^(?:refresh|update|check|reload) (?:the )?(?:rankings|search data|research)$/,'iqRefresh'],
        [/^(?:read (?:that|this|it|the answer)(?: back| aloud)?|read back|speak)$/,'iqSpeak'],
        [/^(?:stop|stop speaking|stop reading|quiet)$/,'iqQuiet'],
        [/^(?:view|inspect|open) (?:the )?(?:keyword research|research desk|keyword details)$/,'iqDetails'],
        [/^(?:work on|focus on|use) (?:this |the )?(?:keyword|opportunity)$|^explode(?: (?:it|this|the campaign))?$/,'iqWork'],
        [/^(?:draft|add|create|prepare|plan) (?:this |a |an |the |new )?(?:angle|test|experiment)$/,'iqAngle'],
        [/^(?:edit|add|show|open) (?:the |a |my )?(?:campaign )?note$/,'iqNote'],
        [/^(?:show|open)(?: me)? (?:the |my )?(?:drive|project) (?:files|sources)$/,'iqFiles'],
        [/^(?:link|add|track) (?:a |the |new )?(?:video|post|link|item|public link)$|^(?:record|add) (?:a |the |new )?(?:reading|snapshot|metrics)$/,'iqAdd'],
        [/^(?:check|refresh|update|fetch) (?:the |my )?(?:youtube|video) (?:counts|stats|readings|metrics|data)$/,'iqVideos']
      ];
      for(const [re,action,value] of controls)if(re.test(lower))return {action,value};
      match=/^(?:show|compare|inspect|select|focus on|look at|review|open|work on|update|record)(?: me)? (?:the )?(keyword|competitor|site|result|link|item|video|reading|source|comparison) (?:number )?(\d+|[a-z]+)$/.exec(lower);
      if(match&&number(match[2]))return {action:{keyword:lower.startsWith('work on ')?'iqWork':'iqPick',site:'iqRival',competitor:'iqRival',result:'iqRival',
        source:'iqSource',comparison:'iqSource'}[match[1]]||'iqEdit',value:number(match[2])-1};
      return null;
    }
    if(context.editor==='measurement'){
      if(/^(?:check|fetch|read|load) (?:the |my )?(?:youtube|video)(?: counts| stats| readings| metrics| data)?$/.test(lower))return {action:'lookupVideo'};
      if(/^(?:save link|save reading|save snapshot|save metrics)$/.test(lower))return {action:'saveChanges'};
      match=/^(?:set|change) (?:the )?(channel|views|clicks|responses|comments|title|link|url|keyword) (?:to|with) (.+)$/i.exec(phrase);
      if(match){
        const field=match[1].toLowerCase();
        let value=match[2].trim();
        if(field==='channel')value=value.toLowerCase().replace(/\s+/g,'');
        if(['views','clicks','responses','comments','keyword'].includes(field)){
          value=value.toLowerCase().replace(/^(?:number|keyword) /,'').replace(/(\d),(?=\d{3}(?:,|$))/g,'$1');
          if(!/^\d+$/.test(value)){
            const n=numbers.indexOf(value);
            if(n<0)return null;
            value=String(n);
          }
        }
        return {action:'metricField',value:{field:({link:'url',comments:'responses'}[field]||field),value}};
      }
      match=/^clear (?:the )?(views|clicks|responses|comments)$/.exec(lower);
      if(match)return {action:'metricField',value:{field:match[1]==='comments'?'responses':match[1],value:''}};
    }
    if(context.editor==='research'){
      if(/^(?:go back|back|previous view)$/.test(lower))return {action:'researchBack'};
      if(/^(?:cancel|close|close (?:the )?(?:keyword )?research)$/.test(lower))return {action:'cancel'};
      if(/^(?:show|view|research)(?: me)? (?:all |the )?keywords$/.test(lower))return {action:'researchAll'};
      if(/^(?:open|show|view)(?: me)? (?:the )?(?:seo baseline|search console)$/.test(lower))return {action:'showSeoBaseline'};
      if(/^(?:show|open)(?: me)? (?:the |my )?(?:project )?(?:sources|files)$/.test(lower))return {action:'researchFiles'};
      if(/^(?:add|take|edit|open|show) (?:a |the |my )?(?:campaign )?note$/.test(lower))return {action:'researchNote'};
      if(/^(?:add|new|create|start) (?:a |an |new )?angle$/.test(lower))return {action:'researchAngle'};
      if(/^(?:work on|use|focus on) (?:this |the )?keyword$/.test(lower))return {action:'workKeyword'};
      if(/^(?:open|visit) (?:the )?(?:suggested |target )?page$/.test(lower))return {action:'openResearchPage'};
      if(/^(?:open|visit) (?:the |this )?(?:website|site|domain)$/.test(lower))return {action:'visitDomain'};
      match=/^(?:show|open|select|compare|inspect|choose) (?:the )?(site|result|competitor|keyword|related keyword) (\d+|[a-z]+)$/.exec(lower);
      if(match&&number(match[2]))return {action:match[1]==='keyword'?'inspectKeyword':match[1]==='related keyword'?'relatedTerm':'compareSite',value:number(match[2])-1};
      if(/^(?:track|add) (?:a )?keyword$/.test(lower))return {action:'driveIdeas'};
      match=/^(?:track|add) (?:a )?keyword (.+)$/i.exec(phrase);
      if(match&&match[1].length<=160)return {action:'trackKeyword',value:match[1]};
      return null;
    }
    if(context.editor==='seo'){
      if(/^(?:cancel|close|go back|close (?:the )?(?:seo |search )?baseline)$/.test(lower))return {action:'cancel'};
      if(/^(?:refresh|retry|reload)(?: (?:the )?(?:seo |search )?baseline)?$/.test(lower))return {action:'seoRefresh'};
      if(/^(?:review|show|check)(?: me)? (?:the )?(?:h\s*(?:1|one)|headings?|page headings?|heading issues)$/.test(lower))return {action:'seoReview'};
      const filter=/^(?:show|view)(?: me)? (?:the )?(all|reported|missing|pending) keywords$/.exec(lower);
      if(filter)return {action:{all:'seoAll',reported:'seoReported',missing:'seoMissing',pending:'seoMissing'}[filter[1]]};
      const selection=/^(?:select|choose|open) (?:the )?keyword (\d+|[a-z]+)$/.exec(lower);
      const index=selection&&number(selection[1]);
      return index?{action:'selectKeyword',value:index-1}:null;
    }
    const pickers={sources:['filterSources','linkSource','unlinkSource','openSource','format'],campaigns:['chooseCampaign','addCampaign'],angles:['selectAngle','addAngle'],plan:['format'],keywords:['selectKeyword','trackKeyword','researchKeywords']};
    if(context.editor && Object.hasOwn(pickers,context.editor)) {
      if(/^(?:cancel|close|go back)$/.test(lower))return {action:'cancel'};
      if(context.editor==='keywords'||context.editor==='sources'){
        const edit=parse(text,{...context,active:true,editor:'draft'});
        if(edit?.action==='saveChanges'||(context.editor==='keywords'&&edit?.action==='setKeyword'))return edit;
      }
      const intent=parse(text,{...context,active:true,editor:''});
      return intent && pickers[context.editor].includes(intent.action)?intent:null;
    }
    if(!context.active && !(context.project && context.editor==='new')) {
      if(/^(?:open|show)(?: me)? (?:the |my )?campaign tracker$/.test(lower))return {action:'openTracker'};
      if(/^(?:open|show)(?: me)? (?:the |my )?campaigns$/.test(lower))return {action:'showCampaigns'};
      return null;
    }
    if(context.editor) {
      if(context.editor==='rankEdit'){
        if(/^(?:apply|apply to draft|apply changes)$/.test(lower))return {action:'saveChanges'};
        const field=/^set (?:the )?(?:step )?(title|details) to (.+)$/i.exec(input);
        if(field)return {action:field[1].toLowerCase()==='title'?'setHeadline':'setNote',value:field[2]};
      }
      match=/^set (?:the )?rank (?:to|with) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)$/i.exec(phrase);
      if(match){const value=number(match[1]);return value===null?null:{action:'setRank',value};}
      match=/^set (?:the )?status (?:to|as) (ready|planned|draft)$/i.exec(phrase);
      if(match)return {action:'setStatus',value:match[1].toLowerCase()};
      if(/^clear (?:the )?date$/.test(lower))return {action:'setDate',value:''};
      match=/^(?:set|change|replace) (?:the )?(headline|script|campaign name|market|keyword|angle|note|date) (?:to|with) (.+)$/i.exec(input);
      if(match && match[2].trim()) {
        const names={'headline':'setHeadline','script':'setScript','campaign name':'setName','market':'setMarket','keyword':'setKeyword','angle':'setAngle','note':'setNote','date':'setDate'};
        const value=match[1].toLowerCase()==='date'?calendarDay(match[2]):match[2].trim();
        if(value===null)return null;
        return {action:names[match[1].toLowerCase()],value};
      }
      if(/^(?:save changes|save edits|save plan)$/.test(lower))return {action:'saveChanges'};
      if(/^(?:cancel|cancel (?:the |this )?(?:edit|changes)|discard changes)$/.test(lower))return {action:'cancel'};
      return null;
    }
    const fixed=[
      [/^(?:show|open|check|view)(?: me)? (?:the |my )?(?:(?:s[. ]*e[. ]*o\.?|search|keyword|(?:google )?search console) (?:baseline|performance)|seo intelligence)$/,'showSeoBaseline'],
      [/^(?:open|show)(?: me)? (?:the |my )?campaign tracker$/,'openTracker'],
      [/^(?:open|show)(?: me)? (?:the |my )?campaigns$/,'showCampaigns'],
      [/^(?:close (?:the |this |my )?campaign|(?:show|open) (?:the |my |project )?notebook)$/,'closeCampaign'],
      [/^(?:pick|change|choose) (?:the |my )?campaign$/,'showCampaigns'],
      [/^(?:explode|expand)(?: (?:it|this|the campaign|this campaign))?$/,'explode'],
      [/^(?:gather|collapse)(?: (?:it|the board|the campaign|this campaign))?$|^(?:close the board|fold (?:it|the board)(?: up)?|back to (?:the )?folder)$/,'gather'],
      [/^review (?:the )?draft$/,'markReady'],
      [/^(?:play|play (?:the )?(?:preview|storyboard))$/,'playPreview'],
      [/^(?:pause|pause (?:the )?(?:preview|storyboard))$/,'pausePreview'],
      [/^(?:edit (?:the |my )?(?:draft|headline|article)|(?:edit|open) (?:the |my )?(?:video |audio )?script)$/,'editScript'],
      [/^(?:download|export)(?: (?:the |this )?(?:video|image|graphic|draft))?$/,'download'],
      [/^(?:add|create) (?:an? |the )?angle$/,'addAngle'],
      [/^save (?:the |this |my )?video draft$/,'saveVideoDraft'],
      [/^save (?:the |this |my )?draft$/,'saveDraft'],
      [/^mark (?:it |this |the draft )?ready for review$/,'markReady'],
      [/^(?:show|open)(?: me)? (?:the |my )?campaign plan$/,'showPlan'],
      [/^(?:research|find|add) (?:a |the |my )?keywords?$/,'researchKeywords'],
      [/^(?:show|open)(?: me)? (?:the |my |research )?angles$/,'showAngles'],
      [/^(?:show|open)(?: me)? (?:the |my |campaign |project )?sources$/,'showSources'],
      [/^(?:add|create|new) (?:a |new )?campaign$/,'addCampaign'],
      [/^(?:(?:open|show|edit)(?: me)? (?:the |my )?)?campaign note$/,'openNote'],
      [/^(?:record|set) (?:the )?rank$/,'recordRank'],
      [/^(?:change|adjust) (?:the )?crop$/,'changeCrop'],
      [/^open (?:it |this |the audio )?in (?:the )?audio studio$/,'openAudioStudio']
    ];
    for(const [re,action] of fixed)if(re.test(lower))return action==='saveVideoDraft'?{action:'saveDraft',value:'video'}:{action};
    const formats=[['article',/^(?:open|show|create|make|switch to) (?:an? |the )?(?:article|blog post)$/],
      ['audio',/^(?:open|show|create|make|switch to) (?:an? |the )?(?:audio|voice ?over|narration)(?: draft)?$/],
      ['video',/^(?:open|show|create|make|switch to) (?:an? |the )?(?:video|short video)(?: draft)?$/],
      ['thumb',/^(?:open|show|create|make|switch to) (?:an? |the )?thumbnail$/],
      ['blog',/^(?:open|show|create|make|switch to) (?:an? |the )?blog image$/],
      ['pin',/^(?:open|show|create|make|switch to) (?:an? |the )?(?:pinterest(?: pin)?|pin)$/]];
    for(const [value,re] of formats)if(re.test(lower))return {action:'format',value};
    match=/^(?:select|choose|open|link|unlink) (?:the )?(keyword|angle|campaign|source|file) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)$/i.exec(phrase);
    if(match) {
      const n=number(match[2]);if(n===null)return null;
      const verb=lower.split(' ')[0],kind=match[1].toLowerCase()==='file'?'source':match[1].toLowerCase();
      if(kind==='source'&&!['open','link','unlink'].includes(verb))return null;
      if(kind!=='source'&&!['select','choose'].includes(verb))return null;
      return {action:kind==='source'?(verb==='open'?'openSource':verb==='unlink'?'unlinkSource':'linkSource'):
        kind==='campaign'?'chooseCampaign':kind==='keyword'?'selectKeyword':'selectAngle',value:n-1};
    }
    if(context.board&&!context.discovery&&!context.movement&&!context.briefing&&!/[\r\n\0]/.test(text)){
      match=/^(?:(?:go to|select|choose) (?:the )?)?(next|previous|prior) (keyword|angle)$/.exec(lower);
      if(match)return {action:match[2]==='keyword'?'stepKeyword':'stepAngle',value:match[1]==='next'?1:-1};
      match=/^(?:select|choose) (?:the )?keyword (?:number )?(.{1,160})$/i.exec(phrase);
      if(match){
        const index=number(match[1]);
        if(index)return {action:'selectKeyword',value:index-1};
        if(/[\p{L}\p{N}]/u.test(match[1]))return {action:'findKeyword',value:match[1]};
      }
    }
    match=/^search (?:the )?sources for (.+)$/i.exec(phrase);
    if(match&&match[1].trim().length<=160)return {action:'filterSources',value:match[1].trim()};
    match=/^(?:track|add) (?:a |the )?keyword\s+(.+)$/i.exec(phrase);
    if(match&&match[1].trim().length<=160)return {action:'trackKeyword',value:match[1].trim()};
    match=/^(?:add|create) (?:an? |the )?angle\s+(.+)$/i.exec(input);
    if(match&&match[1].trim())return {action:'addAngle',value:match[1].trim().slice(0,200)};
    match=/^(?:record|set) (?:the )?rank (?:to )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)$/i.exec(phrase);
    if(match){const value=number(match[1]);return value===null?null:{action:'recordRank',value};}
    return null;
  }
  scope.studioCampaignCommand=parse;
  if(typeof module!=='undefined'&&module.exports)module.exports=parse;
})(typeof window!=='undefined'?window:globalThis);
