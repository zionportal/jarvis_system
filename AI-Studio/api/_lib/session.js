// Studio makes all Supabase requests on the server. Only this origin can renew
// the current browser's session. Never send Supabase credentials in a response body.
const OWNER=()=> (process.env.AI_STUDIO_OWNER_EMAIL||'').trim().toLowerCase();
const ACCESS='__Host-studio-access', REFRESH='__Host-studio-renew';
const MONTH=30*24*60*60;

async function supa(path,token,init={}) {
  const url=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
  const key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY;
  if(!url||!key)throw Error('Database settings are not configured.');
  return fetch(url+path,{...init,headers:{apikey:key,Authorization:'Bearer '+(token||key),
    'Content-Type':'application/json',...init.headers},signal:init.signal||AbortSignal.timeout(15000)});
}

function owner(user) {
  return !!OWNER() && !!user?.id && !!user.email_confirmed_at &&
    user.email?.trim().toLowerCase()===OWNER() && user.app_metadata?.ai_studio_role==='super_admin';
}
function cookie(req,name) {
  const pair=(req.headers.cookie||'').split(/;\s*/).find(item=>item.startsWith(name+'='));
  try{return pair?decodeURIComponent(pair.slice(name.length+1)):'';}catch{return '';}
}
function setCookies(res,session={}) {
  const make=(name,value,age)=>name+'='+encodeURIComponent(value||'')+
    '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+(value?age:0);
  const seconds=Math.min(3600,Math.max(1,Math.floor(Number(session.expires_in)||3600)));
  res.setHeader('Set-Cookie',[make(ACCESS,session.access_token,seconds),make(REFRESH,session.refresh_token,MONTH)]);
}
async function verify(token) {
  if(!token||!OWNER())return null;
  const r=await supa('/auth/v1/user',token);
  if(!r.ok) {
    if([400,401,403].includes(r.status))return null;
    throw Error('Account temporarily unavailable.');
  }
  const user=await r.json();
  if(!owner(user))return null;
  return {id:user.id,email:user.email,role:user.app_metadata.ai_studio_role,token};
}
function bearer(req) {
  return /^Bearer (.+)$/.exec(req.headers.authorization||'')?.[1];
}
function identity(req) {
  return verify(bearer(req)||cookie(req,ACCESS));
}
async function exchange(type,params) {
  const r=await supa('/auth/v1/token?grant_type='+type,null,{method:'POST',body:JSON.stringify(params)});
  if(!r.ok){
    if([400,401,403,422].includes(r.status))return null;
    throw Error('Account temporarily unavailable.');
  }
  const session=await r.json();
  if(!owner(session.user)||!session.access_token||!session.refresh_token)return null;
  return session;
}

async function authenticate(req,res) {
  const {action,email,password}=req.body;
  const result=signedIn=>res.status(200).json({signedIn});
  const reject=error=>res.status(401).json({error});
  if(action==='logout'){
    setCookies(res);
    // Scope sign-out to this browser. Never end the owner's other sessions.
    const access=cookie(req,ACCESS), renew=cookie(req,REFRESH);
    let token=access;
    if(!token && renew)token=(await exchange('refresh_token',{refresh_token:renew}))?.access_token;
    if(token){
      const r=await supa('/auth/v1/logout?scope=local',token,{method:'POST'});
      if(!r.ok && ![401,403,404].includes(r.status))throw Error('Sign-out failed.');
    }
    return result(false);
  }
  let session;
  if(action==='password-login'){
    if(typeof email!=='string'||!email||typeof password!=='string'||email.length>254||
       password.length>128||email.trim().toLowerCase()!==OWNER())return reject('Email or password is incorrect.');
    session=await exchange('password',{email:email.trim(),password});
    if(!session)return reject('Email or password is incorrect.');
  }else if(action==='link-session'){
    // Exchange only the renewal grant from the email callback. The returned
    // identity, including the trusted owner role, comes directly from Supabase.
    const renewal=req.body.renewal;
    if(typeof renewal==='string'&&renewal&&renewal.length<=2048){
      session=await exchange('refresh_token',{refresh_token:renewal});
    }
    if(!session)return reject('This sign-in link is invalid or expired. Request another link.');
  }else if(action==='restore'){
    const access=cookie(req,ACCESS), refresh=cookie(req,REFRESH);
    if(await verify(access))return res.status(200).json({signedIn:true,renewable:!!refresh});
    if(refresh)session=await exchange('refresh_token',{refresh_token:refresh});
    // Migrate a still-valid older tab for the remainder of its access grant.
    if(!session && !refresh && !access && bearer(req) && await verify(bearer(req))){
      session={access_token:bearer(req)};
    }
    if(!session){
      if(refresh||access)setCookies(res);
      return result(false);
    }
  }else throw Error('Unsupported authentication action.');
  setCookies(res,session);
  if(action==='restore')return res.status(200).json({signedIn:true,renewable:!!session.refresh_token});
  return result(true);
}
// Like the workspace routes, never dispatch usage-bearing work before owner verification.
async function allowAudio(req,res) {
  try {
    if(await identity(req))return true;
    res.status(401).json({error:'Sign in as the Studio owner to use audio.'});
  } catch {
    res.status(503).json({error:'Could not check your sign-in. No audio request was sent.'});
  }
  return false;
}
module.exports={OWNER,supa,identity,authenticate,allowAudio};
