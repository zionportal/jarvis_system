// Owner-scoped, fixed-shape Cabinet operations. The browser never supplies an
// owner id or PostgREST path; all database calls use the verified user token.
const {supa}=require('./session');

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FOLDERS='/rest/v1/ai_studio_cabinet_folders';
const ITEMS='/rest/v1/ai_studio_cabinet_items';
const ITEM_FIELDS='id,kind,title,body,url,done,revision,position,created_at';
const MAX_REVISION=2147483646;

function result(res,status,value){return res.status(status).json(value);}
function invalid(res){return result(res,400,{error:'Invalid Cabinet request.'});}
function unavailable(res){return result(res,503,{error:'Cabinet storage is unavailable. Try again shortly.'});}
function conflict(res){return result(res,409,{error:'This Cabinet item changed or is no longer available. Refresh and try again.'});}
function plain(body){return !!body&&typeof body==='object'&&!Array.isArray(body);}
function exact(body,keys){return plain(body)&&Object.keys(body).sort().join('\0')===keys.slice().sort().join('\0');}
function uuid(value){return typeof value==='string'&&UUID.test(value);}
function title(value){return typeof value==='string'&&value.trim().length>0&&value.trim().length<=160&&!value.includes('\0');}
function bodyText(value){return typeof value==='string'&&value.length<=10000&&!value.includes('\0');}
function rowFrom(data){return Array.isArray(data)&&data.length===1?data[0]:null;}
function safeUrl(value){
  if(typeof value!=='string'||value.length<9||value.length>2048||!/^https:\/\//i.test(value)||/[\s\0]/.test(value))return '';
  try{
    const parsed=new URL(value);
    return parsed.protocol==='https:'&&!!parsed.hostname&&!parsed.username&&!parsed.password?value:'';
  }catch{return '';}
}
async function json(response){return response.json().catch(()=>null);}
function databaseError(response){return [400,401,403,409].includes(response.status)?'conflict':'unavailable';}

async function readFolders(user){
  const response=await supa(FOLDERS+'?select=id,cabinet,title,summary&order=cabinet.asc,title.asc',user.token,
    {redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('database');
  const data=await json(response);
  if(!Array.isArray(data))throw Error('database');
  return {folders:data.map(({id,cabinet,title,summary})=>({id,cabinet,title,summary}))};
}

async function openFolder(folderId,user,overview=false){
  const folderResponse=await supa(FOLDERS+'?id=eq.'+folderId+'&select=id&limit=1',user.token,
    {redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!folderResponse.ok)throw Error('database');
  if(!rowFrom(await json(folderResponse)))return null;
  const fields=overview?'kind,title,url,done,position,revision,created_at,saved_at':ITEM_FIELDS;
  const path=ITEMS+'?folder_id=eq.'+folderId+
    '&select='+fields+'&order=position.asc,created_at.asc,id.asc';
  const response=await supa(path,user.token,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('database');
  const data=await json(response);
  if(!Array.isArray(data))throw Error('database');
  if(overview){
    // Project-wide reads never return note bodies, contact details or destinations.
    return {linked:!!projectRoot(data),items:data.map(({kind,title,done,position,revision,created_at,saved_at})=>
      ({kind,title,done,revision,created_at:position<0?null:created_at,saved_at}))};
  }
  return {items:data.map(item=>({...item,url:safeUrl(item.url)}))};
}

async function existing(id,user){
  const path=ITEMS+'?id=eq.'+id+'&owner_id=eq.'+user.id+'&select='+ITEM_FIELDS+',folder_id';
  const response=await supa(path,user.token,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('database');
  return rowFrom(await json(response));
}

async function add(body,user,res){
  if(!exact(body,['action','folderId','id','kind','title','body'])||
      !uuid(body.folderId)||!uuid(body.id)||!['note','task'].includes(body.kind)||
      !title(body.title)||!bodyText(body.body))return invalid(res);
  const row={id:body.id,owner_id:user.id,folder_id:body.folderId,kind:body.kind,
    title:body.title.trim(),body:body.body,done:false,revision:1,position:100};
  const response=await supa(ITEMS+'?select='+ITEM_FIELDS,user.token,{method:'POST',redirect:'error',
    headers:{Prefer:'return=representation'},body:JSON.stringify(row),signal:AbortSignal.timeout(10000)});
  if(response.ok){
    const item=rowFrom(await json(response));
    return item?result(res,200,{item}):unavailable(res);
  }
  if(response.status!==409)return result(res,databaseError(response)==='conflict'?409:503,
    {error:'This Cabinet item could not be saved. Refresh and try again.'});
  // A caller-generated id makes retry after a lost response idempotent. Never
  // treat a different payload or an inaccessible id as the same creation.
  const prior=await existing(body.id,user);
  if(prior&&prior.folder_id===body.folderId&&prior.kind===body.kind&&
      prior.title===row.title&&prior.body===row.body&&prior.url===''&&prior.revision===1&&
      prior.done===false&&prior.position===100){
    const {folder_id,...item}=prior;
    return result(res,200,{item});
  }
  return conflict(res);
}

async function update(body,user,res){
  const task=exact(body,['action','folderId','id','revision','done']);
  const note=exact(body,['action','folderId','id','revision','title','body']);
  if((!task&&!note)||!uuid(body.folderId)||!uuid(body.id)||
      !Number.isSafeInteger(body.revision)||body.revision<1||body.revision>MAX_REVISION||
      task&&typeof body.done!=='boolean'||note&&(!title(body.title)||!bodyText(body.body)))return invalid(res);
  const kind=task?'task':'note';
  const patch=task?{done:body.done,revision:body.revision+1}:
    {title:body.title.trim(),body:body.body,revision:body.revision+1};
  const path=ITEMS+'?id=eq.'+body.id+'&folder_id=eq.'+body.folderId+
    '&owner_id=eq.'+user.id+'&kind=eq.'+kind+'&revision=eq.'+body.revision+'&select='+ITEM_FIELDS;
  const response=await supa(path,user.token,{method:'PATCH',redirect:'error',
    headers:{Prefer:'return=representation'},body:JSON.stringify(patch),signal:AbortSignal.timeout(10000)});
  if(!response.ok){
    if(databaseError(response)==='conflict')return conflict(res);
    return unavailable(res);
  }
  const item=rowFrom(await json(response));
  return item?result(res,200,{item}):conflict(res);
}

function projectRoot(items){
  const roots=items.filter(i=>i.kind==='link'&&i.title.trim().toLowerCase()==='project folder');
  const root=roots.length===1 && /^https:\/\/drive\.google\.com\/drive\/folders\/([a-zA-Z0-9_-]{10,128})\/?$/.exec(roots[0].url);
  return root?root[1]:null;
}

async function driveIndex(items,read,res,branch){
  let root=projectRoot(items);
  if(!root)return result(res,404,{error:'A single reviewed Drive folder is required.'});
  if(branch){
    const item=items.find(i=>i.kind==='link'&&i.id===branch);
    const match=item&&/^https:\/\/drive\.google\.com\/drive\/folders\/([\w-]{10,128})\/?$/.exec(item.url);
    if(!match||match[1]===root)return invalid(res);
    root+='/'+match[1];
  }
  try{
    const data=await read(root);
    if(data?.error)return result(res,502,{error:'Jupiter could not read this Drive folder. Check its account and access.'});
    if(data?.folders?.[0]?.[0]!==root.split('/').at(-1)||!Array.isArray(data.files)||!Array.isArray(data.types)||
       !Number.isSafeInteger(data.checkedAt)||typeof data.partial!=='boolean')throw Error('invalid index');
    const {folders,files,types,checkedAt,partial}=data;
    return result(res,200,{folders,files,types,checkedAt,partial});
  }catch{return result(res,503,{error:'Drive index unavailable. Check Jupiter and try again.'});}
}

async function handle(action,body,user,res,read){
  try{
    if(action==='cabinet-list'){
      if(body?.portfolio===true&&exact(body,['action','portfolio']))
        return result(res,200,{...await readFolders(user),portfolio:true});
      if(!exact(body,['action']))return invalid(res);
      return result(res,200,await readFolders(user));
    }
    if(action==='cabinet-open'||action==='cabinet-files'){
      const overview=action==='cabinet-open'&&body?.overview===true;
      const branch=action==='cabinet-files'&&uuid(body?.branch);
      if(!exact(body,['action','folderId',...(overview?['overview']:[]),...(branch?['branch']:[])])||!uuid(body.folderId))return invalid(res);
      const opened=await openFolder(body.folderId,user,overview);
      if(!opened)return result(res,404,{error:'Cabinet folder is unavailable.'});
      if(action==='cabinet-files')return await driveIndex(opened.items,read,res,body.branch);
      return result(res,200,opened);
    }
    if(action==='cabinet-add')return await add(body,user,res);
    if(action==='cabinet-update')return await update(body,user,res);
    return invalid(res);
  }catch{return unavailable(res);}
}

module.exports={handle,openFolder,projectRoot};
