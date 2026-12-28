// Studio authorizes the laptop. A single-use invitation gives a receiver a
// separate, limited capability. It cannot post frames, sign tickets or log in.
const {randomBytes,randomInt,timingSafeEqual}=require('node:crypto');
const {isIP}=require('node:net');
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
const lampStates=['offline','available','waiting','ready','quiet','elsewhere'];
const validHost=h=>typeof h==='string'&&/^[a-f0-9]{32}$/.test(h);

const phraseFormat=/^[A-Z][a-z]{2,6}(?: [A-Z][a-z]{2,6}){2}$/;
function offer(value){
  if(typeof value?.saved!=='boolean')throw Error();
  const result={saved:value.saved};
  if(value.tag!==undefined){
    if(!validHost(value.tag))throw Error();
    result.tag=value.tag;
    if(!value.saved){
      if(typeof value.phrase!=='string'||!phraseFormat.test(value.phrase))throw Error();
      result.phrase=value.phrase;
      if(value.temporary===true)result.temporary=true;
    }
  }
  return result;
}

const reviewViews=['events-focus','events-timeline','events-stack','events-columns'];
const validClock=c=>Array.isArray(c)&&c.length===2&&c.every(Number.isInteger)&&
  c[0]>=0&&c[0]<2147483648&&c[1]>=0&&c[1]<=330000;

// Optional metadata is limited to a visible layout and bounded pixel counts.
// Never forward text, DOM fragments, URLs, images or general device metadata.
function validGeometry(value,tv=false){
  if(!Array.isArray(value)||value.length>17||!value.every(Number.isInteger)||
     value[0]<0||value[0]>3||![0,1].includes(value[1]))return false;
  if(tv)return value.length===2;
  const [variant,,w,h,left]=value;
  if(value.length!==5+4*[2,1,3,3][variant]||w<1||h<1||w>8192||h>8192||left<0||left>24000)return false;
  for(let i=5;i<value.length;i+=4){
    const [x,y,width,height]=value.slice(i,i+4);
    if(x<0||y<0||width<1||height<1||x+width>w+1||y+height>h+1)return false;
  }
  return true;
}

async function presence(body,res,owner){
  const {hosts,desk,receipt,events,view,geometry}=body;
  const keys=['action','op','hosts'];
  if(desk!==undefined){
    if(!['ready','busy'].includes(desk)||!validHost(hosts?.tablet))return invalid(res);
    keys.push('desk');
  }
  if(receipt!==undefined){
    if(desk!=='busy'||!exact(receipt,['id','state'])||!validHost(receipt.id)||
        !['opened','declined','partial','interrupted','board-timeout','project-unavailable',
          'desk-changed','displays-changed','report-pending','board-hidden','board-unsaved','board-panels',
          'board-label','board-market','board-tracker','board-keyword','board-plan','board-frame'].includes(receipt.state))return invalid(res);
    keys.push('receipt');
  }
  if(events!==undefined){
    if(receipt!==undefined||!validHost(hosts?.tv)||!validHost(hosts?.tablet)||
        !(desk==='ready'&&events==='ready'||desk==='busy'&&validHost(events)))return invalid(res);
    keys.push('events');
  }
  if(view!==undefined){
    if(desk!=='busy'||events!==undefined||receipt!==undefined||
       ![...reviewViews,'campaign'].includes(view))return invalid(res);
    keys.push('view');
  }
  if(geometry!==undefined){
    if(!validGeometry(geometry)||reviewViews[geometry[0]]!==view)return invalid(res);
    keys.push('geometry');
  }
  if(!exact(body,keys)||!hosts||Array.isArray(hosts)||typeof hosts!=='object'||
      Object.entries(hosts).some(([z,h])=>!zones.includes(z)||!validHost(h)))return invalid(res);
  try{
    const msg={op:'presence',hosts};
    if(owner)msg.owner=owner;
    if(owner&&desk)msg.desk=desk;
    if(owner&&receipt)msg.receipt=receipt;
    if(owner&&events)msg.events=events;
    if(owner&&view)msg.view=view;
    if(owner&&geometry)msg.geometry=geometry;
    const data=await forward(msg);
    if(data?.state!=='ok'||zones.some(z=>!lampStates.includes(data[z])||
        (!hosts[z]&&['ready','quiet','waiting'].includes(data[z]))))return offline(res);
    const result={tv:data.tv,tablet:data.tablet};
    if(owner&&data.home)result.home={tv:offer(data.home.tv),tablet:offer(data.home.tablet)};
    if(owner&&desk==='ready'&&validHost(hosts.tablet)&&validHost(data.roy)&&
        Object.keys(hosts).every(z=>result[z]==='ready'&&result.home?.[z]?.saved))result.roy=data.roy;
    if(owner&&events==='ready'&&!result.roy&&validHost(data.events)&&
        zones.every(z=>result[z]==='ready'&&result.home?.[z]?.saved))result.events=data.events;
    if(result.events&&validClock(data.reviewClock))result.reviewClock=data.reviewClock;
    return res.status(200).json(result);
  }catch{return offline(res);}
}

// The network filters requests. Only a signed-in owner can approve a specific
// display, and Jupiter checks its saved fingerprint on every fresh connection.
function atHome(headers){
  const address=headers?.['x-vercel-forwarded-for'],tag=process.env.AI_STUDIO_HOME_TAG;
  return process.env.VERCEL==='1'&&typeof address==='string'&&isIP(address)&&
    typeof tag==='string'&&/^[a-f0-9]{64}$/.test(tag)&&
    timingSafeEqual(relay.derive(relay.secret(),'screens/home/v1/'+address),Buffer.from(tag,'hex'));
}
function homeService(headers){
  return headers?.host==='jupiter-voice-studio.vercel.app'&&atHome(headers);
}
const deviceLabel='screens/home-device/v1';
const lifetime=179*86400;
const bursts=new Map();

// This sealed identity is useless as a viewer grant. A new or expired identity
// always needs a new match. No hardware ID or installer credential enters Studio.
function identity(zone,ticket){
  const now=Math.floor(Date.now()/1000);
  if(ticket){
    try{
      const data=relay.open(relay.secret(),deviceLabel,ticket,320);
      if(data.zone===zone&&typeof data.serial==='string'&&/^[a-f0-9]{64}$/.test(data.serial)&&
         Number.isSafeInteger(data.until)&&data.until>now&&data.until<=now+lifetime+60)
        return {ticket,...data};
    }catch{ /* A missing or invalid ticket can only request a fresh match. */ }
  }
  const data={zone,serial:randomBytes(32).toString('hex'),until:now+lifetime};
  return {ticket:relay.seal(relay.secret(),deviceLabel,data),...data};
}
async function hello(body,res,headers){
  const {zone,temporary=false}=body;
  if(!exact(body,['op','zone',...(Object.hasOwn(body,'ticket')?['ticket']:[]),
                  ...(Object.hasOwn(body,'temporary')?['temporary']:[])])||!zones.includes(zone)||
     typeof temporary!=='boolean'||(Object.hasOwn(body,'ticket')&&
     (typeof body.ticket!=='string'||body.ticket.length>320)))return invalid(res);
  if(!homeService(headers))return res.status(204).end();
  // A normal receiver asks once per 20 seconds. Bound bursts before opening
  // a relay connection, with room for a launch, retries and manual reloads.
  const now=Date.now();
  let burst=bursts.get(zone);
  if(!burst||now>=burst.end)bursts.set(zone,burst={end:now+20000,count:0});
  if(++burst.count>8)return res.status(204).end();
  const {ticket,serial,until}=identity(zone,body.ticket);
  const device=relay.derive(relay.secret(),'screens/device/v1/'+zone+'/'+serial).toString('hex');
  const viewer=randomBytes(32).toString('hex');
  const row=await forward({op:'hello',zone,device,viewer,until,temporary});
  if(!['match','remembered','manual','connect'].includes(row?.state))return res.status(204).end();
  const result={state:row.state,ticket};
  if(row.state==='match'){
    if(typeof row.phrase!=='string'||!phraseFormat.test(row.phrase))return res.status(204).end();
    result.phrase=row.phrase;
  }
  if(row.state==='connect'){
    const end=Math.min(Date.now()+8*3600000,until*1000);
    result.access=relay.seal(relay.secret(),label,{zone,viewer,end,home:true});
  }
  return res.status(200).json(result);
}

// Older apps announce an anonymous hint only.
const lastHint=new Map();
async function available(body,res,headers){
  const {zone}=body;
  if(headers?.['x-ava-home']==='1'){
    try{return await hello(body,res,headers);}catch{return res.status(204).end();}
  }
  if(!exact(body,['op','zone'])||!zones.includes(zone))return invalid(res);
  try{
    if(atHome(headers)&&Date.now()-(lastHint.get(zone)||0)>=10000){
      lastHint.set(zone,Date.now());
      await forward({op:'available',zone});
    }
  }catch{ /* No response data or retry loop for unauthenticated hints. */ }
  return res.status(204).end();
}

async function homeCommand(body,res,owner){
  const {op,zone,tag}=body,forget=op==='forget';
  if(!owner)return error(res,403,'Use the signed-in desktop at home.');
  if(!zones.includes(zone)||!exact(body,['action','op','zone',...(forget?[]:['tag'])])||
     (!forget&&!validHost(tag)))return invalid(res);
  try{
    const host=randomBytes(16).toString('hex');
    const result=await forward({op,zone,owner,...(forget?{}:{tag,host})});
    if(result?.state==='busy')return error(res,409,'This display is already in use.');
    if(result?.state==='expired')return error(res,410,forget?
      'Removal not confirmed. Retry Forget before restarting Jupiter.':'The display changed. Check the screen again.');
    if(result?.state!=='ok')return offline(res);
    return res.status(200).json(forget?{ok:true}:{host});
  }catch{return offline(res);}
}

async function host(body,res,headers,userId){
  const {zone,op,host,verify,frame,delta}=body;
  if(['presence','remember','resume','forget'].includes(op)){
    // Electron selects the primary desk UI only. workspace.js verifies the owner.
    const owner=userId&&/\bElectron\/\d/i.test(headers?.['user-agent'])&&homeService(headers)
      ?relay.derive(relay.secret(),'screens/owner/v1/'+userId).toString('hex'):null;
    return op==='presence'?presence(body,res,owner):homeCommand(body,res,owner);
  }
  if(!zones.includes(zone)||typeof op!=='string'||!Object.hasOwn(fields,op)||
      !exact(body,['action','op','zone',...fields[op],...(op==='show'&&typeof body.reviewed==='boolean'?['reviewed']:[])])||
      (op!=='start'&&!validHost(host))||
      (op==='approve'&&!(typeof verify==='string'&&/^[0-9]{4}$/.test(verify)))||
      (op==='page'&&![1,-1].includes(delta))||(op==='show'&&!validFrame(frame)))return invalid(res);
  try {
    const {action,...msg}=body;
    if(op==='start'){
      msg.host=randomBytes(16).toString('hex');
      msg.code=invitation(zone,String(randomInt(100)).padStart(2,'0'),Math.floor(Date.now()/60000));
    }
    const row=await forward(msg);
    if(row?.state==='reset'&&op==='show'){
      // Older controllers do not understand a reset and must not park a view.
      if(body.reviewed===false)return res.status(200).json({ok:false,reset:true});
      return error(res,409,'The display reconnected. Review sharing again.');
    }
    if(row?.state==='busy')return error(res,409,'This screen is in use. Disconnect it first or wait for its session to expire.');
    if(row?.state==='unconfirmed')return error(res,409,'Check the four digits on the display.');
    if(row?.state==='offline')return error(res,410,'The display did not confirm receipt. Please pair again.');
    if(row?.state==='expired')return ended(res);
    if(row?.state!=='ok')return offline(res);
    if(op==='start')return res.status(200).json({host:msg.host,code:msg.code,qr:row.qr||null});
    if(op==='check')return res.status(200).json({connected:row.connected===true,verify:row.verify||null,reset:row.reset===true});
    return res.status(200).json({ok:true});
  }catch{return offline(res);}
}

// The viewer never receives an owner session, a Supabase key or a connector ticket.
// Use the authenticated relay envelope with a distinct, direction-specific label.
const label='screens/reader/v1';
async function viewer(body,res,headers){
  const {op,zone,code,access,after}=body||{};
  if(op==='available')return available(body,res,headers);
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
  const hasGeometry=Object.hasOwn(body,'geometry');
  if(!['listen','leave'].includes(op)||!exact(body,op==='listen'?['op','access','after',...(hasGeometry?['geometry']:[])]:['op','access'])||
     (op==='listen'&&(!Number.isInteger(after)||after<0||after>2147483647)))return invalid(res);
  let grant;
  try{ grant=relay.open(relay.secret(),label,access,512); }catch{return ended(res);}
  if(!zones.includes(grant.zone)||!(grant.end>Date.now())||(grant.home&&!homeService(headers)))return ended(res);
  try{
    if(hasGeometry&&(!grant.home||!validGeometry(body.geometry,grant.zone==='tv')))return invalid(res);
    const row=await forward({op,zone:grant.zone,viewer:grant.viewer,...(op==='listen'?{after}:{}),
      ...(hasGeometry?{geometry:body.geometry}:{})});
    if(row?.state==='closed')return res.status(200).json({state:'closed',revision:0});
    if(!['waiting','ready','clear','idle','show'].includes(row?.state)||!Number.isInteger(row.revision))return offline(res);
    const out={state:row.state,revision:row.revision};
    if(row.state==='show'){
      if(!validFrame(row.frame)||!Number.isInteger(row.page))return offline(res);
      Object.assign(out,{frame:row.frame,page:row.page});
      if(grant.home&&validClock(row.reviewClock)){
        // The tablet's reader can upgrade inside an older receiver shell.
        if(grant.zone==='tablet')out.frame={...row.frame,reviewClock:row.reviewClock};
        else out.reviewClock=row.reviewClock;
      }
    }
    return res.status(200).json(out);
  }catch{return offline(res);}
}
module.exports={host,viewer};
