// One explicit question, typed or transcribed on Jupiter. No model chat or saved history.
window.quickVoice = (() => {
  const calendar = /^(?:(?:whats(?: on| in)?|what (?:on|do i have on|have i got on)|check|show|read|show me|tell me|look at|open|do i have(?: any)?) )?(?:my |the )?(?:calendar|schedule|agenda|appointments|meetings|events)$/;
  const schedule = /^(?:what (?:do i have|have i got)(?: scheduled| planned| going on)?|whats (?:scheduled|planned))$/;
  const range = / (?:for )?(today|tomorrow|this week|(?:the )?next (?:7|seven) days)$/;
  const mail = /^(?:(new|unread|latest|recent|most recent|newest) )?(?:(?:emails?|mail|gmail|inbox|email messages?)(?: (?:in|from) my inbox| do i have| lately)?|messages? (?:from|in) my inbox)$/;
  const askMail = /^(?:check(?: for)?|show(?: me)?|read(?: me)?|list|open|do i have|have i (?:got|gotten|received)|are there|any|whats(?: in)?|what(?: are| do| does)?|tell me about)(?: any)? /;
  const numbers = ['one','two','three','four','five'];

  function inboxRequest(phrase) {
    const subject=phrase.replace(/^(?:now )?(?:lets?|let me|let us) see (?:what )?/,'')
      .replace(askMail,'').replace(/^(?:my|the) /,'').replace(/ looks? like$/,'');
    const count=/^(?:(?:top|last|latest|recent|most recent|newest) )?([1-5]|one|two|three|four|five) /.exec(subject);
    const email=mail.exec(count?subject.slice(count[0].length):subject);
    if(!email)return null;
    const read={service:'inbox',query:['new','unread'].includes(email[1])?'is:unread':''};
    if(count)read.limit=Number(count[1])||numbers.indexOf(count[1])+1;
    return read;
  }

  function parse(text) {
    const normalized = text.toLowerCase().replace(/['’]/g,'').replace(/[.?!,]/g,' ')
      .replace(/\be[- ]mail/g,'email').replace(/\s+/g,' ').trim()
      .replace(/^(?:hey |okay |ok )?(?:ava|jupiter) /,'')
      .replace(/^(?:can|would|could|will) you /,'').replace(/^please /,'').replace(/^go ahead and /,'')
      .replace(/ (?:please|thanks|thank you|for me)$/,'').replace(/\bwhat is\b/g,'whats');
    const parts=normalized.split(/ and (?:then )?/);
    if(parts.length>2)return null;
    const reads=[];
    for(const part of parts){
      const phrase=part.replace(/^(?:pull up|bring up|take a look at) /,'show ').replace(/^check on /,'check ');
      const when=range.exec(phrase);
      const subject=phrase.replace(range,'');
      if(calendar.test(subject)||(when&&schedule.test(subject))){
        const date=when?.[1]||'today';
        reads.push({service:'calendar',query:/week|days/.test(date)?'week':date});
      } else {
        const email=inboxRequest(phrase);
        if(!email)return null;
        reads.push(email);
      }
    }
    if(reads.length===2&&reads[0].service===reads[1].service)return null;
    return reads;
  }

  // A follow-up changes only the current unread view. No raw Gmail query,
  // mailbox operation or saved conversation is generated from the transcript.
  function field(text,active=false){
    let words=text.toLowerCase().trim().replace(/[’]/g,"'").replace(/[,.?!]+$/,'')
      .replace(/,/g,' ').replace(/\be[- ]mail/g,'email').replace(/\s+/g,' ')
      .replace(/^(?:(?:hey|okay|ok) )?(?:ava|jupiter) /,'')
      .replace(/^(?:can|would|could|will) you /,'').replace(/^please /,'')
      .replace(/ (?:please|thanks|for me)$/,'');
    if(active){
      // These phrases only change the open reader. Match the entire command
      // before considering filters so extra instructions cannot slip through.
      const local=words.replace(/^(?:go ahead and |now )/,'').replace(/[.?!]+ /g,' ')
        .replace(/^(?:please )?(?:could|would|can|will) you /,'')
        .replace(/\bside[- ]by[- ]side\b/g,'beside it').replace(/\s+/g,' ').trim();
      const pin=/^(?:pin|keep) (?:this|that|it|one|the current)(?: (?:email|message|one|mail))?(?: (?:here|on the left|open|in place))?(?: (?:and )?(?:then )?(.+))?$/.exec(local);
      const step=/^(?:(?:bring up|pull up|show(?: me)?|read(?: me)?|open|go to|move to|display|bring|put|give me|load) )?(?:the )?(next|previous|prior)(?: (?:one|email|message|mail))?(?: up)?(?: (?:right )?((?:beside|next to|alongside) (?:it|this|that|this one|that one|this email|that email)|on the right|in split view))?$/;
      if(pin&&pin[1]&&step.test(pin[1]))return {kind:'navigate',value:step.exec(pin[1])[1]==='next'?'pin-next':'pin-previous'};
      if((pin&&!pin[1]&&local.startsWith('pin '))||local==='pin')return {kind:'navigate',value:'pin'};
      if(/^(?:unpin|un pin)(?: (?:it|this|that|the|my|the first|the pinned)(?: (?:email|message|one|mail))?)?$/.test(local)||
         /^(?:(?:go back to|switch to|show|use) )?(?:single|focus) view$/.test(local))return {kind:'navigate',value:'single'};
      if(/^(?:(?:open|switch to|show|use) )?split (?:screen|view)$/.test(local))return {kind:'navigate',value:'split'};
      if(/^(?:scroll|page) (?:this (?:email|message) )?(up|down)$/.test(local))return {kind:'navigate',value:local.endsWith('up')?'up':'down'};
      const direction=step.exec(local);
      if(direction){
        const action={kind:'navigate',value:direction[1]==='next'?'forward':'back'};
        if(direction[2])action.beside=true;
        return action;
      }
    }
    // Only complete read-only phrases may contain "reply" here.
    const sort=words.replace(/^(?:show(?: me)?|check|open|bring up|find|just|only|which|what|do i have any|do any of|are there any) /,'')
      .replace(/^(?:only |just )?(?:my |the )?(?:unread )?/,'');
    if(/^(?:emails?|messages?|mail)(?: that)? (?:need|needs|require|requires) (?:a |my )?(?:reply|response)$/.test(sort)||
       /^(?:emails?|messages?) (?:(?:that|do) )?i (?:need|have) to (?:reply|respond) to$/.test(sort)||
       // Local speech can transcribe "need a reply" as "need to reply".
       /^(?:emails?|messages?|mail)(?: that)? needs? to (?:reply|respond)(?: to)?$/.test(sort)||
       /^(?:needs a reply|replies needed|reply needed)(?: emails?)?$/.test(sort))
      return {kind:'filter',key:'bucket',value:'reply'};
    if(/^(?:(?:emails?|messages?|mail)(?: that)? )?needs? (?:my )?attention$/.test(sort)||
       /^(?:urgent|priority) (?:emails?|messages?|mail)$/.test(sort))
      return {kind:'filter',key:'bucket',value:'attention'};
    if(/^(?:routine|low priority) (?:emails?|mail|messages?)$/.test(sort)||active&&sort==='routine')
      return {kind:'filter',key:'bucket',value:'routine'};
    if(/^(?:emails?|mail|messages?) (?:to|for) review$/.test(sort)||active&&sort==='for review')
      return {kind:'filter',key:'bucket',value:'review'};
    if(!words || /\b(?:delete|send|reply|forward|archive|mark|trash|unsubscribe|publish|remove|move|spam)\b/.test(words))return null;
    if(/^(?:(?:open|show(?: me)?|bring up|pull up) )?(?:(?:my|the) )?(?:contacts|contact list|address book)$/.test(words))
      return {kind:'contacts'};
    const read=parse(text);
    if(read?.length===1&&read[0].service==='inbox'&&!read[0].limit)return {kind:'all'};
    if(read)return null;
    const hasMail=/\b(?:unread|emails?|mail|inbox|gmail)\b/.test(words);
    if(!active&&!hasMail)return null;
    const shine=/^(?:light up|highlight|illuminate) (.+)$/.exec(words);
    if(shine){
      const action=field(shine[1],true);
      if(action?.kind==='filter'||action?.kind==='sender')return {...action,highlight:true};
      return null;
    }
    if(/^(?:keep|only|just|show(?: me)? only) (?:those|these|the matches|the lit ones|them)$/.test(words))return {kind:'keep'};
    if(/^(?:clear (?:the )?(?:highlights?|lights)|lights off)$/.test(words))return {kind:'unlight'};
    if(/^(?:undo(?: (?:that|last filter|the last filter))?|go back)$/.test(words))return {kind:'undo'};
    if(/^(?:close|dismiss|hide|put away)(?: (?:the |my )?(?:emails?|bubbles|field|mail|inbox|unread|email field))?$/.test(words))return {kind:'dismiss'};
    if(/^(?:gather|collapse|minimize)(?: (?:the |my )?(?:emails?|bubbles|field|mail|inbox|unread))?$/.test(words))return {kind:'gather'};
    if(/^(?:show more|next page|previous page)$/.test(words))return {kind:words==='previous page'?'prev':'next'};
    if(/^(?:(?:clear|reset) (?:the |my )?(?:mail |email )?filters?|start over|show (?:them all|everything|all)|reset)$/.test(words))return {kind:'all'};
    words=words.replace(/^(?:now |and )?/,'')
      .replace(/^(?:(?:narrow|dwindle|whittle)(?: it| them| this| those)?(?: down)? to|only show(?: me)?) /,'')
      .replace(/^(?:show(?: me)?|give me|check|open|bring up|pull up|list|read|keep|filter(?: it| them)?(?: down)?(?: to)?) /,'');
    if(/^(?:all (?:of )?)?(?:the |my )?(?:unread|new)(?: (?:emails?|mail|messages?|inbox|ones))?(?: (?:in|from) (?:my |the )?inbox)?$/.test(words)
       || /^(?:all (?:my |the )?(?:emails?|mail)|(?:the |my )?(?:mail|email|unread) field)$/.test(words))return {kind:'all'};
    const negative=/^(?:hide|ignore|exclude|skip|without|filter out) /.test(words);
    let filter=words.replace(/^(?:hide|ignore|exclude|skip|without|filter out|only|just) /,'')
      .replace(/^(?:all (?:of )?)?(?:the |my )?(?:unread )?(?:ones|those|messages?|emails?|mail|unread|inbox) /,'')
      .replace(/^(?:just|only) /,'').replace(/^(?:the |my )/,'').replace(/^ones /,'');
    const change=(key,value)=>({kind:'filter',key,value});
    if(/^(?:from )?(?:this|that|the same) sender$/.test(filter))return {kind:'sender',exclude:negative};
    if(/^from (?:my |the )?inbox$/.test(filter))return {kind:'all'};
    filter=filter.replace(/^from ((?:the )?(?:last |past )?(?:today|yesterday|this week|(?:7|seven|10|ten|30|thirty) days))$/,'$1');
    const search=/^(from|by|about|subject|with (?:the )?subject(?: containing)?|containing) (.+)$/.exec(filter);
    if(search){
      const sender=['from','by'].includes(search[1]);
      if(negative&&!sender)return null;
      const term=search[2].replace(/^["“]|["”]$/g,'').trim();
      if(!/^[\p{L}\p{N}_ .@+'’&-]{1,96}$/u.test(term)||!/[\p{L}\p{N}]/u.test(term))return null;
      return change(sender?(negative?'exclude':'from'):'subject',term);
    }
    filter=filter.replace(/ (?:unread )?(?:emails?|mail|ones|messages?|inbox)$/,'').replace(/ only$/,'')
      .replace(/^(?:from |for |since )?(?:the )?/,'').replace(/'s$/,'');
    const category=({primary:'primary',social:'social',updates:'updates',forums:'forums',
      promotions:'promotions',promotional:'promotions',promos:'promotions'})[filter];
    if(typeof category==='string')return change(negative?'hide':'category',category);
    if(negative)return null;
    if(/^(?:today|yesterday|this week)$/.test(filter))return change('during',filter==='this week'?'week':filter);
    const days=/^(?:last |past )(7|seven|10|ten|30|thirty) days$/.exec(filter);
    if(days)return change('during',({seven:7,ten:10,thirty:30}[days[1]]||days[1])+'d');
    if(/^(?:with (?:an )?)?attachments?$/.test(filter))return change('attachments',true);
    if(['important','starred'].includes(filter))return change(filter,true);
    return null;
  }

  function encode(samples) {
    // Normalize to unsigned 8-bit mono at 16 kHz. Six seconds fit in one relay request.
    let peak=0;
    for(const v of samples)peak=Math.max(peak,Math.abs(v));
    const scale=126/Math.max(peak,0.08);
    let bytes='';
    for(const v of samples)bytes+=String.fromCharCode(128+Math.round(v*scale));
    return btoa(bytes);
  }

  function record(signal,onListening,onLevel) {
    return new Promise((resolve,reject)=>{
      let context,stream,source,processor,timer,closed=false;
      const samples=new Float32Array(96000);
      let size=0,lastVoice=0,voiced=0;
      const cancel=()=>finish('Recording cancelled.');
      function finish(error){
        if(closed)return;
        closed=true;
        clearTimeout(timer);
        signal.removeEventListener('abort',cancel);
        stream?.getTracks().forEach(track=>track.stop());
        if(processor){processor.onaudioprocess=null;processor.disconnect();}
        source?.disconnect();
        context?.close().catch(()=>{});
        if(error)reject(Error(error));
        else if(voiced<1600||size<4800)reject(Error('No speech detected. Try again closer to the microphone.'));
        else resolve(encode(samples.subarray(0,size)));
        samples.fill(0);
      }
      async function start(){
        if(signal.aborted)return cancel();
        signal.addEventListener('abort',cancel,{once:true});
        timer=setTimeout(()=>finish('Allow microphone access and try again.'),30000);
        context=new AudioContext({sampleRate:16000});
        await context.resume();
        if(closed)return;
        if(context.sampleRate!==16000)return finish('Use a browser that supports 16 kHz audio.');
        const input=await navigator.mediaDevices.getUserMedia({audio:{
          channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true
        }});
        if(closed){input.getTracks().forEach(track=>track.stop());return;}
        stream=input;
        source=context.createMediaStreamSource(stream);
        processor=context.createScriptProcessor(1024,1,1);
        processor.onaudioprocess=event=>{
          if(closed)return;
          const data=event.inputBuffer.getChannelData(0).subarray(0,samples.length-size);
          samples.set(data,size);
          size+=data.length;
          let power=0;
          for(const v of data)power+=v*v;
          onLevel?.(Math.min(1,Math.sqrt(power/data.length)*9));
          if(power>data.length*0.000064){lastVoice=size;voiced+=data.length;}
          if(size===samples.length || (voiced>=3200 && size-lastVoice>=14400))finish();
        };
        source.connect(processor);
        // The node observes input only. Its output buffer stays silent.
        processor.connect(context.destination);
        clearTimeout(timer);
        timer=setTimeout(()=>finish(),6500);
        onListening();
      }
      start().catch(e=>finish(e.name==='NotAllowedError'?'Allow microphone access to ask a question.':
        'Microphone unavailable. Check your input device or type the question in Vibe.'));
    });
  }
  // Split on the quietest short window in the last two seconds of each
  // ticket. Each clip remains within the existing six-second ASR limit.
  function segment(samples){
    const max=96000,min=4800,windowSize=1600,clips=[];
    // Uploaded recordings can include a long silent tail. Do not create a
    // separate silent ticket whose empty transcript would invalidate a full
    // otherwise recognized question. Keep a short margin around speech.
    let first=-1,last=0;
    for(let at=0;at<samples.length;at+=320){
      const end=Math.min(at+320,samples.length);let power=0;
      for(let i=at;i<end;i++)power+=samples[i]*samples[i];
      if(power>(end-at)*0.000064){if(first<0)first=at;last=end;}
    }
    if(first<0)throw Error('No speech detected. Try again closer to the microphone.');
    samples=samples.subarray(Math.max(0,first-1600),Math.min(samples.length,last+1600));
    let start=0;
    while(start<samples.length){
      let end=Math.min(start+max,samples.length);
      if(end<samples.length){
        let best=Infinity,cut=end;
        for(let at=start+64000;at+windowSize<=end;at+=windowSize){
          let power=0;for(let i=at;i<at+windowSize;i++)power+=samples[i]*samples[i];
          if(power<best){best=power;cut=at+windowSize/2;}
        }
        // Only prefer an actual pause; otherwise use the full available clip.
        if(best/windowSize<0.000064)end=cut;
      }
      const part=samples.subarray(start,end);
      if(part.length<min){const padded=new Float32Array(min);padded.set(part);clips.push(encode(padded));padded.fill(0);}
      else clips.push(encode(part));
      start=end;
    }
    return clips;
  }
  function recordLong(signal,onListening,onLevel){
    return new Promise((resolve,reject)=>{
      const samples=new Float32Array(384000);
      let context,stream,source,processor,timer,closed=false,size=0,firstVoice=-1,lastVoice=0,voiced=0;
      const cancel=()=>finish('Recording cancelled.');
      function finish(error){
        if(closed)return;closed=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);
        stream?.getTracks().forEach(track=>track.stop());
        if(processor){processor.onaudioprocess=null;processor.disconnect();}
        source?.disconnect();context?.close().catch(()=>{});
        if(error)reject(Error(error));
        else if(voiced<3200||firstVoice<0)reject(Error('No speech detected. Try again closer to the microphone.'));
        else {
          try {resolve(segment(samples.subarray(Math.max(0,firstVoice-1600),Math.min(size,lastVoice+1600))));}
          catch(e){reject(e);}
        }
        samples.fill(0);
      }
      async function start(){
        if(signal.aborted)return cancel();
        signal.addEventListener('abort',cancel,{once:true});
        timer=setTimeout(()=>finish('Allow microphone access and try again.'),30000);
        context=new AudioContext({sampleRate:16000});await context.resume();
        if(closed)return;
        if(context.sampleRate!==16000)return finish('Use a browser that supports 16 kHz audio.');
        const input=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
        if(closed){input.getTracks().forEach(track=>track.stop());return;}
        stream=input;source=context.createMediaStreamSource(stream);processor=context.createScriptProcessor(1024,1,1);
        processor.onaudioprocess=event=>{
          if(closed)return;
          const data=event.inputBuffer.getChannelData(0).subarray(0,samples.length-size),start=size;
          samples.set(data,size);size+=data.length;
          let power=0;for(const v of data)power+=v*v;
          onLevel?.(data.length?Math.min(1,Math.sqrt(power/data.length)*9):0);
          if(power>data.length*0.000064){if(firstVoice<0)firstVoice=start;lastVoice=size;voiced+=data.length;}
          if(size===samples.length)return finish('The question was too long. Please try again in under 24 seconds.');
          if(voiced>=3200&&size-lastVoice>=35200)finish();
        };
        source.connect(processor);processor.connect(context.destination);
        clearTimeout(timer);timer=setTimeout(()=>finish('The question was too long. Please try again in under 24 seconds.'),25000);
        onListening();
      }
      start().catch(e=>finish(e.name==='NotAllowedError'?'Allow microphone access to ask a question.':
        'Microphone unavailable. Check your input device or type the question in Vibe.'));
    });
  }
  async function fromFile(file,options={}){
    const long=options.long===true;
    const error=Error('Choose a WAV voice question between 0.3 and '+(long?'24':'6')+' seconds long, up to 2 MB.');
    if(!file || file.size>2000000 || file.size<44)throw error;
    const bytes=await file.arrayBuffer();
    const header=new DataView(bytes);
    if(header.getUint32(0)!==0x52494646 || header.getUint32(8)!==0x57415645)throw error;
    // Decode in the browser and send only the samples, never the original file or its metadata.
    const decoder=new OfflineAudioContext(1,1,16000);
    const audio=await decoder.decodeAudioData(bytes).catch(()=>{throw error;});
    if(audio.length<4800 || audio.length>(long?384000:96000))throw error;
    return long?segment(audio.getChannelData(0)):encode(audio.getChannelData(0));
  }
  return {parse,field,record,recordLong,fromFile};
})();
