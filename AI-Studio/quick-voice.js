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
  async function fromFile(file){
    const error=Error('Choose a WAV voice question between 0.3 and 6 seconds long, up to 2 MB.');
    if(!file || file.size>2000000 || file.size<44)throw error;
    const bytes=await file.arrayBuffer();
    const header=new DataView(bytes);
    if(header.getUint32(0)!==0x52494646 || header.getUint32(8)!==0x57415645)throw error;
    // Decode in the browser and send only the samples, never the original file or its metadata.
    const decoder=new OfflineAudioContext(1,1,16000);
    const audio=await decoder.decodeAudioData(bytes).catch(()=>{throw error;});
    if(audio.length<4800 || audio.length>96000)throw error;
    return encode(audio.getChannelData(0));
  }
  return {parse,record,fromFile};
})();
