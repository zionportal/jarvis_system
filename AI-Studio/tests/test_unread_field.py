"""Unread field with synthetic data. No Gmail, Gemini or physical mic required."""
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
            if service=='unread-header':
                opened.append(body['query'])
                header={'name':'Nina Shah','email':'nina@example.test','subject':'Studio review '+body['query']}
                return route.fulfill(json={'header':None if missing else header})
        return route.fulfill(status=400,json={'error':'Unexpected operation'})
    if req.method!='GET' or not req.url.startswith(site):
        return route.abort()
    if site!='https://studio.test/':
        return route.continue_()
    file=root/(req.url[len(site):] or 'index.html')
    return route.fulfill(path=str(file)) if file.is_file() else route.fulfill(status=404)


def capture(name):
    if os.environ.get('STUDIO_LAYOUT_DIR'):
        page.screenshot(path=str(Path(os.environ['STUDIO_LAYOUT_DIR'])/(name+'.png')),animations='disabled')


def settled():
    page.evaluate("""async()=>{await Promise.all([...document.getElementById('mail-bubbles')
      .getAnimations({subtree:true})].map(a=>a.finished.catch(()=>{})))}""")


def check_layout():
    settled()
    assert page.evaluate("""()=>{
      const el=id=>document.getElementById(id),scroller=el('field-scroll');
      const b=scroller.getBoundingClientRect(),mic=el('desktop-voice').getBoundingClientRect();
      const buttons=[...el('mail-icons').children].map(x=>x.getBoundingClientRect());
      return b.top>=0&&b.bottom<mic.top&&b.left>=0&&b.right<=innerWidth
        && scroller.scrollWidth<=scroller.clientWidth+1
        && buttons.every((v,i)=>Math.abs(v.height-v.width)<.01&&v.width>=36&&v.left>=b.left&&v.right<=b.right
        && buttons.every((w,j)=>i===j||Math.hypot(v.x+v.width/2-w.x-w.width/2,v.y+v.height/2-w.y-w.height/2)>=(v.width+w.width)/2+5));
    }""")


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
    expect(buttons).to_have_count(count)
    expect(page.locator('#vibe-page')).to_be_hidden()
    expect(page.locator('#desktop-results')).to_be_hidden()


with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':1440,'height':810})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',handle)
    page.add_init_script("""window.launch=[];
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(frames,opts){
        if(this.matches('#mail-icons .envelope'))launch.push(opts.delay);
        return animate.call(this,frames,opts);
      };
      window.addEventListener('DOMContentLoaded',()=>{
        window.quickVoice.record=async(signal,listen)=>{listen();return btoa('x'.repeat(16000))};
      });""")
    page.goto(site)
    buttons=page.locator('#mail-icons button')
    pill=page.locator('#mail-pill')
    expect(page.locator('#mail-bubbles')).to_be_hidden()
    assert not seen and not opened
    ask('Check my emails',122)
    settled()
    page.click('#drift-toggle')
    expect(page.locator('#drift-toggle')).to_have_attribute('aria-pressed','true')
    expect(page.locator('#field-count')).to_have_text('122')
    check_layout()
    assert page.evaluate('launch.length===122 && Math.max(...launch)>300')
    assert len(seen)==1 and not opened
    assert page.evaluate("document.getElementById('field-scroll').scrollHeight<=document.getElementById('field-scroll').clientHeight+1")
    capture('field')
    # Projected sizes vary with depth. Parallax only follows empty space.
    assert buttons.evaluate_all("""a=>new Set(a.map(b=>b.style.getPropertyValue('--hue'))).size>=6
        && parseFloat(a[0].style.getPropertyValue('--orb'))>2*parseFloat(a.at(-1).style.getPropertyValue('--orb'))""")
    color=buttons.first.evaluate("b=>b.style.getPropertyValue('--hue')")
    plane=page.locator('#field-scroll').bounding_box()
    near_before=buttons.first.bounding_box()['x']
    far_before=buttons.last.bounding_box()['x']
    page.mouse.move(plane['x']+3,plane['y']+4)
    page.wait_for_function("document.getElementById('mail-icons').style.getPropertyValue('--look-x')!==''")
    settled()
    near_shift=buttons.first.bounding_box()['x']-near_before
    far_shift=buttons.last.bounding_box()['x']-far_before
    assert near_shift>far_shift>0
    check_layout()
    # A new message can arrive without moving the target under the pointer.
    centers=buttons.evaluate_all("a=>a.map(b=>[b.offsetLeft,b.offsetTop])")
    sample.insert(0,'arrival')
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(buttons).to_have_count(123)
    settled()
    check_layout()
    assert centers==buttons.evaluate_all("a=>a.slice(1).map(b=>[b.offsetLeft,b.offsetTop])")
    sample.pop(0)
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(buttons).to_have_count(122)
    assert not opened
    for i in [0,60,121]:
        buttons.nth(i).click()
        expect(pill.locator('dd')).to_have_text(['Nina Shah','nina@example.test','Studio review '+str(i)])
        settled()
        assert pill.evaluate("""e=>{
          const p=e.getBoundingClientRect();
          const b=document.querySelector('#mail-icons [aria-expanded=true]').getBoundingClientRect();
          return p.left>=0&&p.right<=innerWidth&&p.top>=0&&p.bottom<innerHeight-96&&
            (p.right<=b.left||p.left>=b.right||p.bottom<=b.top||p.top>=b.bottom);
        }""")
        if i==60:capture('field-open')
        page.keyboard.press('Escape')
    assert opened==['0','60','121']
    # Highlight keeps the original field in view until the owner chooses to narrow it.
    boxes=buttons.evaluate_all("a=>a.map(e=>e.getBoundingClientRect().toJSON())")
    ask('Light up this sender',122,True)
    lit=page.locator('#mail-icons button.lit')
    expect(lit).to_have_count(12)
    assert seen[-1]['filters']=={'from':'nina@example.test'}
    assert boxes==buttons.evaluate_all("a=>a.map(e=>e.getBoundingClientRect().toJSON())")
    settled()
    assert lit.first.evaluate("e=>Number(getComputedStyle(e).opacity)")>buttons.last.evaluate("e=>Number(getComputedStyle(e).opacity)")
    capture('field-lit')
    ask('Keep those',12)
    assert buttons.first.evaluate("b=>b.style.getPropertyValue('--hue')")==color
    expect(lit).to_have_count(0)
    assert seen[-1]['filters']=={'from':'nina@example.test'}
    ask('Undo',122)
    ask('Light up the ones from none',122)
    expect(page.locator('#field-keep')).to_be_hidden()
    expect(page.locator('#field-status')).to_contain_text('0 lit')
    page.click('#field-unlight')
    expect(page.locator('#field-unlight')).to_be_hidden()
    assert opened==['0','60','121']
    ask('Hide promotions',57,True)
    assert seen[-1]['filters']=={'hide':['promotions']}
    ask('Only from Nina',12)
    assert seen[-1]['filters']=={'hide':['promotions'],'from':'nina'}
    check_layout()
    capture('field-narrowed')
    ask('Just today',3,True)
    assert seen[-1]['filters']['during']=='today'
    ask('Undo',12)
    assert 'during' not in seen[-1]['filters']
    ask('About missing',0)
    expect(page.locator('#field-status')).to_contain_text('No unread')
    page.click('#field-reset')
    expect(buttons).to_have_count(122)
    assert seen[-1]['filters']=={}
    buttons.first.click()
    expect(pill).to_be_visible()
    ask('Only this sender',12,True)
    assert seen[-1]['filters']=={'from':'nina@example.test'}
    page.get_by_role('button',name='Clear From nina@example.test').click()
    expect(buttons).to_have_count(122)
    ask('Gather',122)
    expect(page.locator('#mail-restore')).to_be_visible()
    page.click('#mail-restore')
    expect(buttons.first).to_be_visible()
    before=len(seen)
    ask('Mark all my emails read',122)
    expect(page.locator('#desktop-voice-status')).to_contain_text('Try')
    assert len(seen)==before
    page.emulate_media(reduced_motion='reduce')
    # Wait for the preference change event, without waiting for the flights.
    page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
    assert page.evaluate("document.getElementById('mail-icons').getAnimations({subtree:true}).length===0")
    page.evaluate('launch.length=0')
    still=buttons.first.bounding_box()
    page.mouse.move(plane['x']+plane['width']-4,plane['y']+4)
    settled()
    assert buttons.first.bounding_box()==still
    ask('Show all unread emails',122,True)
    assert page.evaluate('launch.length===0')
    buttons.first.focus()
    page.keyboard.press('ArrowRight')
    expect(buttons.nth(1)).to_be_focused()
    page.keyboard.press('ArrowUp')
    assert not buttons.nth(1).evaluate('el=>document.activeElement===el')
    page.keyboard.press('End')
    expect(buttons.last).to_be_focused()
    page.keyboard.press('Home')
    expect(buttons.first).to_be_focused()
    for w,h in [(1920,870),(1024,720),(768,640),(390,844),(320,568)]:
        page.set_viewport_size({'width':w,'height':h})
        page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
        check_layout()
        if w==390:capture('field-mobile')
        buttons.last.click()
        expect(pill).to_be_visible()
        box=pill.bounding_box()
        assert box['x']>=0 and box['x']+box['width']<=w+1 and box['y']+box['height']<page.locator('#desktop-voice').bounding_box()['y']
        if w==390:capture('field-mobile-open')
        page.keyboard.press('Escape')
    missing=True
    buttons.last.click()
    expect(buttons).to_have_count(121)
    expect(pill).to_be_hidden()
    big=True
    ask('Check my emails',500)
    expect(page.locator('#field-count')).to_have_text('500+')
    ask('Next page',2)
    assert seen[-1]['page']=='more'
    ask('Previous page',500)
    assert seen[-1]['page']==''
    big=False
    page.click('[data-page=account]')
    expect(buttons).to_have_count(0)
    page.uncheck('#mail-bubbles-enabled')
    page.click('[data-page=overview]')
    expect(buttons).to_have_count(0)
    ask('Light up emails from Nina',122)
    expect(lit).to_have_count(12)
    ask('Clear lights',122)
    expect(lit).to_have_count(0)
    ask('Show me all my unread emails',122)
    ask('Just today',3)
    page.click('#field-gather')
    expect(page.locator('#mail-bubbles')).to_be_hidden()
    assert not page.evaluate("/nina|studio review/i.test(JSON.stringify([localStorage,sessionStorage]))")
    assert not errors,errors
    assert set(actions)<={'restore','session','jupiter-remote','jupiter-dictate','account'}
    browser.close()
    print('PASS 122 envelopes, lazy headers, typed and spoken narrowing, undo, pagination, mobile, privacy and no mutations')
