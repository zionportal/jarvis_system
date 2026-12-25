from pathlib import Path
import base64, io, json, wave
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
fixture = io.BytesIO()
with wave.open(fixture, 'wb') as out:
    out.setparams((1, 2, 24000, 0, 'NONE', ''))
    out.writeframes(bytes(4800))

offline=False
consent=[]
def route(r):
    path = r.request.url.split('studio.test/')[-1]
    if path == 'api/generate':
        return r.fulfill(json={'audio':base64.b64encode(fixture.getvalue()).decode()})
    if path == 'api/workspace':
        body = r.request.post_data_json
        action = body['action']
        if action == 'password-login':
            return r.fulfill(json={'access_token':'session-fixture'})
        if action == 'live-token':
            assert body['jupiter']
            return r.fulfill(json={'token':'test','extras':{'tools':[{}]}})
        if action == 'jupiter-remote':
            if offline:
                return r.fulfill(status=503,json={'error':'Jupiter is offline.'})
            if body['service']=='profiles':
                return r.fulfill(json={'items':{'workspace':'Test profile','stacks':'Second profile'}})
            if body['service']=='verify':
                return r.fulfill(json={'items':{'calendar':'connected','drive':'renew','inbox':'connected','youtube':'connected'}})
            return r.fulfill(json={'source':'Test','items':['Sample '+body['service']]})
        if action=='jupiter-oauth':
            consent.append(body)
            assert body['query'] in ('drive','1'*32)
            return r.fulfill(json={'status':{'oauth-start':'pending','oauth-status':'connected','oauth-cancel':'cancelled'}[body['service']],'id':'1'*32})
        if action == 'jupiter-read':
            return r.fulfill(json=body)
        return r.fulfill(json={'ok':True,'messages':[]})
    if path.startswith('http://127.0.0.1'):
        body = r.request.post_data_json
        rows = {'workspace':'Test profile','stacks':'Second profile'} if body['service']=='profiles' else ['Sample '+body['service']]
        return r.fulfill(json={'source':'Test','items':rows},headers={'Access-Control-Allow-Origin':'https://studio.test'})
    f=root/(path or 'index.html')
    return r.fulfill(path=str(f)) if f.is_file() else r.fulfill(status=404)

init = """
sessionStorage.setItem('aiStudioSession','test');
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>new AudioContext().createMediaStreamDestination().stream}});
window.WebSocket=class {
 static OPEN=1;
 constructor(){window.socket=this;this.readyState=1;setTimeout(()=>this.onopen(),0)}
 send(raw){
  const msg=JSON.parse(raw);
  if(msg.setup?.tools) setTimeout(()=>this.onmessage({data:'{"setupComplete":{}}'}),0);
  if(msg.toolResponse)window.reply=msg.toolResponse.functionResponses[0];
 }
 close(){this.readyState=3}
};
"""
with sync_playwright() as p:
    browser=p.chromium.launch()
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.add_init_script(init)
    page.route('**/*',route)
    page.goto('https://studio.test/')
    page.click('#jupiter-open')
    expect(page.locator('#j-access')).to_have_text('Connected')
    assert not consent
    page.select_option('#j-service','drive')
    expect(page.locator('#j-google')).to_have_text('Connect with Google')
    page.click('#j-google')
    expect(page.locator('#j-access')).to_have_text('Waiting for Google')
    expect(page.locator('#j-profile')).to_be_disabled()
    page.click('#j-cancel')
    expect(page.locator('#j-results')).to_have_text('Sign-in cancelled.')
    page.click('#j-google')
    expect(page.locator('#j-results')).to_have_text('Google connection verified.',timeout=9000)
    assert [i['service'] for i in consent]==['oauth-start','oauth-cancel','oauth-start','oauth-status']
    expect(page.locator('#j-access')).to_have_text('Connected')
    page.click('#j-read')
    expect(page.locator('#j-results')).to_contain_text('Sample drive')
    page.select_option('#j-profile','stacks')
    assert page.locator('#j-service option[value=inbox]').count()==0
    page.select_option('#j-profile','workspace')
    page.check('#j-voice')
    page.click('#j-talk')
    expect(page.locator('#desktop-voice-status')).to_have_text('Microphone on')
    for name in ['read_jupiter','delete_file']:
        page.evaluate("""name=>{window.reply=null;socket.onmessage({data:JSON.stringify({toolCall:{functionCalls:[{name,id:'test',args:{service:'calendar',query:'today'}}]}})})}""",name)
        page.wait_for_function('window.reply!==null')
        reply=page.evaluate('window.reply.response')
        if name=='read_jupiter':
            assert 'Sample calendar' in reply['result']
        else:
            assert 'error' in reply
    page.click('#desktop-voice')
    page.click('[data-page=studio]')
    page.click('#generate')
    expect(page.locator('#active-preview')).to_be_visible()
    assert page.locator('#download').get_attribute('href').startswith('blob:')
    page.click('[data-page=podcast]')
    page.click('#podcast-generate')
    expect(page.locator('#podcast-output')).to_be_visible()
    assert page.locator('#podcast-download').get_attribute('href').startswith('blob:')
    assert page.locator('#podcast-timeline button').count()>=2
    assert not errors,errors
    page.set_viewport_size({'width':390,'height':844})
    offline=True
    page.click('#jupiter-open')
    expect(page.locator('#j-local')).to_be_visible()
    page.click('#j-local')
    page.select_option('#j-service','drive')
    page.click('#j-read')
    expect(page.locator('#j-results')).to_contain_text('Sample drive')
    assert page.evaluate("document.querySelector('#jupiter').scrollWidth <= document.querySelector('#jupiter').clientWidth")
    page.keyboard.press('Escape')
    assert not errors,errors
    offline=False
    owner=browser.new_page()
    owner.route('**/*',route)
    owner.goto('https://studio.test/#connections')
    expect(owner.locator('#vibe-signin')).to_be_visible()
    owner.fill('#signin-email','owner@example.test')
    owner.fill('#signin-password','fixture-password')
    owner.click('#password-login-button')
    expect(owner.locator('#j-access')).to_have_text('Connected')
    assert len(consent)==4
    browser.close()
    print('PASS: OAuth start/cancel/status, mobile fallback, profile filtering, lookup, simulated Live tool call and write rejection, silent WAV narration and podcast downloads')
