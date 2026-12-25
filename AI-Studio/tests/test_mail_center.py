"""Exercise the same reader through voice, text, keyboard and click with synthetic mail."""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
site=os.environ.get('STUDIO_TEST_SITE','https://studio.test/')
requests=[]
opened=[]
held=[]
last_filters=[]
deferred_id=None
failed=False
utterance=''
prepared=False
revision=8
names=['Maya Chen','Eli Brooks','Nora Ellis','Sam Rivera','Avery Park']
keys=list('01234')
long_body='A long email.\n\n' * 90


def item(key,full=False):
    name=names[int(key)]
    result=dict(id=key,name=name,email=name.split()[0].lower()+'@example.test',
                subject='Review '+key,unread=True,important=key=='0',at=1798100000000)
    if full:
        result.update(text=('Body '+key+'\n\n')+(long_body if key=='0' else 'Thanks!'),
                      files=['Outline.pdf','<img src=x>'] if key=='0' else [])
    return result


def handle(route):
    req=route.request
    if req.url==site+'api/workspace':
        body=req.post_data_json
        act=body['action']
        service=body.get('service')
        requests.append(service if act=='jupiter-remote' else act)
        if act=='restore':
            return route.fulfill(json={'signedIn':True})
        if act=='session':
            return route.fulfill(json={'ok':True})
        if act=='jupiter-dictate':
            return route.fulfill(json={'text':utterance})
        if act=='jupiter-remote':
            assert body['account']=='workspace'
            if service=='unread-list':
                last_filters.append(json.loads(body['query'])['filters'])
                if prepared and not last_filters[-1]:
                    assert 'prepared' in body
                    import time
                    data=dict(revision=revision,checked=int(time.time()*1000))
                    if body['prepared']==revision:
                        return route.fulfill(json=dict(data,unchanged=True))
                    groups=['attention','reply','review','reply','routine']
                    messages=[dict(item(k,True),bucket=groups[int(k)],brief='Brief '+k) for k in keys]
                    return route.fulfill(json=dict(data,ids=keys,next='',prepared=messages))
                return route.fulfill(json={'ids':keys,'next':''})
            if service=='inbox':
                return route.fulfill(json={'source':'Inbox','items':names,'headers':list(map(item,keys))})
            if service=='mail-focus':
                if failed:
                    return route.fulfill(status=503,json={'error':'Jupiter is unavailable.'})
                query=json.loads(body['query'])
                assert set(query)=={'id','unread','ahead'} and query['id'] not in query['ahead']
                opened.append(query['id'])
                reply={'message':item(query['id'],True),'ahead':list(map(item,query['ahead']))}
                if query['id']==deferred_id:
                    held.append((route,reply))
                    return
                return route.fulfill(json=reply)
            if service=='calendar':
                return route.fulfill(json={'source':'Calendar','items':['Design review · '+body['query']]})
        return route.fulfill(status=400,json={'error':'Unexpected action'})
    if not req.url.startswith(site) or req.method!='GET':
        return route.abort()
    if site!='https://studio.test/':
        return route.continue_()
    p=root/(req.url[len(site):] or 'index.html')
    return route.fulfill(path=str(p)) if p.is_file() else route.fulfill(status=404)


def ask(text,voice=False):
    global utterance
    if voice:
        utterance=text
        page.click('#desktop-voice')
    else:
        page.click('#desktop-options')
        page.fill('#desktop-question',text)
        page.press('#desktop-question','Enter')
    expect(page.locator('#desktop-voice')).to_have_attribute('aria-pressed','false')


def fits(width,height):
    page.set_viewport_size({'width':width,'height':height})
    page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
    issues=page.evaluate("""()=>{
      const problems=[],panes=[...document.querySelectorAll('.mail-reader')];
      const rect=e=>e.getBoundingClientRect(),mic=rect(document.querySelector('#desktop-voice'));
      for(const el of document.querySelectorAll('.mail-reader,.mail-reader footer button,.current .mail-copy,#mail-next,#mail-back,#mail-close,.mail-expand')){
        const b=rect(el);
        if(!b.width){
          if(el.closest('.pinned:not(.current)')&&innerWidth<=760&&el.closest('footer'))continue;
          problems.push('hidden '+el.className);
        }else if(b.left<0 || b.right>innerWidth+1 || b.top<0 || b.bottom>mic.top+1){
          problems.push('outside '+el.className);
        }
        if(el.classList.contains('mail-copy')&&(b.height<55||el.scrollWidth>el.clientWidth+1))problems.push('body');
      }
      if(panes.length===2){
        const [a,b]=panes.map(rect);
        if(innerWidth>760?a.right>b.left:a.bottom>b.top)problems.push('overlap');
      }
      return problems;
    }""")
    assert not issues,(width,height,issues)


with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':1440,'height':810},reduced_motion='reduce')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',handle)
    page.add_init_script("""window.addEventListener('DOMContentLoaded',()=>{
      window.quickVoice.record=async(signal,listen)=>{listen();return btoa('x'.repeat(16000))};
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t;}}});
    });""")
    page.goto(site)
    center=page.locator('#mail-center')
    active=page.locator('.mail-reader.current')
    pin=page.locator('.mail-reader.pinned')
    bodies=page.locator('.mail-reader .mail-body')
    peeks=page.locator('.mail-peek')
    count=page.locator('#mail-count')
    dialog=page.locator('#mail-tool')
    assert not {'mail-focus','unread-list','inbox'} & set(requests)
    expect(center).to_be_hidden()
    ask('Check my emails',True)
    expect(active.locator('strong')).to_have_text(names[0])
    expect(active.locator('.mail-body')).to_contain_text('Body 0')
    expect(active.locator('.mail-important')).to_be_visible()
    expect(active.locator('.mail-file')).to_have_count(2)
    expect(active.locator('img')).to_have_count(0)
    expect(peeks.locator('strong')).to_have_text(names[1:4])
    assert requests.count('mail-focus')==1
    sizes=[(1920,1080),(1600,720),(1440,810),(1366,768),(1101,710),(1024,768),
           (820,720),(768,600),(390,844),(320,568)]
    for size in sizes:
        fits(*size)
    fits(1440,810)
    ask('Pin this email',True)
    expect(pin).to_have_count(1)
    expect(bodies).to_have_count(1)
    assert requests.count('mail-focus')==1
    ask('Bring up the next one beside it',True)
    expect(pin.locator('strong')).to_have_text(names[0])
    expect(active.locator('strong')).to_have_text(names[1])
    expect(peeks.locator('strong')).to_have_text(names[2:])
    expect(bodies).to_have_count(2)
    assert requests.count('mail-focus')==2
    for size in sizes:
        fits(*size)
    pin.locator('.mail-expand').click()
    expect(active).to_be_hidden()
    expect(pin.locator('.mail-body')).to_be_visible()
    page.keyboard.press('Escape')
    expect(active).to_be_visible()
    fits(1440,810)
    # A wheel turn has the same meaning as next/previous; it keeps a pin in
    # place. Coalesced ticks seek by position, fetching only the landing body.
    def landed(i):
        expect(active.locator('.mail-body')).to_contain_text('Body '+str(i))
        expect(active.locator('strong')).to_have_text(names[i])
        expect(center).not_to_have_attribute('aria-busy','true')

    def wheels(events):
        return center.evaluate("""(el,events)=>events.map(options=>el.dispatchEvent(
            new WheelEvent('wheel',{bubbles:true,cancelable:true,...options})))""",events)

    pin.locator('.mail-copy').evaluate('el=>el.scrollTop=95')
    active.locator('.mail-copy').hover()
    page.mouse.wheel(0,100)
    landed(2)
    expect(pin.locator('strong')).to_have_text(names[0])
    assert pin.locator('.mail-copy').evaluate('el=>el.scrollTop')==95
    peeks.first.hover()
    page.mouse.wheel(0,-100)
    landed(1)
    # A wheel-up over the queue wraps past the pinned item.
    assert wheels([dict(deltaY=-3,deltaMode=1)])==[False]
    landed(4)
    wheels([dict(deltaY=1,deltaMode=2)])
    landed(1)
    before=len(opened)
    wheels([dict(deltaY=120)]*3)
    landed(4)
    assert opened[before:]==['4']
    wheels([dict(deltaY=-16)]*5)
    landed(3)
    assert wheels([dict(deltaY=120,ctrlKey=True),dict(deltaY=-120,metaKey=True),dict(deltaX=50,deltaY=1)])==[True]*3
    # A tiny movement or a reversal during the debounce does not fetch a body.
    before=len(opened)
    wheels([dict(deltaY=2),dict(deltaY=100),dict(deltaY=-100)])
    landed(3)
    assert len(opened)==before
    active.locator('.mail-draft').click()
    expect(dialog).to_contain_text('sam@example.test')
    assert wheels([dict(deltaY=120)])==[True]
    page.keyboard.press('Escape')
    failed=True
    wheels([dict(deltaY=100)])
    expect(page.locator('#mail-status')).to_contain_text('unavailable')
    landed(3)
    failed=False
    # Pick the latest requested position even when an older network reply is late.
    deferred_id='4'
    y=page.locator('#mail-index').bounding_box()['y']
    page.mouse.move(2,2)
    page.mouse.wheel(0,100)
    expect(active.locator('strong')).to_have_text(names[4])
    expect(active.locator('.mail-draft')).to_be_disabled()
    page.wait_for_timeout(230)
    assert len(held)==1
    expect(peeks).to_have_count(3)
    assert abs(page.locator('#mail-index').bounding_box()['y']-y)<2
    deferred_id=None
    wheels([dict(deltaY=100)])
    landed(1)
    stale,reply=held.pop()
    stale.fulfill(json=reply)
    landed(1)
    expect(pin.locator('strong')).to_have_text(names[0])
    assert pin.locator('.mail-copy').evaluate('el=>el.scrollTop')==95

    page.keyboard.press('ArrowRight')
    expect(active.locator('strong')).to_have_text(names[2])
    assert pin.locator('.mail-copy').evaluate('el=>el.scrollTop')==95
    peeks.first.click()
    expect(active.locator('strong')).to_have_text(names[3])
    ask('Next email',True)
    expect(active.locator('strong')).to_have_text(names[4])
    ask('Next email',True)
    expect(active.locator('strong')).to_have_text(names[1])
    ask('Previous email')
    expect(active.locator('strong')).to_have_text(names[4])
    expect(pin.locator('strong')).to_have_text(names[0])
    ask('Unpin',True)
    expect(pin).to_have_count(0)
    expect(active.locator('strong')).to_have_text(names[4])
    page.click('#mail-next')
    expect(active.locator('strong')).to_have_text(names[0])
    ask('Pin this email and bring up the next one beside it',True)
    expect(pin.locator('strong')).to_have_text(names[0])
    expect(active.locator('strong')).to_have_text(names[1])
    assert center.evaluate("el=>!el.getAnimations({subtree:true}).length")
    # A transient failure must not dislodge either email.
    failed=True
    page.click('#mail-next')
    expect(page.locator('#mail-status')).to_contain_text('unavailable')
    expect(pin.locator('strong')).to_have_text(names[0])
    expect(active.locator('strong')).to_have_text(names[1])
    failed=False
    before=len(requests)
    pin.locator('.mail-draft').click()
    expect(dialog).to_contain_text('maya@example.test')
    dialog.locator('textarea').fill('Local draft only')
    page.keyboard.press('Escape')
    active.locator('.mail-draft').click()
    expect(dialog.locator('textarea')).to_have_value('')
    page.keyboard.press('Escape')
    pin.locator('.mail-draft').click()
    expect(dialog.locator('textarea')).to_have_value('Local draft only')
    dialog.get_by_text('Copy draft').click()
    assert page.evaluate('copied')=='Local draft only' and len(requests)==before
    page.keyboard.press('Escape')
    active.locator('.mail-calendar').click()
    expect(dialog).to_contain_text('Design review · today')
    dialog.get_by_text('Tomorrow').click()
    expect(dialog).to_contain_text('Design review · tomorrow')
    page.keyboard.press('Escape')
    active.locator('.mail-snooze').click()
    expect(count).to_have_text('4 unread')
    expect(active.locator('strong')).to_have_text(names[2])
    expect(pin.locator('strong')).to_have_text(names[0])
    page.click('#mail-unsnooze')
    expect(count).to_have_text('5 unread')
    page.click('#mail-split')
    expect(pin).to_have_count(0)
    page.click('#mail-split')
    expect(pin.locator('strong')).to_have_text(names[2])
    ask('Bring up the next email beside this one')
    expect(pin.locator('strong')).to_have_text(names[2])
    expect(active.locator('strong')).to_have_text(names[4])
    ask('Single view')
    ask('Open the next one beside it')
    expect(pin.locator('strong')).to_have_text(names[4])
    expect(active.locator('strong')).to_have_text(names[0])
    page.click('#mail-close')
    expect(center).to_be_hidden()
    expect(page.locator('#mail-panes')).to_be_empty()
    expect(page.locator('#mail-queue')).to_be_empty()
    ask('Show me my top two emails')
    expect(count).to_have_text('2 emails')
    ask('Pin one and bring up the next one beside it')
    expect(pin.locator('strong')).to_have_text(names[0])
    expect(active.locator('strong')).to_have_text(names[1])
    expect(page.locator('#mail-next')).to_be_disabled()
    pin.locator('.mail-draft').click()
    expect(dialog.locator('textarea')).to_have_value('')
    page.keyboard.press('Escape')
    pin.locator('.mail-pin').click()
    expect(pin).to_have_count(0)
    active.locator('.mail-pin').focus()
    page.keyboard.press('Enter')
    expect(pin.locator('.mail-pin')).to_be_focused()
    expect(pin.locator('strong')).to_have_text(names[1])
    page.click('#mail-next')
    expect(active.locator('strong')).to_have_text(names[0])
    ask('Close emails',True)
    expect(center).to_be_hidden()
    assert not page.evaluate("/maya|local draft|outline.pdf/i.test(JSON.stringify([localStorage,sessionStorage]))")
    ask('Check my emails')
    body=active.locator('.mail-copy')
    body.hover()
    page.keyboard.down('Shift')
    page.mouse.wheel(0,100)
    page.keyboard.up('Shift')
    expect(body).not_to_have_js_property('scrollTop',0)
    landed(0)
    active.locator('.mail-expand').click()
    body.evaluate('el=>el.scrollTop=0')
    body.hover()
    page.mouse.wheel(0,120)
    expect(body).not_to_have_js_property('scrollTop',0)
    landed(0)
    page.keyboard.press('Escape')
    # Follow-up voice commands use the wheel selection, even while it loads.
    wheels([dict(deltaY=100)])
    ask('Only this sender',True)
    assert last_filters[-1]=={'from':'eli@example.test'}
    before=len(opened)
    center.evaluate("""el=>{
      el.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:100}));
      document.getElementById('mail-close').click();
    }""")
    expect(center).to_be_hidden()
    expect(page.locator('#mail-panes')).to_be_empty()
    page.wait_for_timeout(200)
    assert len(opened)==before
    keys[:]=['0']
    ask('Show me my emails')
    expect(page.locator('#mail-split')).to_be_disabled()
    assert wheels([dict(deltaY=100)])==[True]
    expect(page.locator('#mail-next')).to_be_disabled()
    ask('Pin this and show the next one')
    expect(active.locator('strong')).to_have_text(names[0])
    expect(page.locator('#desktop-voice-status')).to_contain_text('no other email')
    page.evaluate("window.dispatchEvent(new Event('pagehide'))")
    expect(center).to_be_hidden()
    expect(page.locator('#mail-panes')).to_be_empty()
    # The same desktop command opens an already prepared inbox. Even a
    # failing live Gmail reader must not interfere with the wheel or a pin.
    keys[:]=list('01234')
    prepared=failed=True
    page.reload()
    before=len(opened)
    calls=requests.count('mail-focus')
    expect(center).to_be_hidden()
    ask('Check my emails',True)
    expect(active.locator('.mail-body')).to_contain_text('Body 0')
    expect(active.locator('.mail-important')).to_have_text('Needs attention')
    picker=page.locator('#mail-bucket')
    expect(picker.locator('option')).to_have_text(['All unread · 5','Needs attention · 1','Needs a reply · 2','For review · 1','Routine · 1'])
    for size in [(1440,810),(390,844),(320,568)]:
        fits(*size)
        assert page.locator('.mail-bar').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    page.set_viewport_size({'width':1440,'height':810})
    wheels([dict(deltaY=100)])
    expect(active.locator('.mail-body')).to_contain_text('Body 1')
    ask('Pin this and show the next one',True)
    expect(pin.locator('.mail-body')).to_contain_text('Body 1')
    expect(active.locator('.mail-body')).to_contain_text('Body 2')
    ask('Which emails need to reply?',True)
    expect(count).to_have_text('2 unread')
    expect(active.locator('.mail-body')).to_contain_text('Body 1')
    picker.select_option('routine')
    expect(count).to_have_text('1 unread')
    expect(active.locator('.mail-body')).to_contain_text('Body 4')
    picker.select_option('')
    expect(count).to_have_text('5 unread')
    ask('Show me my emails')
    expect(active.locator('.mail-body')).to_contain_text('Body 0')
    keys.remove('0')
    revision+=1
    page.evaluate("window.mailCenter.run({kind:'refresh'})")
    expect(count).to_have_text('4 unread')
    expect(active.locator('.mail-body')).to_contain_text('Body 1')
    ask('Show me routine emails')
    expect(count).to_have_text('1 unread')
    ask('Undo')
    expect(count).to_have_text('4 unread')
    assert len(opened)==before and requests.count('mail-focus')==calls
    assert not page.evaluate("/maya|brief|outline.pdf|body 1/i.test(JSON.stringify([localStorage,sessionStorage]))")
    page.click('#mail-close')
    expect(picker.locator('option')).to_have_count(0)
    expect(page.locator('#mail-panes')).to_be_empty()
    ask('Show me emails that need a reply')
    expect(count).to_have_text('2 unread')
    page.evaluate("window.dispatchEvent(new CustomEvent('studio-session',{detail:{signedIn:false}}))")
    expect(center).to_be_hidden()
    expect(page.locator('#mail-panes')).to_be_empty()
    print('PASS prepared inbox, priority filters, fresh message checks and wheel with zero live body reads')
    assert not errors,errors
    assert set(requests)<={'restore','session','inbox','unread-list','mail-focus','calendar','jupiter-dictate'}
    browser.close()
    print('PASS voice and text focus, wheel input, rapid navigation and pinning, layouts, privacy, safe tools and error recovery')
