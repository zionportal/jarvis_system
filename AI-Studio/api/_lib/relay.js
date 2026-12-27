// Encrypted, transient RPC over the project's existing Supabase Realtime transport.
// The shared Windows/Vercel secret never goes to the browser or Supabase.
const {createCipheriv,createDecipheriv,createHmac,randomBytes,randomUUID,timingSafeEqual} = require('node:crypto');
const prefix = 'ai-studio/realtime/v1/';

function secret() {
  const key = Buffer.from(process.env.AI_STUDIO_BRIDGE_KEY || '', 'base64');
  if(key.length !== 32) throw Error('Connector unavailable');
  return key;
}
function derive(key,label) {
  return createHmac('sha256',key).update(prefix+label).digest();
}
function seal(key,label,data) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',derive(key,label),iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
  return Buffer.concat([iv,ciphertext,cipher.getAuthTag()]).toString('base64');
}
function open(key,label,box,limit=65536) {
  if(typeof box!=='string'||box.length>limit) throw Error('Invalid envelope');
  const bytes=Buffer.from(box,'base64');
  const cipher=createDecipheriv('aes-256-gcm',derive(key,label),bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(-16));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8'));
}
function publicConfig() {
  const url=process.env.SUPABASE_URL?.replace(/\/$/,'');
  const key=process.env.SUPABASE_PUBLISHABLE_KEY;
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!key?.startsWith('sb_publishable_'))
    throw Error('Publishable settings unavailable');
  return {url,key};
}

// Bootstrap the installed adapter with only a public project URL and publishable key.
// Never accept this proof as owner authorization or to dispatch any operation.
function configure(body,res) {
  const {time,nonce,proof}=body;
  const key=secret();
  if(!Number.isSafeInteger(time)||Math.abs(Date.now()/1000-time)>60 ||
     typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce)||
     typeof proof!=='string'||!/^[a-f0-9]{64}$/.test(proof)||
     !timingSafeEqual(derive(key,'bootstrap/'+time+'/'+nonce),Buffer.from(proof,'hex')))
    return res.status(403).json({error:'Connector authentication required.'});
  return res.status(200).json({box:seal(key,'config',{nonce,...publicConfig()})});
}

function signTicket(service,account,query) {
  const payload=JSON.stringify({service,account,query,expires:Math.floor(Date.now()/1000)+45,nonce:randomUUID()});
  return {payload,signature:createHmac('sha256',secret()).update(payload).digest('hex')};
}

function call(ticket) {
  const key=secret();
  const config=publicConfig();
  const topic='realtime:'+derive(key,'topic').toString('hex');
  const request=JSON.parse(ticket.payload);
  // Matches bridge/relay.py. Keep non-audio limits unchanged.
  const speech=request.service==='speech';
  const maxReply=speech ? 164000 : 65536;
  const chunk=120000, maxAudio=640060;
  const url=config.url.replace('https:','wss:')+'/realtime/v1/websocket?vsn=1.0.0&apikey='+encodeURIComponent(config.key);
  return new Promise((resolve,reject)=>{
    const socket=new WebSocket(url);
    let sent=false, done=false, timer;
    const parts=new Map();
    let audioLength=0;
    function finish(value) {
      if(done) return;
      done=true;
      clearTimeout(timer);
      try { socket.close(); } catch {}
      if(value) resolve(value); else reject(Error('Connector offline'));
    }
    function limit(ms) {
      clearTimeout(timer);
      timer=setTimeout(()=>finish(),ms);
    }
    function send(event,ref,payload) {
      socket.send(JSON.stringify({topic,event,ref,join_ref:'1',payload}));
    }
    limit(6500);
    socket.onopen=()=>send('phx_join','1',{config:{
      broadcast:{ack:false,self:false},presence:{enabled:false},private:false
    }});
    socket.onmessage=event=>{
      if(done || typeof event.data!=='string'||event.data.length>maxReply+4464) return;
      try {
        const msg=JSON.parse(event.data);
        if(msg.topic!==topic) return;
        if(msg.event==='phx_error'||msg.event==='phx_close') return finish();
        if(msg.event==='phx_reply'&&msg.ref==='1'&&!sent) {
          if(msg.payload.status!=='ok') return finish();
          sent=true;
          send('broadcast','2',{type:'broadcast',event:'request',payload:{box:seal(key,'request',ticket)}});
          return;
        }
        if(msg.event!=='broadcast'||msg.payload.event!=='reply') return;
        const answer=open(key,'reply',msg.payload.payload.box,maxReply);
        if(answer.id!==request.nonce||Date.now()/1000>=request.expires) return;
        if(answer.pending) {limit(25000);return;}
        if(answer.result) return finish(answer.result);
        if(!speech || typeof answer.audioPart!=='string') return;
        const {offset,length,audioPart}=answer;
        if(!Number.isSafeInteger(length) || length<=chunk || length>maxAudio || length%4 ||
           !Number.isSafeInteger(offset) || offset<0 || offset>=length || offset%chunk ||
           audioPart.length!==Math.min(chunk,length-offset) || (audioLength && audioLength!==length)) return;
        audioLength=length;
        parts.set(offset,audioPart);
        const count=Math.ceil(length/chunk);
        if(parts.size===count) {
          const audio=Array.from({length:count},(_,i)=>parts.get(i*chunk)).join('');
          finish({audio});
        }
      } catch { /* Drop malformed and unrelated messages. */ }
    };
    socket.onclose=socket.onerror=()=>finish();
  });
}
module.exports={call,configure,derive,seal,open,secret,signTicket};
