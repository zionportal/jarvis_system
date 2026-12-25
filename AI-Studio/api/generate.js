const {allowAudio}=require('./_lib/session');
const voices = new Set(["Zephyr","Puck","Charon","Kore","Fenrir","Leda","Orus","Aoede","Callirrhoe","Autonoe","Enceladus","Iapetus","Umbriel","Algieba","Despina","Erinome","Algenib","Rasalgethi","Laomedeia","Achernar","Alnilam","Schedar","Gacrux","Pulcherrima","Achird","Zubenelgenubi","Vindemiatrix","Sadachbia","Sadaltager","Sulafat"]);
module.exports = async function(req,res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({error:"Method not allowed"});
  const origin = req.headers.origin;
  if (!origin || origin !== `https://${req.headers.host}`) return res.status(403).json({error:"Invalid request origin"});
  if (!await allowAudio(req,res)) return;
  const {text,voice,speed,turns,hostVoice,guestVoice} = req.body || {};
  const isPodcast = Array.isArray(turns);
  if (isPodcast) {
    if (!voices.has(hostVoice) || !voices.has(guestVoice) || turns.length < 2 || turns.length > 100 || turns.some(t => !t || !["Host","Guest"].includes(t.speaker) || typeof t.text !== "string" || !t.text.trim()) || turns.reduce((n,t) => n + t.text.length,0) > 10000 || !turns.some(t => t.speaker === "Host") || !turns.some(t => t.speaker === "Guest")) return res.status(400).json({error:"Provide valid Host and Guest dialogue with two voices."});
  } else if (typeof text !== "string" || !text.trim() || text.length > 10000 || !voices.has(voice) || typeof speed !== "number" || speed < .6 || speed > 1.5) return res.status(400).json({error:"Invalid script, voice or speed"});
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({error:"The audio service key is not configured in this Vercel project."});
  const style = speed < .9 ? "slower" : speed > 1.1 ? "faster" : "moderate";
  const content = isPodcast ? turns.map(t => ({type:"text",text:t.text,annotations:[{type:"speech_metadata",speaker:t.speaker,style:"Natural conversational podcast delivery."}]})) : [{type:"text",text,annotations:[{type:"speech_metadata",style:`Natural narration at a ${style} pace.`}]}];
  const speech_config = isPodcast ? {speakers:[{speaker:"Host",voice:hostVoice},{speaker:"Guest",voice:guestVoice}]} : [{voice}];
  const body = {model:"gemini-3.8-flash-tts",input:[{type:"user_input",content}],response_format:{type:"audio"},generation_config:{speech_config}};
  try {
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":process.env.GEMINI_API_KEY},body:JSON.stringify(body),signal:AbortSignal.timeout(110000)});
    if (!upstream.ok) {
      const problem = await upstream.json().catch(() => ({}));
      const msg = String(problem.error?.message || "").toLowerCase();
      const reason = msg.includes("leaked") ? "Google reports this key was leaked and must be replaced." : msg.includes("api key not valid") || msg.includes("api key invalid") ? "Google reports the API key is invalid." : msg.includes("api has not been used") || msg.includes("api is disabled") ? "Google reports the API is disabled for this project." : msg.includes("permission") || msg.includes("access") ? "Google reports the key or project lacks permission." : "Check the API key, Google project access and quota.";
      return res.status(502).json({error:`Audio request failed (HTTP ${upstream.status}). ${reason}`});
    }
    const data=await upstream.json();
    const audio=(data.steps||[]).filter(s=>s.type==="model_output").flatMap(s=>s.content||[]).filter(p=>p.type==="audio"&&p.data).pop();
    if (!audio) return res.status(502).json({error:"The audio service returned no audio."});
    return res.status(200).json({audio:audio.data});
  } catch (_) { return res.status(502).json({error:"Audio request failed or timed out."}); }
};
