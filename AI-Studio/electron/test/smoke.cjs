'use strict';
// Development-only integration fixture. No real owner, microphone, local bridge or network.
const {app,session,Menu}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {setTimeout:delay}=require('node:timers/promises');
const {createDesktop}=require('../desktop.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ai-box-fixture-'));
app.setPath('userData',tmp);
app.on('window-all-closed',()=>{}); // Keep the test alive for renderer cleanup assertions.
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
// Paint resized views even when this test window is fully behind another application.
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const reports=path.resolve(__dirname,'../reports');
fs.mkdirSync(reports,{recursive:true});
const report=path.join(reports,'smoke.txt');
fs.writeFileSync(report,'');
// Windows can release a GUI process's launch pipe before the test ends.
// Keep the result independent of stdout, including in failure callbacks.
function note(line){ fs.appendFileSync(report,line+'\n'); }
async function waitFor(check,what){
  for(let i=0;i<130;i++){if(await check()) return;await delay(90);}
  throw Error('Timeout: '+what);
}
const partition='isolated-test';
const root=path.resolve(__dirname,'../..');
// Use Studio's actual dock, display UI and breakpoints. Do not load the
// account code or make remote requests from this disposable test profile.
const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
function fragment(start,end){
  const a=index.indexOf(start), b=index.indexOf(end,a);
  assert.ok(a>=0 && b>a, 'Missing Studio fragment: '+start);
  return index.slice(a,b+end.length);
}
const hostPage=[
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
  ...['style.css','os.css','hud.css','screens.css'].map(css=>'<link rel="stylesheet" href="/'+css+'">'),
  '<body class="overview-mode">',
  fragment('<aside class="sidebar"','</aside>'),
  fragment('<button type="button" id="screens-status"','</section>'),
  '<button hidden id="screens-open"></button><div id="voice-control"></div><div hidden id="desktop-voice-menu"></div>',
  '<dialog id="mail-tool"><div id="mail-tool-content"></div></dialog>',
  '<script>window.studioSession={signedIn:true,ready:async()=>window.studioSession.signedIn};window.StudioScreenContent={capture:()=>null};</script>',
  '<script src="/screen-links.js"></script><script src="/screens.js"></script>'
].join('');
const files=new Set(['screen.html','screen-links.js','screen-view.css','screen-receiver.css','screen-receiver.js','screen-view.js','screen-icon.svg','screen.webmanifest','style.css','os.css','hud.css','screens.css','screens.js']);
async function check(){
  await app.whenReady(); Menu.setApplicationMenu(null);
  let offline=true;
  session.fromPartition(partition).protocol.handle('https', req=>{
    const {origin,pathname}=new URL(req.url);
    if(origin!=='https://jupiter-voice-studio.vercel.app')return new Response('',{status:403});
    if(pathname==='/')return new Response(offline?'Unavailable':hostPage,{status:offline?503:200,headers:{'Content-Type':'text/html'}});
    if(!files.has(pathname.slice(1)))return new Response('',{status:404});
    const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
    return new Response(fs.readFileSync(path.join(root,pathname.slice(1))),{headers:{'Content-Type':mime[path.extname(pathname)]}});
  });
  const laptop={id:'1',label:'Laptop',width:1536,height:864,x:0,y:0,host:true,primary:true};
  const output={id:'2',label:'TV',width:860,height:520,x:35,y:40,host:false,primary:false};
  let displays=[laptop];
  const desk=createDesktop({partition,testing:true,getDisplays:()=>displays});
  desk.controls.webContents.on('preload-error',(_,p,e)=>note('Preload: '+e.message));
  desk.controls.webContents.on('console-message',ev=>{if(ev.level==='error')note('Shell: '+ev.message);});
  const local=expr=>desk.controls.webContents.executeJavaScript(expr);
  desk.studio.on('console-message',ev=>{if(ev.level==='error')note('Synthetic Studio: '+ev.message);});
  const studio=async expr=>{
    const result=await desk.studio.executeJavaScript('(async()=>{try{return {value:await ('+expr+')}}catch(e){return {error:e.message}}})()',true);
    if(result.error)throw Error(expr+': '+result.error);
    return result.value;
  };
  const receiver=expr=>desk.receiver().webContents.executeJavaScript(expr);
  await desk.ready;
  await waitFor(()=>desk.state().status==='error','offline screen');
  await waitFor(()=>local("document.body.dataset.status==='error'"),'offline UI');
  assert.ok(await local("document.getElementById('tv').disabled && document.getElementById('tablet').disabled"));
  note('PASS offline error route');
  offline=false;
  await local("document.getElementById('retry').click()");
  await waitFor(()=>desk.state().status==='online','recovery');
  assert.equal(await studio("typeof window.desk + ':' + typeof require"),'undefined:undefined');
  assert.equal(await local("typeof window.desk + ':' + typeof require"),'object:undefined');
  const layout=(panel)=>{
    const [width,height]=desk.host.getContentSize();
    assert.deepEqual(desk.view.getBounds(),{x:0,y:0,width:width-(panel?342:0),height});
    const floating=desk.controls.getBounds();
    if(panel)assert.deepEqual(floating,{x:width-342,y:0,width:342,height});
    else {
      assert.equal(floating.width,48);
      assert.equal(floating.height,68);
      assert.equal(floating.x,27);
      assert.ok(floating.y>0 && floating.y+floating.height<=height);
    }
  };
  const press=(web,code,modifiers=[])=>{
    for(const type of ['keyDown','keyUp'])web.sendInputEvent({type,keyCode:code,modifiers});
  };
  const dock=desk.controls.webContents;
  assert.equal(await local("document.querySelector('header')===null"),true);
  layout(true);
  await local("document.getElementById('dismiss').click()");
  await waitFor(()=>!desk.state().open,'panel dismissed');
  layout(false);
  async function checkClearance(width,height){
    desk.host.setSize(width,height);
    const [w0,h0]=desk.host.getContentSize();
    assert.ok(Math.abs(w0-width)<=2 && Math.abs(h0-height)<=2, 'Window size '+w0+'x'+h0);
    await waitFor(async()=>await studio('Math.abs(innerWidth-'+w0+')<=1 && Math.abs(innerHeight-'+h0+')<=1'),'Studio resize '+h0);
    const boxes=await studio(`(() => {
      const badge=document.getElementById('screens-status');
      badge.hidden=false;
      badge.lastElementChild.textContent='Return from tablet';
      return ['.sidebar','#screens-status'].map(selector=>{
        const {left,right,top,bottom}=document.querySelector(selector).getBoundingClientRect();
        return {selector,left,right,top,bottom};
      });
    })()`);
    const {x,y,width:w,height:h}=desk.controls.getBounds();
    for(const rect of boxes){
      assert.ok(rect.right>rect.left && rect.bottom>rect.top && rect.top>=0 && rect.bottom<=h0+1, 'Visible '+rect.selector);
      assert.ok(rect.left>=x+w || rect.right<=x || rect.top>=y+h || rect.bottom<=y,
        'Displays overlaps '+rect.selector+' at '+width+'x'+height+' '+JSON.stringify({x,y,w,h,...rect}));
    }
    await studio("document.getElementById('screens-status').hidden=true");
  }
  for(const size of [[1180,740],[1024,680],[960,632],[920,608],[850,570]]) await checkClearance(...size);
  note('PASS native control clears Studio dock and paired-screen return button at five window sizes');
  await waitFor(()=>local("document.elementFromPoint(24,44)?.closest('button')?.id==='toggle'"),'reachable window button');
  await waitFor(()=>local("Math.abs(innerWidth-48)<=1"),'dock bounds');
  const tap=(x,y)=>{
    for(const type of ['mouseDown','mouseUp']) dock.sendInputEvent({type,x,y,button:'left',clickCount:1});
  };
  tap(24,44);
  await waitFor(()=>desk.state().open,'panel via dock');
  layout(true);
  await waitFor(()=>local("innerWidth<=343 && document.getElementById('quit').getBoundingClientRect().right<=342"),'panel fits');
  await waitFor(async()=>Math.abs(await studio("innerWidth")-desk.view.getBounds().width)<=1,'visible Studio width');
  assert.equal(await local("window.desk.action('screens','other')"),false);
  await studio("document.getElementById('screens-prompt').hidden=false");
  assert.equal(await local("window.desk.action('screens','tv')"),false);
  assert.ok(await studio("!document.getElementById('screens-prompt').hidden && !document.getElementById('studio-screens').open"));
  await studio("document.getElementById('screens-prompt').hidden=true");
  for(const [zone,button] of [['tv','Pair Roku TV'],['tablet','Pair tablet']]){
    await local("document.getElementById('"+zone+"').click()");
    await waitFor(()=>!desk.state().open,'open '+zone+' controls');
    layout(false);
    assert.ok(await studio(`document.querySelector('#studio-screens[open] [data-zone="${zone}"][aria-pressed=true]')!==null`));
    assert.equal(await studio("document.querySelector('#screens-details [data-sc=pair]').innerText"),button);
    assert.ok(await studio("!window.StudioScreenLinks.get('tv') && !window.StudioScreenLinks.get('tablet')"));
    await studio("document.getElementById('studio-screens').close()");
    await local("document.getElementById('toggle').click()");
    await waitFor(()=>desk.state().open,'reopen panel');
  }
  note('PASS direct Samsung and Roku settings, pending review preserved, no automatic pairing');
  press(dock,'Escape');
  await waitFor(()=>!desk.state().open,'Escape from panel');
  desk.host.setSize(920,620);
  await waitFor(()=>Math.abs(desk.host.getContentSize()[0]-920)<=1,'compact frameless size');
  layout(false);
  press(desk.studio,'D',['control','shift']);
  await waitFor(()=>desk.state().open,'shortcut inside Studio');
  layout(true);
  press(dock,'D',['control','shift']);
  await waitFor(()=>!desk.state().open,'shortcut in the controls');
  layout(false);
  const letterOnly={type:'keyDown',key:'D',code:'Unidentified',control:true,shift:true};
  desk.studio.emit('before-input-event',{preventDefault(){}},letterOnly);
  layout(true);
  dock.emit('before-input-event',{preventDefault(){}},{...letterOnly,isAutoRepeat:true});
  layout(true);
  dock.emit('before-input-event',{preventDefault(){}},letterOnly);
  layout(false);
  note('PASS edge-to-edge Studio, compact resize, dock, panel, keyboard and Escape');
  assert.equal(await studio("navigator.permissions.query({name:'microphone'}).then(p=>p.state==='granted')"),false);
  assert.equal(await studio("navigator.permissions.query({name:'camera'}).then(p=>p.state==='granted')"),false);
  note('PASS camera and microphone not preapproved');
  assert.equal(await studio("window.open('file:///invalid') === null"),true);
  assert.equal(await studio("window.open('/screen.html#tv') === null"),true);
  assert.equal(desk.state().tvOpen,false);
  await waitFor(()=>desk.state().open,'panel on missing monitor');
  layout(true);
  note('PASS offline recovery, isolated shell, blocked unsafe popup and single-display denial');
  displays=[laptop,output];desk.arrange();
  await waitFor(()=>local("document.querySelectorAll('.monitor').length===2"),'display panel');
  await delay(300);
  const panel=await desk.controls.webContents.capturePage();
  fs.writeFileSync(path.join(reports,'panel.png'),panel.toPNG());
  await studio("window.StudioScreenLinks.local()");
  await waitFor(()=>studio("window.StudioScreenLinks.get('tv')?.phase==='verify'"),'TV window link');
  assert.equal(await receiver("typeof window.desk+':'+typeof require"),'undefined:undefined');
  assert.equal(await receiver("!!window.opener && !document.hidden"),true);
  note('PASS original window.opener, MessageChannel and isolated TV');
  await studio("window.StudioScreenLinks.approve(window.StudioScreenLinks.get('tv'))");
  assert.equal(await studio("window.StudioScreenLinks.get('tv')?.ready"),true);
  await studio("window.StudioScreenLinks.send(window.StudioScreenLinks.get('tv'),'show',{kind:'day',title:'Display sample',sections:[{title:'Fixture',lines:['Receipt confirmed']}]})");
  assert.equal(await receiver("document.getElementById('screen').innerText.includes('Receipt confirmed')"),true);
  await studio("window.StudioScreenLinks.send(window.StudioScreenLinks.get('tv'),'clear')");
  assert.equal(await receiver("document.getElementById('screen').innerText.trim()"),'');
  note('PASS ready, show, text render, clear and receipts');
  displays=[laptop];desk.arrange();
  assert.equal(desk.state().tvOpen,false);
  await waitFor(()=>studio("!window.StudioScreenLinks.get('tv')"),'link cleanup');
  note('PASS monitor removal closed the receiver and released Studio');
  await local("setTimeout(()=>document.getElementById('quit').click(),50); true");
  await waitFor(()=>desk.host.isDestroyed() && desk.studio.isDestroyed() && dock.isDestroyed(),'frameless shutdown');
  note('PASS close releases both renderers');
}
const timer=setTimeout(()=>{note('FAIL fixture exceeded 75 seconds');app.exit(1);},75000);
check().then(()=>{clearTimeout(timer);note('PASS complete');app.exit(0);}).catch(e=>{
  note('FAIL '+e.stack);app.exit(1);
});
