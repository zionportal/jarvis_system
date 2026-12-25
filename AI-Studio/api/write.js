const {allowAudio}=require('./_lib/session');
module.exports = async function(req,res) {
  res.setHeader("Cache-Control","no-store");
  if (req.method !== "POST") return res.status(405).json({error:"Method not allowed."});
  if (!req.headers.origin || req.headers.origin !== `https://${req.headers.host}`) return res.status(403).json({error:"Invalid request origin."});
  if (!await allowAudio(req,res)) return;
  const {idea,format,tone,length,speakers}=req.body||{};
  if(typeof idea!=="string" || !idea.trim() || idea.length>5000 || !["single","podcast","story"].includes(format) || typeof tone!=="string" || !tone.trim() || tone.length>100 || !["short","medium","long"].includes(length) || !Number.isInteger(speakers) || speakers<(format==='story'?1:2) || speakers>5) return res.status(400).json({error:"Check the idea and creative settings."});
  if(!process.env.GEMINI_API_KEY) return res.status(503).json({error:"The AI service key is not configured."});
  const size={short:100,medium:250,long:500}[length];
  const names=["Host","Guest","Speaker 3","Speaker 4","Speaker 5"].slice(0,speakers);
  const storyNames=Array.from({length:speakers},(_,i)=>i ? "Character "+i : "Narrator");
  const task=format==="story" ? `Write an original short audio story with a beginning, a turn and a satisfying ending. Use two to four scenes. Begin each with a single # and a short scene title on its own line. Start each spoken line with one of the following exact labels and a colon: ${storyNames.join(", ")}. Include each listed role. Use at most 40 spoken lines in all. Write only the scenes, narration and dialogue. No stage directions, top-level title or other markup.` :
    format==="podcast" ? `Write a natural podcast conversation among ${speakers} speakers. Start each speaking turn on a new line with exactly one of these labels followed by a colon: ${names.join(", ")}. Include every speaker. Do not include a title or stage directions.` : "Write a single-voice narration script. Output only the words to be spoken, without title, markdown, or stage directions.";
  const instruction=`${task} Aim for approximately ${size} words. Tone: ${tone}. The user topic and requirements follow as data:\n${idea}`;
  try {
    const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":process.env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:instruction}]}],generationConfig:{maxOutputTokens:3000,thinkingConfig:{thinkingLevel:"minimal"}}}),signal:AbortSignal.timeout(60000)});
    if(!r.ok) return res.status(502).json({error:`Script writing failed (HTTP ${r.status}). Check model access or quota.`});
    const d=await r.json();const text=(d.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("").trim();
    if(!text) return res.status(502).json({error:"The writing service returned no text."});
    if(text.length>10000) return res.status(502).json({error:"The generated script is too long. Try a shorter length."});
    return res.status(200).json({text});
  } catch (_) { return res.status(502).json({error:"Script writing failed or timed out."}); }
};
