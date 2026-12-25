from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json

root=Path(__file__).resolve().parent.parent;build=root
def start_live(page):
    page.locator('#desktop-options').click()
    page.locator('#desktop-live').click()

def handle(route):
    req=route.request;path=req.url.split('?',1)[0].split('https://studio.test',1)[-1]
    if path=='/api/workspace':
        action=json.loads(req.post_data or '{}').get('action');data={'session':{'ok':True},'history':{'messages':[]},'live-token':{'token':'test'}}.get(action,{'ok':True})
        if action=='restore':data={'signedIn':'authorization' in req.headers}
        return route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
    file=build/('index.html' if path=='/' else path.lstrip('/'))
    return route.fulfill(path=str(file)) if file.is_file() else route.fulfill(status=404)

INIT='''sessionStorage.setItem('aiStudioSession','test');const AC=window.AudioContext;Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{window.__calls=(window.__calls||0)+1;window.__ctx=new AC();window.__stream=window.__ctx.createMediaStreamDestination().stream;return window.__stream;}}});class Socket{static OPEN=1;constructor(){this.readyState=1;setTimeout(()=>this.onopen?.(),0)}send(v){if(JSON.parse(v).setup)setTimeout(()=>this.onmessage?.({data:new TextEncoder().encode(JSON.stringify({setupComplete:{}})).buffer}),0)}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=Socket;'''
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for width,height in [(1440,900),(390,844)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},reduced_motion='reduce');ctx.add_init_script(INIT);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('https://studio.test/**',handle);page.goto('https://studio.test/',wait_until='networkidle')
        expect(page.locator('#desktop-voice')).to_be_visible();expect(page.locator('#desktop-chat')).to_be_hidden();assert page.evaluate('window.__calls||0')==0
        start_live(page);expect(page.locator('#desktop-voice')).to_have_attribute('aria-pressed','true');expect(page.locator('#desktop-chat')).to_be_visible();expect(page.locator('#vibe-page')).to_be_hidden();expect(page.locator('#desktop-voice-status')).to_have_text('Microphone on');assert page.evaluate('window.vibeIsActive()')
        page.locator('#desktop-chat').click();expect(page.locator('#vibe-page')).to_be_visible();assert page.evaluate('window.vibeIsActive()');page.locator('#dot-minimize').click();expect(page.locator('#desktop-voice')).to_be_visible();expect(page.locator('#vibe-page')).to_be_hidden()
        page.locator('[data-page="studio"]').click();expect(page.locator('#studio-page')).to_be_visible();assert page.evaluate('window.vibeIsActive()');expect(page.locator('#library-page')).to_be_visible();page.locator('#desktop-chat').click();expect(page.locator('#vibe-page')).to_be_visible();page.locator('[data-page="overview"]').click();expect(page.locator('#vibe-page')).to_be_hidden();assert page.evaluate('window.vibeIsActive()');page.locator('#desktop-voice').click();assert page.evaluate('window.__stream.getTracks().every(t=>t.readyState==="ended")');expect(page.locator('#desktop-chat')).to_be_hidden();assert not errors,errors;ctx.close()
    print('PASS: desktop/mobile voice starts without a popup, shows active control, opens chat on demand, survives navigation and stops the mic.')
    ctx=browser.new_context(viewport={'width':1440,'height':900});page=ctx.new_page();page.route('https://studio.test/**',handle);page.goto('https://studio.test/');page.locator('#desktop-voice').click();expect(page.locator('#vibe-signin')).to_be_visible();expect(page.locator('#desktop-voice-status')).to_have_text('Sign in to start voice.');assert not page.evaluate('window.vibeIsActive()');ctx.close();print('PASS: signed-out request opens sign-in without starting microphone.')
    ctx=browser.new_context(viewport={'width':1440,'height':900});ctx.add_init_script("sessionStorage.setItem('aiStudioSession','test');Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:()=>new Promise(r=>window.__resolveMic=r)}});");page=ctx.new_page();page.route('https://studio.test/**',handle);page.goto('https://studio.test/');start_live(page);expect(page.locator('#desktop-voice-label')).to_have_text('Cancel voice');expect(page.locator('#vibe-page')).to_be_hidden();page.locator('#desktop-voice').click();page.evaluate("window.__resolveMic({getTracks:()=>[{stop(){window.__stopped=true}}]})");page.wait_for_function('() => window.__stopped===true');assert not page.evaluate('window.vibeIsActive()');ctx.close();print('PASS: cancel during pending microphone permission.')
    for live in (True,False):
        ctx=browser.new_context(viewport={'width':1440,'height':900});ctx.add_init_script("sessionStorage.setItem('aiStudioSession','test');const f=window.fetch;window.fetch=(u,o={})=>o.body&&JSON.parse(o.body).action==='session'?new Promise(r=>window.__resolveSession=()=>r(new Response(JSON.stringify({ok:true}),{headers:{'Content-Type':'application/json'}}))):f(u,o);Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{window.__called=true;throw Error('unexpected')}}});");page=ctx.new_page();page.route('https://studio.test/**',handle);page.goto('https://studio.test/')
        if live:start_live(page)
        else:page.locator('#desktop-voice').click()
        expect(page.locator('#desktop-voice-label')).to_have_text('Cancel')
        page.locator('#desktop-voice').click();page.evaluate('window.__resolveSession()');page.wait_for_timeout(250);assert not page.evaluate('window.__called||false');expect(page.locator('#vibe-page')).to_be_hidden();ctx.close()
    browser.close()
    print('PASS: cancel while verifying sign-in prevents a later microphone start in both modes.')
