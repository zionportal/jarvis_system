const {allowAudio}=require('./_lib/session');
module.exports = async function(req,res) {
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST")return res.status(405).json({error:"Method not allowed."});
  if(!req.headers.origin || req.headers.origin!==`https://${req.headers.host}`)return res.status(403).json({error:"Invalid request origin."});
  if (!await allowAudio(req,res)) return;
  const audio=req.body?.audio;
  if(typeof audio!=="string" || audio.length>4000000 || !/^[A-Za-z0-9+/]+=*$/.test(audio))return res.status(400).json({error:"Audio is too large or invalid for transcription."});
  if(!process.env.GEMINI_API_KEY)return res.status(503).json({error:"The audio service key is not configured."});
  try {
    const r=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":process.env.GEMINI_API_KEY},body:JSON.stringify({model:"gemini-transcribe-1",input:[{type:"audio",data:audio,mime_type:"audio/wav"}],generation_config:{transcription_config:{mode:{type:"verbatim",timestamp_granularities:["word"]}}}}),signal:AbortSignal.timeout(110000)});
    if(!r.ok)return res.status(502).json({error:`Timestamp transcription failed (HTTP ${r.status}).`});
    const data=await r.json();const words=(data.steps||[]).flatMap(s=>s.content||[]).flatMap(c=>c.annotations||[]).filter(a=>a.type==="word_info" && typeof a.text==="string" && typeof a.start_offset==="string").map(a=>({text:a.text,start:parseFloat(a.start_offset),end:parseFloat(a.end_offset)})).filter(w=>Number.isFinite(w.start));
    if(!words.length)return res.status(502).json({error:"No word timestamps were returned for this audio."});
    return res.status(200).json({words});
  } catch(_){return res.status(502).json({error:"Timestamp transcription failed or timed out."});}
};
