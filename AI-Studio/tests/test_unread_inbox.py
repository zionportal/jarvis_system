"""Unread reader with synthetic data. No Gmail, Gemini or physical mic required."""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
site=os.environ.get('STUDIO_TEST_SITE','https://studio.test/')
sample=[str(i) for i in range(122)]
seen=[]
opened=[]
actions=[]
utterance=''
missing=False
big=False


def handle(route):
    req=route.request
    if req.url==site+'api/workspace':
        body=req.post_data_json
        action=body['action']
        actions.append(action)
        if action=='restore':
            return route.fulfill(json={'signedIn':True})
        if action=='session':
            return route.fulfill(json={'ok':True})
        if action=='jupiter-dictate':
            return route.fulfill(json={'text':utterance})
        if action=='jupiter-remote':
            service=body['service']
            assert body['account']=='workspace'
            if service=='contacts':
                return route.fulfill(json={'contacts':[],'next':''})
            if service=='unread-list':
                params=json.loads(body['query'])
                seen.append(params)
                filters=params['filters']
                rows=sample
                if big:
                    if params['page']=='more':
                        return route.fulfill(json={'ids':['501','502'],'next':''})
                    return route.fulfill(json={'ids':[str(i) for i in range(500)],'next':'more'})
                if filters.get('hide'):
                    rows=rows[:57]
                if filters.get('from'):
                    rows=rows[:12] if filters.get('from')!='none' else []
                if filters.get('during'):
                    rows=rows[:3]
                if filters.get('subject')=='missing':
                    rows=[]
                return route.fulfill(json={'ids':rows,'next':''})
            if service=='mail-focus':
                params=json.loads(body['query'])
                assert params['unread'] and len(params['ahead'])<=3
                i=params['id']
                opened.append((i,params['ahead']))
                def header(key):
                    return {'id':key,'name':'Nina Shah','email':'nina@example.test',
                            'unread':True,'subject':'Studio review '+key}
                return route.fulfill(json={'message':None if missing==i else {**header(i),'text':'Sample '+i},
                                           'ahead':[header(j) for j in params['ahead'] if j!=missing]})
        return route.fulfill(status=400,json={'error':'Unexpected operation'})
    if req.method!='GET' or not req.url.startswith(site):
        return route.abort()
    if site!='https://studio.test/':
        return route.continue_()
    file=root/(req.url[len(site):] or 'index.html')
    return route.fulfill(path=str(file)) if file.is_file() else route.fulfill(status=404)


def ask(text,count,spoken=False):
    global utterance
    if spoken:
        utterance=text
        page.click('#desktop-voice')
    else:
        page.click('#desktop-options')
        page.fill('#desktop-question',text)
        page.press('#desktop-question','Enter')
    expect(page.locator('#desktop-voice')).to_have_attribute('aria-pressed','false')
    expect(total).to_have_text(str(count)+('+' if count==500 else '')+' unread')
    expect(page.locator('#vibe-page')).to_be_hidden()
    expect(page.locator('#desktop-results')).to_be_hidden()


with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':1440,'height':810})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',handle)
    page.add_init_script("""window.addEventListener('DOMContentLoaded',()=>{
        window.quickVoice.record=async(signal,listen)=>{listen();return btoa('x'.repeat(16000))};
      });""")
    page.goto(site)
    total=page.locator('#mail-count')
    subject=page.locator('.current h3')
    lit=page.locator('#mail-matches')
    center=page.locator('#mail-center')
    expect(center).to_be_hidden()
    assert not seen and not opened
    ask('Check my emails',122)
    expect(subject).to_have_text('Studio review 0')
    expect(page.locator('.mail-peek')).to_have_count(3)
    assert opened==[('0',['1','2','3'])] and len(seen)==1
    sample.insert(0,'arrival')
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(total).to_have_text('123 unread')
    expect(subject).to_have_text('Studio review 0')
    assert len(opened)==1
    sample.pop(0)
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(total).to_have_text('122 unread')
    ask('Light up this sender',122,True)
    expect(lit).to_have_text('12 lit')
    expect(page.locator('.mail-peek.lit')).to_have_count(3)
    assert seen[-1]['filters']=={'from':'nina@example.test'}
    ask('Keep those',12)
    assert seen[-1]['filters']=={'from':'nina@example.test'}
    expect(lit).to_be_hidden()
    ask('Undo',122)
    ask('Light up the ones from none',122)
    expect(lit).to_have_text('0 lit')
    expect(page.locator('#mail-keep')).to_be_hidden()
    page.keyboard.press('Escape')
    expect(lit).to_be_hidden()
    expect(center).to_be_visible()
    ask('Hide promotions',57,True)
    assert seen[-1]['filters']=={'hide':['promotions']}
    ask('Only from Nina',12)
    assert seen[-1]['filters']=={'hide':['promotions'],'from':'nina'}
    ask('Just today',3,True)
    assert seen[-1]['filters']['during']=='today'
    ask('Undo',12)
    assert 'during' not in seen[-1]['filters']
    ask('About missing',0)
    expect(page.locator('.mail-empty')).to_contain_text('No unread')
    page.click('#mail-reset')
    expect(total).to_have_text('122 unread')
    assert seen[-1]['filters']=={}
    ask('Only this sender',12,True)
    assert seen[-1]['filters']=={'from':'nina@example.test'}
    page.get_by_role('button',name='Clear From nina@example.test').click()
    expect(total).to_have_text('122 unread')
    ask('Gather',122)
    expect(page.locator('#mail-restore')).to_be_visible()
    page.click('#mail-restore')
    expect(subject).to_be_visible()
    before=(len(seen),len(opened))
    ask('Mark all my emails read',122)
    expect(page.locator('#desktop-voice-status')).to_contain_text('Try')
    assert before==(len(seen),len(opened))
    ask('Show all unread emails',122,True)
    missing='1'
    page.click('#mail-next')
    expect(total).to_have_text('121 unread')
    expect(subject).to_have_text('Studio review 2')
    assert opened[-2][0]=='1' and opened[-1][0]=='2'
    missing=False
    big=True
    ask('Check my emails',500)
    expect(page.locator('#mail-next-page')).to_be_visible()
    ask('Next page',2)
    assert seen[-1]['page']=='more'
    expect(subject).to_have_text('Studio review 501')
    ask('Previous page',500)
    assert seen[-1]['page']==''
    big=False
    page.click('[data-page=account]')
    expect(center).to_be_hidden()
    page.uncheck('#mail-refresh')
    page.click('[data-page=overview]')
    expect(subject).to_have_count(0)
    ask('Light up emails from Nina',122)
    expect(lit).to_have_text('12 lit')
    ask('Clear lights',122)
    expect(lit).to_be_hidden()
    ask('Show me all my unread emails',122)
    ask('Just today',3)
    page.click('#mail-gather')
    expect(center).to_be_hidden()
    assert not page.evaluate("/nina|studio review/i.test(JSON.stringify([localStorage,sessionStorage]))")
    assert not errors,errors
    assert set(actions)<={'restore','session','jupiter-remote','jupiter-dictate','account'}
    browser.close()
    print('PASS 122 unread, lazy focus, typed and spoken filters, undo, pagination, stale results, privacy and no mutations')
