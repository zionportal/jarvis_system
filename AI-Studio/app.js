const $ = id => document.getElementById(id);
let voices = [], selected = "Kore", current = null, busy = false;
const script = $("script"), speed = $("speed");
const sessionAudio = [];
let draftSettings = null;
async function request(path, options) {
  if (path === "/api/voices") return fetch("/voices.json").then(r => r.json());
  if (path === "/api/history") return sessionAudio;
  if (path !== "/api/generate") throw new Error("Unknown operation");
  const data = JSON.parse(options.body);
  const response = await fetch("/api/generate", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Audio generation failed.");
  const audio = {data:result.audio};
  if (!audio.data) throw new Error("The service returned no audio.");
  const raw = atob(audio.data), bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  if (String.fromCharCode(...bytes.slice(0,4)) !== "RIFF") throw new Error("The service did not return a WAV file.");
  const blob = new Blob([bytes], {type:"audio/wav"}), url = URL.createObjectURL(blob);
  const audioElement = document.createElement("audio"); audioElement.src = url;
  const duration = await new Promise((resolve,reject) => {audioElement.onloadedmetadata = () => resolve(audioElement.duration); audioElement.onerror = () => reject(new Error("Could not read audio."));});
  const context = new AudioContext();
  let levels;
  try { const decoded = await context.decodeAudioData(bytes.buffer.slice(0)); const samples=decoded.getChannelData(0); const step=Math.max(1,Math.floor(samples.length/100)); levels=Array.from({length:100},(_,i)=>{let sum=0;for(let j=i*step;j<Math.min(samples.length,(i+1)*step);j++) sum+=samples[j]*samples[j];return Math.sqrt(sum/step);}); const peak=Math.max(...levels,0.001); levels=levels.map(x=>x/peak); } finally { await context.close(); }
  const item={id:crypto.randomUUID(),text:data.text || data.turns.map(t => t.speaker + ": " + t.text).join("\n"),voice:data.voice || "podcast",voiceName:data.voice || (data.hostVoice + " & " + data.guestVoice),speed:data.speed || 1,duration,levels,created:new Date().toISOString(),url,blob};
  registerAudio(item); return item;
}

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function updateEditor() {
  const words = script.value.trim().split(/\s+/).filter(Boolean).length;
  $("count").textContent = script.value.length.toLocaleString() + " / 10,000 characters";
  $("estimate").textContent = "≈ " + Math.ceil(words / (150 * Number(speed.value)) * 60) + " sec estimated";
  $("speed-value").textContent = Number(speed.value).toFixed(1) + "×";
  $("generate").disabled = busy || !script.value.trim() || !voices.some(v => v.id === selected && v.ready);
}
function renderVoices() {
  $("voice-options").replaceChildren();
  $("voice-list").replaceChildren();
  voices.filter(v => (v.name + " " + v.description).toLowerCase().includes($("voice-search").value.trim().toLowerCase())).forEach((v, i) => {
    const choice = node("button", "voice-choice" + (selected === v.id ? " selected" : ""));
    choice.type = "button";
    choice.setAttribute("aria-pressed", String(selected === v.id));
    choice.append(node("span", "avatar" + (i ? " alt" : ""), v.name[0]));
    const info = node("div");
    info.append(node("strong", "", v.name), node("small", "", v.description + (v.ready ? "" : " · API key needed")));
    choice.append(info, node("span", "radio"));
    choice.onclick = () => { selected = v.id; renderVoices(); updateEditor(); };
    $("voice-options").append(choice);
    const row = node("div", "list-row");
    const detail = node("div");
    detail.append(node("strong", "", v.name), node("small", "", v.description + " · " + (v.ready ? "Ready" : "API key needed")));
    const use = node("button", "outline", "Use voice");
    use.disabled = !v.ready;
    use.onclick = () => { selected = v.id; renderVoices(); updateEditor(); navigate("studio"); };
    const preview = node("button", "outline", "▶ Sample"); preview.setAttribute("aria-label", "Preview " + v.name); preview.onclick = () => openVoiceSample(v.id);
    const actions = node("div", "voice-actions"); actions.append(preview, use); row.append(detail, actions); $("voice-list").append(row);
  });
}
let currentPage = "overview";
function navigate(page) {
  document.body.classList.toggle("overview-mode", page === "overview");
  if(window.dotBeforeNavigate) window.dotBeforeNavigate(page,currentPage);
  currentPage=page;
  ["overview","vibe","home","studio","podcast","library","voices","account"].forEach(p => {
    const show = p === page || (p === "vibe" && window.dotIsVisible && window.dotIsVisible());
    $(p + "-page").hidden = !show;
  });
  document.querySelectorAll(".nav").forEach(b => {
    b.classList.toggle("active", b.dataset.page === page);
    b.setAttribute("aria-current", b.dataset.page === page ? "page" : "false");
  });
  $("crumb").textContent = {overview:"Overview",vibe:"Vibe box",home:"Write a script",studio:"Studio",podcast:"Podcast",library:"Audio library",voices:"Voices",account:"Settings"}[page];
  if (page === "library") loadLibrary();
  if (page === "vibe" && window.vibeOpen) window.vibeOpen();
  if (page === "account" && window.accountOpen) window.accountOpen();
  if (page !== "studio") $("audio").pause();
  if (page !== "podcast") $("podcast-audio").pause();
  window.dispatchEvent(new CustomEvent("workspace-page",{detail:page}));
}
window.workspaceNavigate = navigate;
window.workspacePage = () => currentPage;

function showAudio(item) {
  current = item;
  $("empty-preview").hidden = true;
  $("active-preview").hidden = false;
  $("audio").src = item.url;
  $("audio").dataset.itemId = item.id;
  $("audio-transcript").hidden = true; $("audio-ts").setAttribute("aria-pressed","false");
  $("audio-meta").textContent = item.voiceName + " · " + item.duration.toFixed(1) + " sec · " + item.speed.toFixed(1) + "× · WAV";
  $("waveform").replaceChildren(...item.levels.map(v => {
    const bar = node("span");
    bar.style.height = Math.max(3, v * 60) + "px";
    return bar;
  }));
  $("download").href = item.url;
  $("download").download = "narration-" + item.voice + "-" + item.id.slice(0,8) + ".wav";
  $("download").classList.remove("disabled");
  $("download").removeAttribute("aria-disabled");
}
async function loadLibrary() {
  const list = $("library-list");
  try {
    const items = await request("/api/history");
    list.replaceChildren();
    if (!items.length) list.append(node("div", "empty-list", "No saved narration yet. Generate a script in Studio to start your library."));
    items.forEach(item => {
      const row = node("div", "list-row"), detail = node("div");
      detail.append(node("strong", "", item.text.slice(0,80) + (item.text.length > 80 ? "…" : "")),
        node("small", "", item.voiceName + " · " + item.duration.toFixed(1) + " sec · " + new Date(item.created).toLocaleString()));
      const open = node("button", "outline", "Open");
      open.onclick = () => { if(item.segments){showPodcast(item);navigate("podcast");}else{showAudio(item);navigate("studio");} };
      row.append(detail, open); list.append(row);
    });
  } catch (e) { list.replaceChildren(node("div", "empty-list", e.message)); }
}
document.querySelectorAll(".nav").forEach(b => b.onclick = () => navigate(b.dataset.page));
document.querySelectorAll("[data-go]").forEach(b => b.onclick = () => navigate(b.dataset.go));
script.oninput = speed.oninput = updateEditor;
$("voice-search").oninput = renderVoices;
$("import-btn").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  if (file.size > 40000) { $("message").textContent = "File is too large. Use a script under 10,000 characters."; return; }
  const text = await file.text();
  if (text.length > 10000) { $("message").textContent = "Script exceeds 10,000 characters."; return; }
  script.value = text; $("message").textContent = "Script imported."; updateEditor();
  $("file").value = "";
};
$("generate").onclick = async () => {
  busy = true; updateEditor(); $("narration-progress").hidden=false;
  $("message").textContent = "Generating narration. Longer scripts may take a few minutes.";
  try {
    const item = await request("/api/generate", {method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({text:script.value, voice:selected, speed:Number(speed.value)})});
    showAudio(item); $("message").textContent = "Narration ready. Download it within 30 minutes to keep it.";
  } catch (e) { $("message").textContent = e.message; }
  finally { busy = false; $("narration-progress").hidden=true; updateEditor(); }
};
updateEditor();
request("/api/voices").then(v => {
  voices = v; renderVoices(); updateEditor();
  renderSpeakers();
  $("engine-status").textContent = v.every(x => x.ready) ? "Ready to create" : "Unavailable";

}).catch(() => { $("engine-status").textContent = "Unavailable"; $("message").textContent = "Cannot load the voice catalog."; });

const defaultSpeakers = ["Host","Guest","Speaker 3","Speaker 4","Speaker 5"];
let speakerValues = defaultSpeakers.map((name,i)=>({name,voice:["Kore","Charon","Puck","Aoede","Zephyr"][i]}));
function renderSpeakers() {
  document.querySelectorAll(".speaker-row").forEach((row,i)=>{speakerValues[i]={name:row.querySelector("input").value,voice:row.querySelector("select").value};});
  const container=$("speaker-config");container.replaceChildren();
  for(let i=0;i<Number($("speaker-count").value);i++) {
    const row=node("div","speaker-row"), name=node("input","voice-search"), voice=node("select","voice-search");
    name.value=speakerValues[i].name; name.maxLength=30; name.setAttribute("aria-label",`Speaker ${i+1} name`);
    voice.setAttribute("aria-label",`Speaker ${i+1} voice`);
    for(const v of voices){const option=node("option","",v.name+" · "+v.description);option.value=v.id;voice.append(option);}
    voice.value=speakerValues[i].voice; const preview=node("button","outline speaker-sample","▶ Sample"); preview.type="button"; preview.setAttribute("aria-label",`Preview speaker ${i+1} voice`); preview.onclick=()=>openVoiceSample(voice.value); row.append(name,voice,preview);container.append(row);
  }
}
$("speaker-count").onchange=renderSpeakers;
function getSpeakers(){
  const speakers=Array.from(document.querySelectorAll(".speaker-row"),row=>({name:row.querySelector("input").value.trim(),voice:row.querySelector("select").value}));
  if(speakers.some(x=>!x.name || x.name.includes(":")) || new Set(speakers.map(x=>x.name.toLowerCase())).size!==speakers.length) throw new Error("Give each speaker a unique name without a colon.");
  return speakers;
}
function parsePodcast(value,speakers) {
  const turns=[];const names=new Map(speakers.map(s=>[s.name.toLowerCase(),s.name]));
  for(const line of value.split(/\r?\n/)) {
    const match=line.match(/^\s*([^:\n]{1,30}):\s*(.*)$/);
    if(match){const name=names.get(match[1].trim().toLowerCase());if(!name)throw new Error(`Unknown speaker: ${match[1].trim()}. Check the speaker names.`);turns.push({speaker:name,text:match[2]});}
    else if(line.trim() && turns.length) turns[turns.length-1].text+="\n"+line.trim();
    else if(line.trim()) throw new Error("Start each speaking turn with a speaker name followed by a colon.");
  }
  if(turns.length<2 || turns.some(t=>!t.text.trim()) || new Set(turns.map(t=>t.speaker)).size<2) throw new Error("Add dialogue for at least two speakers.");
  if(turns.length>40) throw new Error("Use 40 speaking turns or fewer per generation.");
  return turns;
}
function updatePodcastCount(){ $("podcast-count").textContent=$("podcast-script").value.length.toLocaleString()+" / 10,000 characters"; }
$("podcast-script").oninput=updatePodcastCount;updatePodcastCount();
function writeWav(buffers) {
  const sampleRate=24000, total=buffers.reduce((sum,b)=>sum+b.length,0), result=new ArrayBuffer(44+total*2), view=new DataView(result);
  const ascii=(offset,text)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));};
  ascii(0,"RIFF");view.setUint32(4,36+total*2,true);ascii(8,"WAVE");ascii(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);ascii(36,"data");view.setUint32(40,total*2,true);
  let offset=44;for(const b of buffers) for(const sample of b){view.setInt16(offset,Math.max(-1,Math.min(1,sample))*32767,true);offset+=2;}return new Blob([result],{type:"audio/wav"});
}
async function makePodcast(turns,speakers){
  const ctx=new AudioContext({sampleRate:24000}), buffers=[],segments=[];let elapsed=0;
  try {
    for(let i=0;i<turns.length;i++){
      $("podcast-progress").value=Math.round(i/turns.length*100);$("podcast-progress-label").textContent=`Completed ${i} of ${turns.length} speaking turns`;
      const t=turns[i],voice=speakers.find(s=>s.name===t.speaker).voice;
      const r=await fetch("/api/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:t.text,voice,speed:1})});
      const result=await r.json();if(!r.ok)throw new Error(`Turn ${i+1} (${t.speaker}): `+(result.error||"Audio generation failed."));
      const raw=atob(result.audio),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));const decoded=await ctx.decodeAudioData(bytes.buffer);
      if(decoded.sampleRate!==24000)throw new Error("Audio sample rate is unsupported.");
      const samples=new Float32Array(decoded.getChannelData(0));buffers.push(samples);segments.push({speaker:t.speaker,text:t.text,start:elapsed,duration:decoded.duration});elapsed+=decoded.duration;
    }
  } finally {await ctx.close();}
  $("podcast-progress").value=100;$("podcast-progress-label").textContent="All speaking turns complete";
  const blob=writeWav(buffers), url=URL.createObjectURL(blob), levels=Array(100).fill(0), counts=Array(100).fill(0), total=buffers.reduce((n,b)=>n+b.length,0);let position=0;
  for(const b of buffers){for(let i=0;i<b.length;i++,position++){const k=Math.min(99,Math.floor(position/total*100));levels[k]+=b[i]*b[i];counts[k]++;}}for(let i=0;i<100;i++)levels[i]=Math.sqrt(levels[i]/Math.max(1,counts[i]));const peak=Math.max(...levels,.001);for(let i=0;i<100;i++)levels[i]/=peak;
  const item={id:crypto.randomUUID(),text:turns.map(t=>t.speaker+": "+t.text).join("\n"),voice:"podcast",voiceName:speakers.map(s=>s.name).join(", "),speed:1,duration:elapsed,levels,segments,created:new Date().toISOString(),url,blob};registerAudio(item);return item;
}
function showPodcast(item){
  $("podcast-empty").hidden=true;$("podcast-output").hidden=false;$("podcast-audio").src=item.url;$("podcast-audio").dataset.itemId=item.id;$("podcast-transcript").hidden=true;$("podcast-ts").setAttribute("aria-pressed","false");
  $("podcast-meta").textContent=item.voiceName+" · "+item.duration.toFixed(1)+" sec · WAV";
  $("podcast-waveform").replaceChildren(...item.levels.map(v=>{const bar=node("span");bar.style.height=Math.max(3,v*60)+"px";return bar;}));
  $("podcast-timeline").replaceChildren(...(item.segments||[]).map(seg=>{const b=node("button","",seg.speaker);b.style.flex=String(Math.max(seg.duration,.01));b.title=seg.speaker+" · "+formatTime(seg.start);b.onclick=()=>{$("podcast-audio").currentTime=seg.start;$("podcast-audio").play();};return b;}));
  $("podcast-download").href=item.url;$("podcast-download").download="podcast-"+item.id.slice(0,8)+".wav";$("podcast-download").classList.remove("disabled");$("podcast-download").removeAttribute("aria-disabled");
}
$("podcast-generate").onclick=async()=>{
  let speakers,turns;try{speakers=getSpeakers();turns=parsePodcast($("podcast-script").value,speakers);}catch(e){$("podcast-message").textContent=e.message;return;}
  $("podcast-generate").disabled=true;$("podcast-progress-wrap").hidden=false;$("podcast-progress").value=0;$("podcast-message").textContent="Generating your conversation…";
  try{const item=await makePodcast(turns,speakers);showPodcast(item);$("podcast-message").textContent="Podcast ready. Download it within 30 minutes to keep it.";}catch(e){$("podcast-message").textContent=e.message;}
  finally{$("podcast-generate").disabled=false;}
};
function registerAudio(item){item.expiresAt=Date.now()+1800000;sessionAudio.unshift(item);setTimeout(()=>expireAudio(item),1800000);}
function expireAudio(item){const index=sessionAudio.indexOf(item);if(index<0)return;sessionAudio.splice(index,1);URL.revokeObjectURL(item.url);for(const [audioId,outputId,emptyId,downloadId] of [["audio","active-preview","empty-preview","download"],["podcast-audio","podcast-output","podcast-empty","podcast-download"]]){const audio=$(audioId);if(audio.dataset.itemId===item.id){audio.pause();audio.removeAttribute("src");audio.load();$(outputId).hidden=true;$(emptyId).hidden=false;$(downloadId).removeAttribute("href");$(downloadId).classList.add("disabled");$(downloadId).setAttribute("aria-disabled","true");}}if(!$("library-page").hidden)loadLibrary();}
document.addEventListener("visibilitychange",()=>{if(!document.hidden) for(const item of [...sessionAudio]) if(Date.now()>=item.expiresAt) expireAudio(item);});
function formatTime(seconds){if(!Number.isFinite(seconds))seconds=0;return Math.floor(seconds/60)+":"+String(Math.floor(seconds%60)).padStart(2,"0");}
function setTranscriptDial(prefix) {
  const panel=$(prefix+"-transcript-scroll"), children=[...panel.querySelectorAll("[data-start]")];
  if(!children.length)return;
  const top=panel.getBoundingClientRect().top+15;
  let target=children.find(el=>el.getBoundingClientRect().bottom>=top) || children[children.length-1];
  $(prefix+"-dial").textContent=formatTime(Number(target.dataset.start));
}
function renderTranscript(prefix, units, audio) {
  const panel=$(prefix+"-transcript-scroll");panel.replaceChildren();
  for(const unit of units){const el=node("button",prefix==="podcast"?"outline transcript-turn":"transcript-word",prefix==="podcast"?unit.speaker+": "+unit.text:unit.text);el.type="button";el.dataset.start=unit.start;el.title=formatTime(unit.start);el.onclick=()=>{audio.currentTime=unit.start;audio.play();};panel.append(el);}
  panel.onscroll=()=>setTranscriptDial(prefix);panel.scrollTop=0;requestAnimationFrame(()=>setTranscriptDial(prefix));
}
function blobBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error("Could not read the audio."));reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.readAsDataURL(blob);});}
async function toggleTranscript(prefix){
  const box=$(prefix+"-transcript"), audio=$(prefix==="audio"?"audio":"podcast-audio"), button=$(prefix==="audio"?"audio-ts":"podcast-ts");
  box.hidden=!box.hidden;button.setAttribute("aria-pressed",String(!box.hidden));if(box.hidden)return;
  const item=sessionAudio.find(x=>x.id===audio.dataset.itemId);
  if(!item || Date.now()>=item.expiresAt){if(item)expireAudio(item);return;}
  const status=$(prefix+"-transcript-status");
  if(item.segments){renderTranscript(prefix,item.segments,audio);status.textContent="Timestamps mark the start of each speaker turn.";return;}
  if(item.words){renderTranscript(prefix,item.words,audio);status.textContent="Word timestamps are automatically transcribed and may not be exact.";return;}
  if(item.blob.size>2900000){status.textContent="This recording is too large for word timestamps. Try a shorter recording.";return;}
  $(prefix+"-transcript-scroll").replaceChildren(); $(prefix+"-dial").textContent="0:00";
  status.textContent="Preparing word timestamps…";button.disabled=true;
  try{const b64=await blobBase64(item.blob);const response=await fetch("/api/transcribe",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({audio:b64})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not prepare timestamps.");if(Date.now()>=item.expiresAt){expireAudio(item);return;}item.words=data.words;renderTranscript(prefix,item.words,audio);status.textContent="Word timestamps are automatically transcribed and may not be exact.";}
  catch(e){status.textContent=e.message;}finally{button.disabled=false;}
}
$("audio-ts").onclick=()=>toggleTranscript("audio");$("podcast-ts").onclick=()=>toggleTranscript("podcast");
$("idea").oninput=()=>{$("idea-count").textContent=$("idea").value.length.toLocaleString()+" / 5,000 characters";};
$("content-format").onchange=()=>{const podcast=$("content-format").value==="podcast";$("content-speakers").hidden=!podcast;$("content-speaker-label").hidden=!podcast;};
$("content-tone").onchange=()=>{$("custom-tone").hidden=$("content-tone").value!=="Other";};
$("write-content").onclick=async()=>{
 const idea=$("idea").value.trim(),tone=$("content-tone").value==="Other"?$("custom-tone").value.trim():$("content-tone").value;if(!idea||!tone){$("write-message").textContent="Enter an idea and choose a tone.";return;}
 const settings={format:$("content-format").value,speakers:Number($("content-speakers").value)};
 $("write-content").disabled=true;$("write-progress").hidden=false;$("write-message").textContent="Writing your script…";
 try{const r=await fetch("/api/write",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idea,tone,format:settings.format,length:$("content-length").value,speakers:settings.speakers})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not write your script.");$("draft").value=d.text;draftSettings=settings;$("draft-panel").hidden=false;$("write-message").textContent="Your draft is ready to review. No audio has been generated.";$("draft-panel").scrollIntoView({behavior:"smooth",block:"start"});$("draft").focus({preventScroll:true});}
 catch(e){$("write-message").textContent=e.message;}finally{$("write-content").disabled=false;$("write-progress").hidden=true;}
};
$("use-draft").onclick=()=>{const text=$("draft").value.trim();if(!text){$("write-message").textContent="Add a script before continuing.";return;}if(draftSettings?.format==="podcast"){$("speaker-count").value=String(draftSettings.speakers);document.querySelectorAll(".speaker-row").forEach((row,i)=>{row.querySelector("input").value=defaultSpeakers[i];});speakerValues.forEach((speaker,i)=>{speaker.name=defaultSpeakers[i];});renderSpeakers();$("podcast-script").value=text;updatePodcastCount();navigate("podcast");}else{script.value=text;updateEditor();navigate("studio");}};

const sampleCache = new Map();
let sampleVoice = null, sampleSequence = 0;
const sampleText = "Welcome to AI Studio. Every great story begins with a voice.";
function openVoiceSample(id) {
  const voice = voices.find(v=>v.id===id); if (!voice) return;
  sampleSequence++; sampleVoice=id; $("sample-audio").pause(); $("sample-audio").removeAttribute("src"); $("sample-audio").hidden=true;
  $("sample-heading").textContent=voice.name + " voice sample"; $("sample-description").textContent=voice.description;
  $("sample-status").textContent="Generate a short sample to hear this voice."; $("sample-play").disabled=false; $("sample-play").textContent="▶ Generate sample";
  if(!$("voice-sample-dialog").open) $("voice-sample-dialog").showModal();
}
$("sample-selected").onclick=()=>openVoiceSample(selected);
$("sample-close").onclick=()=>$("voice-sample-dialog").close();
$("voice-sample-dialog").addEventListener("close",()=>{sampleSequence++;$("sample-audio").pause();$("sample-audio").removeAttribute("src");});
$("sample-play").onclick=async()=>{
  const voice=sampleVoice, sequence=sampleSequence; $("sample-play").disabled=true; $("sample-status").textContent="Generating voice sample…";
  try {
    let cached=sampleCache.get(voice);
    if(!cached || Date.now()>=cached.expires){
      const response=await fetch("/api/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:sampleText,voice,speed:1})});
      const result=await response.json(); if(!response.ok)throw new Error(result.error||"Could not generate the sample.");
      const raw=atob(result.audio || ""), bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
      if(String.fromCharCode(...bytes.slice(0,4))!=="RIFF")throw new Error("The sample audio is invalid.");
      const url=URL.createObjectURL(new Blob([bytes],{type:"audio/wav"})); cached={url,expires:Date.now()+1800000}; sampleCache.set(voice,cached);
      setTimeout(()=>{if(sampleCache.get(voice)===cached){URL.revokeObjectURL(url);sampleCache.delete(voice);if($("sample-audio").src===url){$("sample-audio").pause();$("sample-audio").removeAttribute("src");$("sample-audio").hidden=true;$("sample-status").textContent="Sample expired. Generate it again to listen.";}}},1800000);
    }
    if(sequence!==sampleSequence || !$("voice-sample-dialog").open)return;
    $("sample-audio").src=cached.url; $("sample-audio").hidden=false; $("sample-status").textContent="Sample ready. Press play to listen."; $("sample-play").textContent="✓ Sample ready";
  } catch(e){if(sequence===sampleSequence)$("sample-status").textContent=e.message;}
  finally {if(sequence===sampleSequence)$("sample-play").disabled=false;}
};
