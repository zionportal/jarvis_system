// A single encrypted unread page. The bridge can replace its ciphertext or
// resume from it. Only a verified Studio owner with RLS access can open it.
const {createHash,timingSafeEqual}=require('node:crypto');
const {inflateSync}=require('node:zlib');
const {supa}=require('./session');
const relay=require('./relay');
const table='/rest/v1/ai_studio_inbox?singleton=eq.true';
const MAX_BOX=3600000, MAX_PAGE=1900000, MAX_AGE=180000;

async function sync(body,res){
  const {op,checked,revision,box='',proof}=body;
  const rejected=()=>res.status(403).json({error:'Connector authentication required.'});
  if(!['resume','save','touch','clear'].includes(op)||
      !Number.isSafeInteger(checked)||Math.abs(Date.now()-checked)>60000||
      !Number.isSafeInteger(revision)||revision<0||revision>checked||
      typeof box!=='string'||box.length>MAX_BOX||
      (op==='save'?(revision!==checked||box.length<40):!!box)||
      (op==='touch'?revision===0:op!=='save'&&revision!==0)||
      typeof proof!=='string'||!/^[a-f0-9]{64}$/.test(proof))return rejected();
  const digest=createHash('sha256').update(box).digest('hex');
  const expected=relay.derive(relay.secret(),'inbox/v1/'+[op,checked,revision,digest].join('/'));
  if(!timingSafeEqual(expected,Buffer.from(proof,'hex')))return rejected();

  // No client-controlled path, owner, column list, SQL or returned service key.
  const url=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
  const apikey=process.env.SUPABASE_SECRET_KEY;
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!apikey?.startsWith('sb_secret_'))
    throw Error('Inbox storage unavailable.');
  const init={headers:{apikey,'Content-Type':'application/json',Prefer:'return=representation'},
    redirect:'error',signal:AbortSignal.timeout(9000)};
  const resume=op==='resume';
  let path=table+'&select=checked,revision';
  if(resume)path+=',box';
  else{
    // Conditional writes make concurrent or replayed publications harmless.
    path+='&checked=lt.'+checked;
    if(op==='touch')path+='&revision=eq.'+revision;
    init.method='PATCH';
    init.body=JSON.stringify(op==='touch'?{checked}:{checked,revision,box});
  }
  const response=await fetch(url+path,init);
  if(!response.ok)throw Error('Inbox storage unavailable.');
  const [row]=await response.json();
  if(!row)return res.status(409).json({error:'Resync required.'});
  return res.status(200).json(resume?{checked:row.checked,revision:row.revision,box:row.box}:{checked:row.checked});
}

async function read(user,previous){
  // A stale or unavailable page falls through to the normal live Gmail read.
  try{
    const path=table+'&checked=gte.'+(Date.now()-MAX_AGE)+'&revision=gt.0&select=checked,revision';
    const query=async suffix=>{
      const r=await supa(path+suffix,user.token,{signal:AbortSignal.timeout(2400),redirect:'error'});
      if(!r.ok)throw Error('Prepared mail unavailable');
      return (await r.json())[0];
    };
    if(Number.isSafeInteger(previous)&&previous>0){
      const current=await query('&revision=eq.'+previous);
      if(current?.revision===previous)return {unchanged:true,checked:current.checked,revision:previous};
    }
    const row=await query(',box');
    if(!row||!Number.isSafeInteger(row.checked)||row.checked>Date.now()+60000||
        row.checked<Date.now()-MAX_AGE||row.revision>row.checked)return null;
    const page=relay.open(relay.secret(),'inbox/page/v1',row.box,MAX_BOX);
    if(page.revision!==row.revision)return null;
    const raw=inflateSync(Buffer.from(page.data,'base64'),{maxOutputLength:MAX_PAGE});
    const {ids,next,rows}=JSON.parse(raw);
    if(!Array.isArray(ids)||ids.length>500||new Set(ids).size!==ids.length||
        !ids.every(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(id))||
        !Array.isArray(rows)||rows.length>ids.length||typeof next!=='string'||next.length>512||
        !rows.every(m=>ids.includes(m.id)&&m.unread===true&&typeof m.text==='string'&&
          ['attention','reply','review','routine'].includes(m.bucket)))return null;
    return {ids,next,prepared:rows,checked:row.checked,revision:row.revision};
  }catch{return null;}
}
module.exports={sync,read};
