// All editors use the same renderer. A failed local request never calls an AI service.
window.audioEngine = (() => {
  const RATE = 24000;
  const localVoices = ['Zira','David'].map(name => ({id:name,name,description:'Jupiter · Free',ready:true}));
  const local = id => localVoices.some(v => v.id === id);
  const cache = new Map();
  const ttl = 30 * 60 * 1000;
  const voiceFor = (p,t) => p.cast ? p.cast[t.who].voice : p.voice;
  const key = (p,t) => JSON.stringify([voiceFor(p,t),p.speed || 1,t.text.trim()]);

  function localCopy(p) {
    const copy = structuredClone(p);
    // Keep every explicit Jupiter assignment. Split the remaining parts as
    // evenly as possible between available voices, in stable cast order.
    const parts = copy.cast || [copy];
    const counts = localVoices.map(v => parts.filter(s => s.voice === v.id).length);
    for (const part of parts) {
      if (local(part.voice)) continue;
      const i = counts.indexOf(Math.min(...counts));
      part.voice = localVoices[i].id;
      counts[i]++;
    }
    return copy;
  }

  function cached(k) {
    const entry = cache.get(k);
    if (entry && entry.expires > Date.now()) return entry.samples;
    cache.delete(k);
  }

  function keep(k,samples) {
    const entry = {samples,expires:Date.now()+ttl};
    cache.set(k,entry);
    // Keep partial successes so retrying a podcast doesn't bill completed turns again.
    let size = 0;
    for (const value of cache.values()) size += value.samples.byteLength;
    for (const [id,value] of cache) {
      if (size <= 32*1024*1024) break;
      size -= value.samples.byteLength;
      cache.delete(id);
    }
    setTimeout(() => { if (cache.get(k) === entry) cache.delete(k); },ttl);
  }

  function billable(p) {
    return new Set((p.turns || [p]).filter(t => !local(voiceFor(p,t)) && !cached(key(p,t))).map(t => key(p,t)));
  }

  function request(operation,params,signal) {
    return window.studioSession.request('audio-'+operation, params, {signal});
  }

  // Bound each signed relay response. Prefer a sentence boundary, then a word.
  function split(text) {
    const middle = Math.floor(text.length/2);
    const candidates = [...text.matchAll(/[.!?] +|\s+/g)].map(m => m.index + m[0].length);
    const cut = candidates.filter(n => n > 0 && n < text.length)
      .sort((a,b) => Math.abs(a-middle)-Math.abs(b-middle))[0] || middle;
    return [text.slice(0,cut).trim(),text.slice(cut).trim()];
  }
  async function localAudio(text,voice,speed,signal,depth=0) {
    if (depth > 12 || !text) throw Error('Shorten this passage for Jupiter.');
    if (text.length <= 155) {
      const response = await window.jupiter.speak({voice,speed,text},signal);
      if (response.audio) return [response.audio];
      if (!response.split || text.length < 2) throw Error('Jupiter could not read this passage.');
    }
    const parts = [];
    for (const part of split(text)) parts.push(...await localAudio(part,voice,speed,signal,depth+1));
    return parts;
  }

  async function renderVoice(ctx,text,voice,speed,signal,approved) {
    let clips;
    if (local(voice)) clips = await localAudio(text,voice,speed,signal);
    else {
      if (!approved.delete(JSON.stringify([voice,speed,text]))) throw Error('A cached take expired. Review generation again.');
      clips = [(await request('generate',{text,voice,speed},signal)).audio];
    }
    const parts = [];
    let size = 0;
    for (const clip of clips) {
      signal.throwIfAborted();
      const raw = atob(clip || '');
      if (raw.slice(0,4) !== 'RIFF' || raw.slice(8,12) !== 'WAVE') throw Error('Studio did not receive a valid WAV.');
      const bytes = Uint8Array.from(raw,c => c.charCodeAt(0));
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      if (buffer.sampleRate !== RATE || !buffer.length) throw Error('Invalid audio sample rate or duration.');
      parts.push(buffer.getChannelData(0));
      size += buffer.length;
    }
    const combined = new Float32Array(size);
    let offset = 0;
    for (const samples of parts) { combined.set(samples,offset); offset += samples.length; }
    return combined;
  }

  function wav(buffers, length) {
    const data = new ArrayBuffer(44 + length*2);
    const view = new DataView(data);
    const ascii = (offset,text) => { for (let i=0;i<text.length;i++) view.setUint8(offset+i,text.charCodeAt(i)); };
    ascii(0,'RIFF'); view.setUint32(4,36+length*2,true); ascii(8,'WAVE'); ascii(12,'fmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
    view.setUint32(24,RATE,true); view.setUint32(28,RATE*2,true);
    view.setUint16(32,2,true); view.setUint16(34,16,true);
    ascii(36,'data'); view.setUint32(40,length*2,true);
    let position = 0;
    const levels = new Float32Array(480);
    for (const samples of buffers) {
      for (const value of samples) {
        view.setInt16(44 + position*2,Math.max(-1,Math.min(1,value))*32767,true);
        levels[Math.floor(position++ / length * levels.length)] += value * value;
      }
    }
    const max = Math.max(.001,...levels);
    return {blob:new Blob([data],{type:'audio/wav'}),levels:levels.map(x => Math.sqrt(x/max))};
  }

  async function render(p,approved,signal,say) {
    const turns = p.turns || [p];
    const context = new OfflineAudioContext(1,1,RATE);
    const buffers = [], segments = [];
    let length = 0;
    for (const [i,t] of turns.entries()) {
      signal.throwIfAborted();
      const voice = voiceFor(p,t);
      say((p.turns ? (p.mode === 'story' ? 'Line ' : 'Turn ')+(i+1)+' of '+turns.length+' · ' : '')+'Rendering with '+voice+'…',i/turns.length*100);
      const k = key(p,t);
      let samples = cached(k);
      if (!samples) {
        try {
          samples = await renderVoice(context,t.text.trim(),voice,p.speed || 1,signal,approved);
        } catch (e) {
          if (!p.turns || signal.aborted) throw e;
          throw Error((p.mode === 'story' ? 'Line ' : 'Turn ')+(i+1)+' · '+e.message);
        }
        signal.throwIfAborted();
        keep(k,samples);
      }
      if (p.turns) segments.push({...t,speaker:p.cast[t.who].name,start:length/RATE,duration:samples.length/RATE});
      buffers.push(samples);
      length += samples.length;
    }
    say('Preparing WAV…',100);
    const result = wav(buffers,length);
    return {...result,duration:length/RATE,segments,url:URL.createObjectURL(result.blob),expires:Date.now()+ttl};
  }

  async function timestamps(blob,signal) {
    if (blob.size > 2900000) throw Error('This recording is too large for word timestamps.');
    const audio = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error('Could not read audio.'));
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(blob);
    });
    return (await request('transcribe',{audio},signal)).words;
  }
  window.addEventListener('studio-session',({detail}) => { if (!detail.signedIn) cache.clear(); });
  return {render,request,timestamps,billable,localCopy,localVoices,local,ttl};
})();
