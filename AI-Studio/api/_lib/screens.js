// Studio authorizes the laptop. A single-use invitation gives a receiver a
// separate, limited capability. It cannot post frames, sign tickets or log in.
const {randomBytes,randomInt,timingSafeEqual}=require('node:crypto');
const relay=require('./relay');
const zones=['tv','tablet'];
const kinds=['radar','day','mail','email','contacts','calendar','cabinet','campaign','research','study','income','audio'];
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const text=(s,n)=>typeof s==='string'&&s.length<=n&&!/[\x00-\x1f\x7f]/.test(s);
function validFrame(f){
  return exact(f,['kind','title','subtitle','sections'])&&kinds.includes(f.kind)&&
    text(f.title,120)&&text(f.subtitle,180)&&Array.isArray(f.sections)&&
    f.sections.length>0&&f.sections.length<=10&&f.sections.every(s=>
      (exact(s,['title','lines'])||exact(s,['title','subtitle','lines'])&&text(s.subtitle,180))&&
      text(s.title,120)&&Array.isArray(s.lines)&&s.lines.length>0&&s.lines.length<=12&&s.lines.every(l=>text(l,600)))&&
    JSON.stringify(f).length<=20000&&Buffer.byteLength(JSON.stringify(f))<=40000;
}

// Filter mistyped/expired codes here before calling Jupiter. Jupiter checks the
// exact outstanding code, consumes it once, then requires laptop verification.
function invitation(zone,seed,minute){
  const bytes=relay.derive(relay.secret(),'screens/code/v1/'+zone+'/'+minute+'/'+seed);
  return seed+String(bytes.readUIntBE(0,6)%1000000).padStart(6,'0');
}
function validCode(zone,code){
  if(typeof code!=='string'||!/^[0-9]{8}$/.test(code))return false;
  let ok=false;
  for(let age=0;age<=3;age++){
    const expected=invitation(zone,code.slice(0,2),Math.floor(Date.now()/60000)-age);
    if(timingSafeEqual(Buffer.from(code),Buffer.from(expected)))ok=true;
  }
  return ok;
}
const forward=msg=>relay.call(relay.signTicket(msg.op==='listen'?'screen-wait':'screen-pair','local',JSON.stringify(msg)));
const error=(res,code,message)=>res.status(code).json({error:message});
const offline=res=>error(res,503,'Check the Jupiter connection and try again.');
const ended=res=>error(res,410,'Connection ended. Make a new code on the laptop.');
const invalid=res=>error(res,400,'Invalid display request.');
const fields={start:[],approve:['host','verify'],show:['host','frame'],page:['host','delta'],
              check:['host'],clear:['host'],stop:['host']};

async function host(body,res){
  const {zone,op,host,verify,frame,delta}=body;
  if(!zones.includes(zone)||typeof op!=='string'||!Object.hasOwn(fields,op)||
      !exact(body,['action','op','zone',...fields[op]])||
      (op!=='start'&&!(typeof host==='string'&&/^[a-f0-9]{32}$/.test(host)))||
      (op==='approve'&&!(typeof verify==='string'&&/^[0-9]{4}$/.test(verify)))||
      (op==='page'&&![1,-1].includes(delta))||(op==='show'&&!validFrame(frame)))return invalid(res);
  try {
    const {action,...msg}=body;
    if(op==='start'){
      msg.host=randomBytes(16).toString('hex');
      msg.code=invitation(zone,String(randomInt(100)).padStart(2,'0'),Math.floor(Date.now()/60000));
    }
    const row=await forward(msg);
    if(row?.state==='busy')return error(res,409,'This screen is in use. Disconnect it first or wait for its session to expire.');
    if(row?.state==='unconfirmed')return error(res,409,'Check the four digits on the display.');
    if(row?.state==='offline')return error(res,410,'The display did not confirm receipt. Please pair again.');
    if(row?.state==='expired')return ended(res);
    if(row?.state!=='ok')return offline(res);
    if(op==='start')return res.status(200).json({host:msg.host,code:msg.code,qr:row.qr||null});
    if(op==='check')return res.status(200).json({connected:row.connected===true,verify:row.verify||null});
    return res.status(200).json({ok:true});
  }catch{return offline(res);}
}

// The viewer never receives an owner session, a Supabase key or a connector ticket.
// Use the authenticated relay envelope with a distinct, direction-specific label.
const label='screens/reader/v1';
async function viewer(body,res){
  const {op,zone,code,access,after}=body||{};
  if(op==='join'){
    if(!exact(body,['op','zone','code'])||!zones.includes(zone))return invalid(res);
    try{
      if(!validCode(zone,code))return ended(res);
      const viewer=randomBytes(32).toString('hex');
      const row=await forward({op,zone,code,viewer});
      if(row?.state==='expired')return ended(res);
      if(row?.state!=='ok'||!/^\d{4}$/.test(row.verify))return offline(res);
      const grant={zone,viewer,end:Date.now()+8*3600000};
      return res.status(200).json({access:relay.seal(relay.secret(),label,grant),verify:row.verify});
    }catch{return offline(res);}
  }
  if(!['listen','leave'].includes(op)||!exact(body,op==='listen'?['op','access','after']:['op','access'])||
     (op==='listen'&&(!Number.isInteger(after)||after<0||after>2147483647)))return invalid(res);
  let grant;
  try{ grant=relay.open(relay.secret(),label,access,512); }catch{return ended(res);}
  if(!zones.includes(grant.zone)||!(grant.end>Date.now()))return ended(res);
  try{
    const row=await forward({op,zone:grant.zone,viewer:grant.viewer,...(op==='listen'?{after}:{})});
    if(row?.state==='closed')return res.status(200).json({state:'closed',revision:0});
    if(!['waiting','ready','clear','idle','show'].includes(row?.state)||!Number.isInteger(row.revision))return offline(res);
    const out={state:row.state,revision:row.revision};
    if(row.state==='show'){
      if(!validFrame(row.frame)||!Number.isInteger(row.page))return offline(res);
      Object.assign(out,{frame:row.frame,page:row.page});
    }
    return res.status(200).json(out);
  }catch{return offline(res);}
}
module.exports={host,viewer};
