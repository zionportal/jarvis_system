'use strict';
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {BaseWindow, WebContentsView, screen, session, ipcMain, shell, dialog} = require('electron');
const {isStudio, isTv, externalAllowed, chooseTarget} = require('./policy.cjs');
const HOME = 'https://jupiter-voice-studio.vercel.app/';
const LOCAL = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href;
const hardened = {sandbox:true, contextIsolation:true, nodeIntegration:false,
  webSecurity:true, webviewTag:false, allowRunningInsecureContent:false, devTools:false};
const deny = () => ({action:'deny'});
// Only the desktop embeds the 48px window control under the existing dock.
// Use Studio's own compact-window arrangement at taller heights as well.
const desktopLayout = '@media (min-width:761px) { #screens-status { left:88px !important; } }';

// These are fixed user navigation actions. Studio handles sign-in, pairing
// and approvals. There is no preload or desktop IPC in the Studio renderer.
const screenRoutes = {
  tv: "window.studioScreens.open('tv')",
  tablet: "window.studioScreens.open('tablet')"
};

function monitors(host) {
  const home = screen.getDisplayMatching(host.getBounds()).id;
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d,i) => ({
    id:String(d.id), label:d.label || 'Display '+(i+1),
    primary:d.id===primary, host:d.id===home, ...d.bounds
  }));
}

function restrictNavigation(web, allow) {
  function guard(event, url) {
    const next = typeof url === 'string' ? url : event.url;
    if (!allow(next)) event.preventDefault();
  }
  web.on('will-navigate',guard);
  web.on('will-redirect',guard);
  web.on('will-attach-webview',event => event.preventDefault());
}

function createDesktop({partition='persist:ava-studio', getDisplays=monitors, testing=false}={}) {
  const studioSession = session.fromPartition(partition);
  const host = new BaseWindow({
    title:'AI BOX', width:1350, height:825, minWidth:850, minHeight:570,
    frame:false,
    show:false, backgroundColor:'#06111d', autoHideMenuBar:true,
    icon:path.join(__dirname,'icon.ico')
  });
  host.setMenu(null);
  const controls = new WebContentsView({
    webPreferences:{...hardened, preload:path.join(__dirname,'preload.cjs')}
  });
  controls.setBackgroundColor('#00000000');
  const bar = controls.webContents;
  bar.setWindowOpenHandler(deny);
  restrictNavigation(bar, url => url === LOCAL);
  const view = new WebContentsView({
    webPreferences:{...hardened, session:studioSession, backgroundThrottling:false}
  });
  view.setBackgroundColor('#041321');
  const studio = view.webContents;
  host.contentView.addChildView(view);
  // Only the small dock button or the open side panel sits above Studio.
  // Never place a full-window transparent input layer over the remote page.
  host.contentView.addChildView(controls);
  restrictNavigation(studio, isStudio);
  let tv=null, selected=null, activeId=null, panel=false, status='loading', leaving=false, busy=false;
  let micAllowed=false;
  const alive = w => w && !w.isDestroyed();
  function state(){
    const displays=getDisplays(host);
    return {open:panel, displays, target:chooseTarget(displays,selected),
      maximized:host.isMaximized(),tvOpen:!!alive(tv),status,version:require('./package.json').version};
  }
  function sync() {
    if (leaving || !alive(host) || !alive(bar)) return;
    const [width,height]=host.getContentSize();
    const online=status==='online';
    const side=Math.min(342,width);
    view.setBounds({x:0,y:0,width:Math.max(1,width-(panel?side:0)),height});
    view.setVisible(online);
    controls.setBounds(!online ? {x:0,y:0,width,height}
      : panel ? {x:width-side,y:0,width:side,height}
      : {x:27,y:height-68-Math.max(14,Math.min(40,Math.floor((height-540)/2))),width:48,height:68});
    bar.send('desk:state',state());
  }
  function setPanel(open) {
    panel=open;
    sync();
    if (open || status!=='online') bar.focus();
    else studio.focus();
  }
  function closeTv(){
    if (!alive(tv)) return;
    tv.hide();
    tv.destroy();
  }
  function verifyPlacement() {
    if (testing || leaving || !alive(tv)) return;
    const actual=String(screen.getDisplayMatching(tv.getBounds()).id);
    if (actual!==activeId || !getDisplays(host).some(d=>d.id===actual && !d.host)) closeTv();
  }
  function arrange() {
    if (leaving || !alive(host)) return;
    const outputs=getDisplays(host);
    if (alive(tv)) {
      // Never move a shared view onto a different monitor after a disconnect.
      const target=outputs.find(d=>d.id===activeId && !d.host);
      if (!target) closeTv();
      else if (!tv.isFullScreen()) {
        const {x,y,width,height}=target;
        tv.setBounds({x,y,width,height});
      }
      verifyPlacement();
    }
    sync();
  }
  async function ask(message,detail,ok) {
    if (busy || leaving || testing || !alive(host)) return false;
    busy=true;
    try{
      const {response}=await dialog.showMessageBox(host, {type:'question',title:'AI BOX',
        message,detail,buttons:['Cancel',ok],cancelId:0,defaultId:0,noLink:true});
      return response===1 && !leaving && alive(host);
    } finally {busy=false;}
  }
  studioSession.setPermissionCheckHandler((web,kind,origin,details) =>
    micAllowed && web===studio && kind==='media' && details.isMainFrame===true &&
    details.mediaType==='audio' && origin===new URL(HOME).origin && isStudio(web.getURL()));
  studioSession.setPermissionRequestHandler(async (web,kind,respond,details) => {
    if (kind==='fullscreen' && alive(tv) && web===tv.webContents && isTv(web.getURL())) return respond(true);
    const media=details.mediaTypes;
    if (kind!=='media' || web!==studio || !details.isMainFrame || !isStudio(web.getURL()) ||
        media?.length!==1 || media[0]!=='audio') return respond(false);
    const yes=await ask('Allow Ava to use the microphone?', 'Allow microphone access for this Studio page until it closes or reloads.', 'Allow microphone');
    micAllowed=yes && alive(studio) && isStudio(studio.getURL());
    respond(micAllowed);
  });
  studioSession.on('will-download',(event,item,web)=>{
    if(web!==studio || !isStudio(studio.getURL())) event.preventDefault();
  });

  studio.setWindowOpenHandler(({url})=>{
    if (!isStudio(studio.getURL()) || leaving) return deny();
    if (isTv(url)) {
      const {displays,target}=state();
      const d=displays.find(output=>output.id===target && !output.host);
      if (!d || alive(tv)) {setPanel(true);return deny();}
      const {x,y,width,height}=d;
      activeId=d.id;
      return {action:'allow',outlivesOpener:false,overrideBrowserWindowOptions:{
        x,y,width,height,frame:false,show:false,backgroundColor:'#03111f',autoHideMenuBar:true,
        title:'AI BOX  •  TV', movable:false,resizable:false,minimizable:false,
        webPreferences:{...hardened,session:studioSession,backgroundThrottling:false}
      }};
    }
    if (externalAllowed(url) && new URL(url).origin!==new URL(HOME).origin) {
      ask('Open a link in your browser?',new URL(url).origin,'Open browser').then(ok=>{
        if (ok) shell.openExternal(url).catch(()=>{});
      });
    }
    return deny();
  });
  studio.on('did-create-window',(child,details)=>{
    if (alive(tv) || !isTv(details.url) || leaving) {child.destroy();return;}
    tv=child;
    const web=child.webContents;
    child.setMenu(null);
    child.on('moved',verifyPlacement);
    child.on('enter-full-screen',verifyPlacement);
    child.on('leave-full-screen',verifyPlacement);
    web.setWindowOpenHandler(deny);
    restrictNavigation(web,isTv);
    child.on('closed',()=>{if(tv===child){tv=null;activeId=null;sync();}});
    web.on('render-process-gone',closeTv);
    web.on('did-fail-load',(_e,_code,_msg,_url,main)=>{if(main)closeTv();});
    web.on('before-input-event',(event,input)=>{
      if(input.type==='keyDown' && input.key==='Escape'){event.preventDefault();closeTv();}
    });
    arrange();
    if (!alive(child)) return;
    child.showInactive();
    if (!testing) child.setFullScreen(true);
    sync();
  });
  function goOffline(){
    if(leaving)return;
    closeTv();
    status='error';panel=true;sync();
  }
  studio.on('render-process-gone',goOffline);
  studio.on('did-start-navigation',(_e,_url,inPlace,main)=>{
    if(main&&!inPlace){micAllowed=false;closeTv();status='loading';sync();}
  });
  studio.on('did-fail-load',(_e,code,_text,_url,main)=>{if(main && code!==-3)goOffline();});
  studio.on('did-navigate',(_e,url,code)=>{
    if(!isStudio(url) || code>=400)goOffline();
  });
  studio.on('did-finish-load',()=>{
    if (status!=='error' && isStudio(studio.getURL())) {
      studio.insertCSS(desktopLayout).catch(()=>{});
      status='online';sync();
    }
  });
  function load(){
    status='loading';sync();
    studio.loadURL(HOME).catch(err=>{if(err.code!=='ERR_ABORTED')goOffline();});
  }
  function trusted(e){
    return !leaving && e.sender===bar && e.senderFrame===bar.mainFrame && e.senderFrame.url===LOCAL;
  }
  ipcMain.handle('desk:read',e=>{if(trusted(e))return state();});
  ipcMain.handle('desk:action',async(e,action,arg)=>{
    if(!trusted(e))return;
    switch(action){
      case 'panel': setPanel(arg===true); return;
      case 'screens': {
        if(!panel || status!=='online' || !isStudio(studio.getURL()) ||
           (arg!=='tv' && arg!=='tablet')) return false;
        // Never replace an open approval, dismiss a draft or initiate a pairing.
        const opened=await studio.executeJavaScript(`(async()=>{
          if(typeof window.studioScreens?.open!=='function' ||
             document.querySelector('dialog[open]:not(#studio-screens), #screens-prompt:not([hidden])')) return false;
          await ${screenRoutes[arg]};
          return true;
        })()`);
        if(opened!==true || leaving || !alive(host))return false;
        setPanel(false);
        return true;
      }
      case 'minimize': host.minimize(); return;
      case 'maximize': if(host.isMaximized())host.unmaximize();else host.maximize(); return;
      case 'quit': host.close(); return;
      case 'settings': if(!testing)await shell.openExternal('ms-settings:display'); break;
      case 'target':
        if (!tv && state().displays.some(d=>!d.host && d.id===arg)) selected=arg;
        break;
      case 'retry': if(status==='error')load(); break;
      case 'closeTv': closeTv(); break;
      case 'focusTv': if(alive(tv))tv.focus(); break;
      default:return;
    }
    sync();
  });
  for(const web of [bar,studio])web.on('before-input-event',(e,input)=>{
    // Some input methods send the letter without a physical scan code.
    if(input.type==='keyDown' && input.control && input.shift && !input.alt && !input.meta &&
        (input.code==='KeyD' || input.key?.toLowerCase()==='d')){
      e.preventDefault();if(!input.isAutoRepeat)setPanel(!panel);
    }else if(input.type==='keyDown' && input.key==='Escape' && panel){
      e.preventDefault();setPanel(false);
    }
  });
  for(const event of ['display-added','display-removed','display-metrics-changed'])screen.on(event,arrange);
  host.on('resize',arrange);
  host.on('move',arrange);
  host.on('maximize',sync);
  host.on('unmaximize',sync);
  host.on('close',()=>{
    leaving=true;
    closeTv();
    for(const event of ['display-added','display-removed','display-metrics-changed'])screen.off(event,arrange);
    ipcMain.removeHandler('desk:read');ipcMain.removeHandler('desk:action');
  });
  host.on('closed',()=>{
    for (const web of [studio,bar]) if(alive(web))web.close();
  });
  view.setVisible(false);
  const ready=bar.loadURL(LOCAL).then(()=>{
    if(leaving)return;
    if(!testing)host.maximize();
    host.showInactive();sync();load();
  });
  return {host,studio,controls,view,ready,arrange,state,receiver:()=>tv};
}
module.exports={createDesktop};
