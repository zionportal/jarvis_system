from pathlib import Path
import base64, io, json, os, wave
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
site = os.environ.get('STUDIO_TEST_SITE','https://studio.test/').rstrip('/')+'/'
fixture = io.BytesIO()
with wave.open(fixture, 'wb') as out:
    out.setparams((1, 2, 24000, 0, 'NONE', ''))
    out.writeframes(bytes(4800))

offline=False
consent=[]
question=''
lookups=[]
actions=[]
signed_contexts=set()
def route(r):
    path = r.request.url.removeprefix(site)
    if path == 'api/generate':
        return r.fulfill(json={'audio':base64.b64encode(fixture.getvalue()).decode()})
    if path == 'api/workspace':
        body = r.request.post_data_json
        action = body['action']
        actions.append(action)
        if action=='audio-library':
            return r.fulfill(json={'material':base64.b64encode(bytes(32)).decode()})
        if action=='restore':
            saved=r.request.frame.page.context in signed_contexts
            return r.fulfill(json={'signedIn':saved or 'authorization' in r.request.headers,'renewable':saved})
        if action=='jupiter-dictate':
            assert body['service']=='dictate' and body['account']=='local'
            assert 4800<=len(base64.b64decode(body['query'],validate=True))<=96000
            return r.fulfill(json={'text':question})
        if action == 'password-login':
            signed_contexts.add(r.request.frame.page.context)
            return r.fulfill(json={'signedIn':True})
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
            if body['service']=='contacts':
                assert body['account']=='workspace' and body['query']==''
                return r.fulfill(json={'contacts':[{'name':'Test Person','emails':[],'phones':[],'org':''}],'total':1,'next':''})
            lookups.append((body['account'],body['service'],body['query']))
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
        return r.fulfill(json={'source':'Test','items':rows},headers={'Access-Control-Allow-Origin':site.rstrip('/')})
    # Use only the hosted static files. All service calls above use fixtures.
    if r.request.method!='GET' or not r.request.url.startswith(site) or path.startswith('api/'):
        return r.abort()
    if site!='https://studio.test/':
        return r.continue_()
    f=root/(path or 'index.html')
    return r.fulfill(path=str(f)) if f.is_file() else r.fulfill(status=404)

init = """
sessionStorage.setItem('aiStudioSession','test');localStorage.setItem('studio.mailBubbles','off');
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>new AudioContext().createMediaStreamDestination().stream}});
window.WebSocket=class {
 static OPEN=1;
 constructor(){window.socket=this;this.readyState=1;setTimeout(()=>this.onopen(),0)}
 send(raw){
  const msg=JSON.parse(raw);
  if(msg.setup?.tools) setTimeout(()=>{this.onmessage({data:'{"setupComplete":{}}'});document.documentElement.dataset.liveReady='true';},0);
  if(msg.toolResponse){
   window.reply=msg.toolResponse.functionResponses[0];
   document.documentElement.dataset.replied='true';
  }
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
    page.goto(site)
    assert not page.locator('.sidebar #jupiter-open').count()
    page.click('[data-page=account]')
    page.click('#jupiter-open')
    expect(page.locator('#j-access')).to_have_text('Connected')
    assert not consent
    # Exercise real browser decoding with a silent test WAV and a simulated recognizer.
    buf=io.BytesIO()
    with wave.open(buf,'wb') as out:
        out.setparams((1,2,16000,0,'NONE',''))
        out.writeframes(bytes(32000))
    def ask(text,content=buf.getvalue()):
        global question
        question=text
        page.locator('#j-recording').set_input_files({'name':'voice.wav','mimeType':'audio/wav','buffer':content})
        expect(page.locator('#j-ask-label')).to_have_text('Ask Jupiter')
    ask('What’s on my calendar and check my emails?')
    expect(page.locator('#j-results')).to_contain_text('Sample inbox')
    assert lookups==[('workspace','calendar','today'),('workspace','inbox','')]
    ask('Remove the next event on my calendar')
    expect(page.locator('#j-results')).to_contain_text('Try')
    ask('Check my emails',bytes(80))
    expect(page.locator('#j-results')).to_contain_text('Choose a WAV')
    assert len(lookups)==2 and actions.count('jupiter-dictate')==2
    assert not {'live-token','save','chat'} & set(actions)
    page.click('#j-ask')
    expect(page.locator('#j-results')).to_contain_text('Listening')
    expect(page.locator('#j-profile')).to_be_disabled()
    page.click('#j-ask')
    expect(page.locator('#j-results')).to_have_text('')
    assert actions.count('jupiter-dictate')==2
    page.select_option('#j-profile','stacks')
    ask('Check my emails.')
    expect(page.locator('#j-results')).to_contain_text('For Gmail')
    assert len(lookups)==2
    page.select_option('#j-profile','workspace')
    expect(page.locator('#j-access')).to_have_text('Connected')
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
    page.select_option('#j-service','contacts')
    expect(page.locator('#j-query')).to_be_hidden()
    page.click('#j-read')
    expect(page.locator('#j-results')).to_contain_text('1 saved contact')
    expect(page.locator('#j-results')).not_to_contain_text('Test Person')
    page.select_option('#j-profile','stacks')
    assert page.locator('#j-service option[value=inbox]').count()==0
    assert page.locator('#j-service option[value=contacts]').count()==0
    page.select_option('#j-profile','workspace')
    page.check('#j-voice')
    page.click('#j-talk')
    expect(page.locator('#desktop-voice-status')).to_have_text('Microphone on')
    expect(page.locator('html')).to_have_attribute('data-live-ready','true',timeout=6000)
    for name,service,query in [('read_jupiter','calendar','today'),('read_jupiter','inbox','is:unread'),
                               ('read_jupiter','contacts',''),('read_jupiter','dictate',''),('delete_file','calendar','today')]:
        page.evaluate("""([name,service,query])=>{delete document.documentElement.dataset.replied;window.reply=null;socket.onmessage({data:JSON.stringify({toolCall:{functionCalls:[{name,id:'test',args:{service,query}}]}})})}""",[name,service,query])
        expect(page.locator('html')).to_have_attribute('data-replied','true')
        reply=page.evaluate('window.reply.response')
        if name=='read_jupiter' and service in ('calendar','inbox'):
            assert 'Sample '+service in reply['result']
            assert lookups[-1]==('workspace',service,query)
            expect(page.locator('#mail-center .current' if service=='inbox' else '.result-card.calendar')).to_be_visible()
        else:
            assert 'error' in reply
    page.click('#desktop-voice')
    page.click('#mail-close')
    page.click('[data-page=overview]')
    page.click('#desktop-options')
    page.click('#desktop-history')
    for question in ['What’s on my calendar tomorrow?', 'Check my emails', 'Show me my top five emails', '/inbox is:unread']:
        page.fill('#vibe-text',question)
        page.click('#vibe-send')
        expect(page.locator('#vibe-send')).to_be_enabled()
    assert 'chat' not in actions and 'save' not in actions
    assert lookups[-4:]==[('workspace','calendar','tomorrow'),('workspace','inbox',''),('workspace','inbox',''),('workspace','inbox','is:unread')]
    page.click('[data-page=studio]')
    expect(page.locator('#library-page')).to_be_visible()
    page.click('#narration-tab')
    page.click('#generate')
    expect(page.locator('#review-text')).to_contain_text('credits')
    page.click('#review-confirm')
    expect(page.locator('#player-toggle')).to_be_enabled()
    assert page.locator('#download').get_attribute('href').startswith('blob:')
    page.click('#podcast-tab')
    page.click('#podcast-generate')
    expect(page.locator('#review-text')).to_contain_text('credits')
    page.click('#review-confirm')
    expect(page.locator('#player-toggle')).to_be_enabled()
    assert page.locator('#download').get_attribute('href').startswith('blob:')
    assert page.locator('#podcast-timeline button').count()>=2
    assert not errors,errors
    page.set_viewport_size({'width':390,'height':844})
    offline=True
    page.click('[data-page=account]')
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
    owner.goto(site+'#connections')
    expect(owner.locator('#vibe-signin')).to_be_visible()
    owner.fill('#signin-email','owner@example.test')
    owner.fill('#signin-password','fixture-password')
    owner.click('#password-login-button')
    expect(owner.locator('#j-access')).to_have_text('Connected')
    assert actions[actions.index('password-login')+1]=='restore'
    assert len(consent)==4
    browser.close()
    print('PASS: OAuth start/cancel/status, mobile fallback, profile filtering, lookup, simulated Live tool call and write rejection, silent WAV narration and podcast downloads')
