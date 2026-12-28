(() => {
  const el = id => document.getElementById(id);
  let live = null, mic = null, inputCtx = null, outputCtx = null, processor = null, scheduled = 0, playing = new Set(), pendingUser = '', pendingAssistant = '', busy = false;
  let voiceRun=0, voiceStarting=false, voiceActive=false, voiceAbort=null, voiceTimer=null, uiReady=false, uiLoading=null, lastLevelAt=0;
  function signal(state,microphone=Boolean(mic)){window.dispatchEvent(new CustomEvent('vibe-state',{detail:{state,microphone}}));}
  window.vibeIsActive=()=>voiceStarting||voiceActive;
  // A hidden conversation can still be streaming or hold a partial voice turn.
  window.vibeIsIdle=()=>!window.vibeIsActive()&&!busy&&!uiLoading&&!live&&!mic&&
    !playing.size&&!pendingUser&&!pendingAssistant;
  const auth=window.studioSession, api=auth.request;
  window.jupiter.bind(api);
  function showAuth(signed){
    el('vibe-recovery').hidden=true;
    el('vibe-signin').hidden=signed;
    el('vibe-workspace').hidden=el('vibe-logout').hidden=!signed;
  }
  function unavailable(message){
    uiReady=false;
    el('vibe-signin').hidden=el('vibe-workspace').hidden=true;
    el('vibe-recovery-status').textContent=message;
    el('vibe-recovery').hidden=false;
    el('vibe-logout').hidden=!auth.signedIn;
  }
  el('vibe-retry').onclick=()=>window.vibeOpen();
  function message(role,text) { const empty=el('vibe-messages').querySelector('.vibe-empty');if(empty)empty.remove();const div=document.createElement('div');div.className='vibe-message '+role;div.textContent=text;el('vibe-messages').append(div);el('vibe-messages').scrollTop=el('vibe-messages').scrollHeight;return div; }
  async function refresh() {
    const data=await api('history');el('vibe-messages').replaceChildren();
    if(!data.messages.length){const p=document.createElement('p');p.className='vibe-empty';p.textContent=window.studioPersonality?.greeting()||'Start a conversation. Your ideas will appear here.';el('vibe-messages').append(p);}
    else data.messages.forEach(m=>message(m.role,m.content));
  }
  window.vibeOpen=async()=>{
    try{
      if(!await auth.ready()){uiReady=false;showAuth(false);return;}
    }catch{
      unavailable('Couldn’t check your sign-in. Check your connection and try again.');
      return;
    }
    if(uiReady)return;
    if(uiLoading)return uiLoading;
    el('vibe-recovery').hidden=el('vibe-workspace').hidden=el('vibe-signin').hidden=el('vibe-logout').hidden=true;
    uiLoading=(async()=>{try {await api('session');await refresh();uiReady=true;showAuth(true);window.jupiter.resume();}
      catch(e){
        uiReady=false;
        if(auth.signedIn)unavailable('Couldn’t load your conversation. Try again in a moment.');
        else{showAuth(false);el('vibe-login-status').textContent=e.message;}
      }
      finally{uiLoading=null;}})();
    return uiLoading;
  };
  el('vibe-login').onclick=async()=>{const b=el('vibe-login');b.disabled=true;el('vibe-login-status').textContent='Sending your sign-in link…';try{await api('login');el('vibe-login-status').textContent='Check your owner email for the sign-in link.';}catch(e){el('vibe-login-status').textContent=e.message;}finally{b.disabled=false;}};
  el('password-login-form').onsubmit=async event=>{
    event.preventDefault();
    const button=el('password-login-button'),status=el('vibe-login-status');
    button.disabled=true;status.textContent='Signing in…';
    try{
      await auth.login({email:el('signin-email').value,password:el('signin-password').value});
      el('signin-password').value='';status.textContent='';
      await window.vibeOpen();
    }catch(err){status.textContent=err.message;}
    finally{button.disabled=false;}
  };
  window.addEventListener('studio-session',({detail})=>{
    if(detail.signedIn){
      if(!el('vibe-page').hidden)window.vibeOpen();
      return;
    }
    if(!detail.wasSignedIn)return;
    window.vibeStop();
    pendingUser=pendingAssistant='';
    el('vibe-messages').replaceChildren();
    el('vibe-text').value='';
    uiReady=false;showAuth(false);
    if(detail.reason==='logout')window.jupiter.reset();
    else window.jupiter.expired();
  });
  el('vibe-logout').onclick=async()=>{
    try{await auth.logout();}
    catch{el('vibe-voice-status').textContent='Sign-out could not be confirmed. Check your connection and try again.';}
  };
  async function send() {
    const text=el('vibe-text').value.trim();if(!text||busy)return;
    if(window.studioPersonality?.command(text)){
      el('vibe-text').value='';
      return;
    }
    const local=window.studioPersonality?.localReply(text);
    if(local){
      el('vibe-text').value='';
      message('user',text);
      message('assistant',local);
      return;
    }
    if(window.studioCabinet?.projectRead?.(text)){
      el('vibe-text').value='';
      el('dot-minimize').click();
      return;
    }
    busy=true;if(!window.vibeIsActive())signal('thinking',false);el('vibe-send').disabled=true;el('vibe-text').value='';message('user',text);const thinking=message('assistant','Thinking…');
    try{
      const screenIntent=window.StudioScreenIntent?.parse(text);
      if(screenIntent&&window.studioScreens){
        window.dotMinimize?.();
        thinking.textContent=await window.studioScreens.run(screenIntent)||'Check the display controls.';
        return;
      }
      if(window.audioStudio.command(text)){
        thinking.textContent='Opened the requested Audio controls.';
        return;
      }
      const read=window.jupiter.command(text);
      if(read){
        thinking.textContent=await window.jupiter.answer(read);
        el('vibe-messages').scrollTop=el('vibe-messages').scrollHeight;
        return;
      }
      const r=await auth.post('chat',{text,...window.studioPersonality?.conversation(false)});
      if(!r.ok){const data=await r.json().catch(()=>({}));throw new Error(data.error||'Could not send your message.');}
      if(!r.body)throw new Error('The response did not start.');
      const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='',output='';
      while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});const lines=buffer.split('\n');buffer=lines.pop();for(const line of lines){if(!line)continue;const event=JSON.parse(line);if(event.error)throw new Error(event.error);if(event.delta){if(!window.vibeIsActive())signal('responding',false);output+=event.delta;thinking.textContent=output;el('vibe-messages').scrollTop=el('vibe-messages').scrollHeight;}}if(done)break;}
      if(!output)throw new Error('The AI returned no text.');
    }catch(e){thinking.textContent=(thinking.textContent==='Thinking…'?'':thinking.textContent+'\n\n')+e.message;if(!window.vibeIsActive())signal('error',false);}finally{busy=false;el('vibe-send').disabled=false;if(!window.vibeIsActive())setTimeout(()=>{if(!busy&&!window.vibeIsActive())signal('idle',false);},1500);}
  }
  el('vibe-send').onclick=send;el('vibe-text').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}});
  function stopPlayback(){for(const source of playing){try{source.stop();}catch(_){}}playing.clear();scheduled=0;}
  async function saveVoice(){const u=pendingUser.trim(),a=pendingAssistant.trim();pendingUser='';pendingAssistant='';try{if(u)await api('save',{role:'user',content:u.slice(0,5000)});if(a)await api('save',{role:'assistant',content:a.slice(0,5000)});}catch(e){el('vibe-voice-status').textContent='Could not save the voice transcript.';signal('attention');}}
  function playPcm(base64,rate=24000){if(!outputCtx)return;const raw=atob(base64),count=Math.floor(raw.length/2),samples=new Float32Array(count);for(let i=0;i<count;i++){let n=raw.charCodeAt(i*2)|(raw.charCodeAt(i*2+1)<<8);if(n&0x8000)n-=65536;samples[i]=n/32768;}const buffer=outputCtx.createBuffer(1,count,rate);buffer.copyToChannel(samples,0);const source=outputCtx.createBufferSource();source.buffer=buffer;source.connect(outputCtx.destination);playing.add(source);signal('responding');source.onended=()=>{playing.delete(source);if(!playing.size&&voiceActive)signal('listening');};scheduled=Math.max(outputCtx.currentTime+0.03,scheduled);source.start(scheduled);scheduled+=buffer.duration;}
  function pcm16(input,sampleRate){const ratio=sampleRate/16000,length=Math.floor(input.length/ratio),out=new Int16Array(length);for(let i=0;i<length;i++){const x=Math.max(-1,Math.min(1,input[Math.floor(i*ratio)]||0));out[i]=x<0?x*32768:x*32767;}let binary='';const bytes=new Uint8Array(out.buffer);for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);return btoa(binary);}
  window.vibeStop=()=>{
    voiceRun++;voiceStarting=false;voiceActive=false;
    if(voiceAbort){voiceAbort.abort();voiceAbort=null;}if(voiceTimer){clearTimeout(voiceTimer);voiceTimer=null;}
    if(live){const old=live;live=null;try{old.close(1000);}catch(_){}}
    if(processor){processor.disconnect();processor=null;}if(mic){mic.getTracks().forEach(t=>t.stop());mic=null;}
    if(inputCtx){inputCtx.close().catch(()=>{});inputCtx=null;}stopPlayback();if(outputCtx){outputCtx.close().catch(()=>{});outputCtx=null;}
    el('vibe-talk').disabled=false;el('vibe-talk').textContent='◉ Start talking';el('vibe-live-label').textContent='● Ready';signal('idle',false);
  };
  async function startVoice(){
    const run=++voiceRun;voiceStarting=true;voiceAbort=new AbortController();el('vibe-talk').disabled=false;el('vibe-talk').textContent='■ Cancel';el('vibe-voice-status').textContent='Allow the microphone to start…';signal('connecting',false);
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(run!==voiceRun){stream.getTracks().forEach(track=>track.stop());return;}
      mic=stream;signal('connecting',true);el('vibe-voice-status').textContent='Connecting live voice…';
      inputCtx=new AudioContext({sampleRate:16000});outputCtx=new AudioContext({sampleRate:24000});await Promise.all([inputCtx.resume(),outputCtx.resume()]);
      if(run!==voiceRun)return;
      const jupiter=window.jupiter.enabled();
      const data=await api('live-token',{jupiter,...window.studioPersonality?.conversation(jupiter)}, {signal:voiceAbort.signal});if(run!==voiceRun)return;
      const ws=new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token='+encodeURIComponent(data.token));live=ws;ws.binaryType='arraybuffer';let connected=false;
      voiceTimer=setTimeout(()=>{if(run===voiceRun && live===ws && !connected){window.vibeStop();el('vibe-voice-status').textContent='Live voice took too long to connect.';signal('error',false);}},20000);
      ws.onopen=()=>{if(run===voiceRun)ws.send(JSON.stringify({setup:{...data.extras,model:'models/gemini-live-1',generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Aoede'}}}},inputAudioTranscription:{},outputAudioTranscription:{}}}));};
      ws.onmessage=e=>{if(run!==voiceRun)return;let d;try{const raw=typeof e.data==='string'?e.data:new TextDecoder().decode(e.data);d=JSON.parse(raw);}catch(_){return;}
        if(d.setupComplete){connected=true;voiceStarting=false;voiceActive=true;if(voiceTimer)clearTimeout(voiceTimer);voiceTimer=null;el('vibe-voice-status').textContent='Listening. Speak naturally.';el('vibe-live-label').textContent='● Live';el('vibe-talk').textContent='■ Stop talking';signal('listening',true);const source=inputCtx.createMediaStreamSource(mic);processor=inputCtx.createScriptProcessor(4096,1,1);const mute=inputCtx.createGain();mute.gain.value=0;source.connect(processor);processor.connect(mute);mute.connect(inputCtx.destination);processor.onaudioprocess=event=>{if(live===ws && ws.readyState===WebSocket.OPEN){const data=event.inputBuffer.getChannelData(0);ws.send(JSON.stringify({realtimeInput:{audio:{data:pcm16(data,inputCtx.sampleRate),mimeType:'audio/pcm;rate=16000'}}}));const now=performance.now();if(now-lastLevelAt>180){let sum=0;for(let i=0;i<data.length;i+=8)sum+=data[i]*data[i];window.dispatchEvent(new CustomEvent('vibe-level',{detail:Math.min(1,Math.sqrt(sum/(Math.ceil(data.length/8)))*6)}));lastLevelAt=now;}}};}
        if(d.toolCallCancellation) window.jupiter.cancel(d.toolCallCancellation.ids);
        if(d.toolCall && data.extras?.tools){
          window.jupiter.respond(d.toolCall.functionCalls,voiceAbort.signal,jupiter).then(functionResponses=>{
            if(run===voiceRun && ws.readyState===WebSocket.OPEN && functionResponses.length)
              ws.send(JSON.stringify({toolResponse:{functionResponses}}));
          });
          return;
        }
        const content=d.serverContent;if(!content)return;if(content.interrupted){stopPlayback();if(voiceActive)signal('listening');}
        if(content.inputTranscription?.text)pendingUser+=content.inputTranscription.text;if(content.outputTranscription?.text)pendingAssistant+=content.outputTranscription.text;
        for(const part of content.modelTurn?.parts||[])if(part.inlineData?.data && (part.inlineData.mimeType||'').startsWith('audio/pcm')){const match=/rate=(\d+)/.exec(part.inlineData.mimeType||'');playPcm(part.inlineData.data,match?Number(match[1]):24000);}
        if(content.turnComplete){const u=pendingUser.trim(),a=pendingAssistant.trim();if(u)message('user',u);if(a)message('assistant',a);saveVoice();
          if(u)window.audioStudio.command(u);
        }
      };
      ws.onerror=()=>{if(run===voiceRun)el('vibe-voice-status').textContent='Live voice could not connect.';};
      ws.onclose=()=>{if(run===voiceRun&&live===ws){window.vibeStop();el('vibe-voice-status').textContent=connected?'Live voice ended.':'Live voice could not connect.';signal(connected?'attention':'error',false);}};
    }catch(e){if(run!==voiceRun)return;window.vibeStop();el('vibe-voice-status').textContent=e.name==='NotAllowedError'?'Microphone permission was denied.':(e.message||'Microphone or live voice is unavailable.');signal('error',false);}
  }
  el('vibe-talk').onclick=()=>{if(window.vibeIsActive()){window.vibeStop();el('vibe-voice-status').textContent='Voice session stopped.';}else startVoice();};
  window.addEventListener('pagehide',()=>window.vibeStop());
})();
