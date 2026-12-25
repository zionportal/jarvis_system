from pathlib import Path
import base64, io, json, wave
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
fixture = io.BytesIO()
with wave.open(fixture, 'wb') as out:
    out.setparams((1, 2, 24000, 0, 'NONE', ''))
    out.writeframes(bytes(4800))

def route(r):
    path = r.request.url.split('studio.test/')[-1]
    if path == 'api/generate':
        return r.fulfill(json={'audio':base64.b64encode(fixture.getvalue()).decode()})
    if path == 'api/workspace':
        body = r.request.post_data_json
        action = body['action']
        if action == 'live-token':
            assert body['jupiter']
            return r.fulfill(json={'token':'test','extras':{'tools':[{}]}})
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
    page.on('pageerror',lambda err:print(err))
    page.add_init_script(init)
    page.route('**/*',route)
    page.goto('https://studio.test/')
    page.click('#jupiter-open')
    page.select_option('#j-service','drive')
    page.click('#j-read')
    expect(page.locator('#j-results')).to_contain_text('Sample drive')
    page.select_option('#j-profile','stacks')
    assert page.locator('#j-service option[value=inbox]').count()==0
    page.select_option('#j-profile','workspace')
    page.check('#j-voice')
    page.keyboard.press('Escape')
    page.click('#desktop-voice')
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
    browser.close()
    print('PASS: profile filtering, lookup, simulated Live tool call and write rejection, silent WAV narration and podcast downloads')
