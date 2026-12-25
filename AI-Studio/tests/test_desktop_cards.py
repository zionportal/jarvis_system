"""Desktop voice UI, read-only result cards, permissions and privacy with test data."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
site = os.environ.get('STUDIO_TEST_SITE', 'https://studio.test/')
mail = [
    'Unread · Maya Chen <maya@example.test> — Updated illustrations for the winter issue',
    'Unread · Luis Reyes <luis@example.test> — Studio notes and the new floor plan',
    'The Workshop <hello@example.test> — Your reservation is confirmed',
    'Unread · Connie Park <connie@example.test> — Two quick questions on the latest draft',
    'Aaron Ellis <aaron@example.test> — The December review is ready',
]
headers = []
events = ['Thu Dec 24 09:30 AM · Morning check-in', 'Thu Dec 24 01:00 PM · Design review',
          'Thu Dec 24 04:15 PM · Record podcast with Maya']
calls = []
phrase = ''
deny = False
offline = False


def handle(route):
    request = route.request
    if request.url == site+'api/workspace':
        body = request.post_data_json
        action = body['action']
        if action=='restore':
            return route.fulfill(json={'signedIn':not deny and 'authorization' in request.headers})
        calls.append((action, body.get('service'), body.get('account'), body.get('query') if action!='jupiter-dictate' else 'clip'))
        if deny:
            return route.fulfill(status=401, json={'error':'Sign in again.'})
        if action == 'session':
            return route.fulfill(json={'ok':True})
        if action == 'account':
            return route.fulfill(json={'email':'owner@example.test','role':'super_admin'})
        if action == 'jupiter-dictate':
            return route.fulfill(json={'text':phrase})
        if action == 'jupiter-remote':
            service = body['service']
            if service == 'profiles':
                return route.fulfill(json={'items':{'workspace':'Test workspace','stacks':'Second profile'}})
            if service == 'verify':
                return route.fulfill(json={'items':{'calendar':'connected','inbox':'connected'}})
            if offline:
                return route.fulfill(status=503,json={'error':'Jupiter is unavailable.'})
            if service == 'inbox':
                items = [row for row in mail if row.startswith('Unread')] if body['query']=='is:unread' else mail
                return route.fulfill(json={'source':'Test workspace · Inbox','items':items,'headers':headers})
            if service == 'calendar':
                return route.fulfill(json={'source':'Test workspace · Calendar · '+body['query'],'items':events})
        return route.fulfill(status=400,json={'error':'Unexpected request'})
    if not request.url.startswith(site) or request.method!='GET':
        return route.abort()
    if site != 'https://studio.test/':
        return route.continue_()
    path=root/(request.url[len(site):] or 'index.html')
    return route.fulfill(path=str(path)) if path.is_file() else route.fulfill(status=404)


def ask(text):
    global phrase
    phrase=text
    page.click('#desktop-voice')
    expect(page.locator('#desktop-voice')).to_have_attribute('aria-pressed','false')
    expect(page.locator('#jupiter')).to_be_hidden()
    expect(page.locator('#vibe-page')).to_be_hidden()


def capture(name):
    if os.environ.get('STUDIO_LAYOUT_DIR'):
        page.screenshot(path=str(Path(os.environ['STUDIO_LAYOUT_DIR'])/(name+'.png')),animations='disabled')


def resize(width,height):
    page.set_viewport_size({'width':width,'height':height})
    # Chromium may report the new innerWidth before the old desktop media
    # rules have cleared. Check the applied layout before measuring boxes.
    expect(deck).to_have_css('left','8px' if width<=760 else '106px')
    page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")


def fits():
    assert page.evaluate("""() => {
      const deck=document.querySelector('#desktop-results');
      const cards=[...deck.querySelectorAll('.result-card')].map(e=>e.getBoundingClientRect());
      const bubbles=[...deck.querySelectorAll('.result-envelope')].map(e=>e.getBoundingClientRect());
      const boxes=cards.concat(bubbles);
      const mic=document.querySelector('#desktop-voice').getBoundingClientRect();
      return deck.scrollWidth<=deck.clientWidth+1 && deck.getBoundingClientRect().bottom<mic.top
        && cards.every(b=>b.width>=240) && bubbles.every(b=>b.width>=44 && b.width<=68 && b.width===b.height)
        && boxes.every((b,i)=>b.left>=0 && b.right<=innerWidth &&
          boxes.every((a,j)=>j===i||a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom));
    }""")


with sync_playwright() as playwright:
    browser=playwright.chromium.launch()
    page=browser.new_page(viewport={'width':1440,'height':900},reduced_motion='reduce')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',handle)
    page.add_init_script("""sessionStorage.setItem('aiStudioSession','owner-fixture');
        localStorage.setItem('studio.mailBubbles','off');
        window.addEventListener('DOMContentLoaded',()=>{
          window.quickVoice.record=async(signal,listen)=>{
            window.started=(window.started||0)+1;
            listen();
            return btoa('x'.repeat(16000));
          };
        });""")
    page.goto(site)
    assert page.evaluate("() => {const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size;}")
    deck=page.locator('#desktop-results')
    expect(deck).to_be_hidden()
    capture('idle')
    bubbles=page.locator('#result-envelopes .envelope')
    pill=page.locator('#result-pill')
    fields=pill.locator('dd')
    ask('Ava, show me my top five emails')
    expect(bubbles).to_have_count(5)
    expect(deck.locator('.result-card')).to_have_count(0)
    expect(deck.locator('.envelope.unread')).to_have_count(3)
    expect(pill).to_be_hidden()
    expect(deck).not_to_contain_text('Maya Chen')
    assert calls[-1]==('jupiter-remote','inbox','workspace','')
    assert not page.evaluate('document.getAnimations().some(a=>a.effect?.target?.classList.contains("result-envelope"))')
    fits()
    capture('inbox')
    positions=bubbles.evaluate_all("els=>els.map(e=>e.getBoundingClientRect().y)")
    for i,row in enumerate(mail):
        sender,subject=row.removeprefix('Unread · ').split(' — ')
        name,address=sender.rstrip('>').split(' <')
        bubbles.nth(i).click()
        expect(fields).to_have_text([name,address,subject])
        expect(deck.locator('.envelope[aria-expanded=true]')).to_have_count(1)
        assert pill.evaluate("""el=>{
          const [name,email,subject]=[...el.querySelectorAll('dd')].map(e=>e.getBoundingClientRect());
          const button=document.querySelector('#result-envelopes [aria-expanded=true]').getBoundingClientRect();
          const x=button.left+button.width/2;
          return name.right<x && email.left>x && subject.top>Math.max(name.bottom,email.bottom)
            && Math.abs(subject.left+subject.width/2-x)<2 && name.left>0 && email.right<innerWidth;
        }""")
        assert positions==bubbles.evaluate_all("els=>els.map(e=>e.getBoundingClientRect().y)")
        if i==2:capture('request-open')
    bubbles.last.click()
    expect(pill).to_be_hidden()
    expect(fields).to_have_text(['','',''])
    bubbles.first.click()
    page.keyboard.press('Escape')
    expect(pill).to_be_hidden()
    expect(bubbles.first).to_be_focused()
    bubbles.first.click()
    page.mouse.click(9,9)
    expect(pill).to_be_hidden()
    bubbles.first.focus()
    page.keyboard.press('Enter')
    expect(pill).to_be_visible()
    page.click('#result-dismiss')
    expect(bubbles).to_have_count(4)
    expect(page.locator('#cards-source')).to_contain_text('4 messages')
    expect(pill).to_be_hidden()
    bubbles.first.click()
    expect(fields.first).to_have_text('Luis Reyes')
    page.click('#cards-gather')
    expect(deck).to_be_hidden()
    expect(page.locator('#cards-restore')).to_have_text('Show 4 emails')
    page.click('#cards-restore')
    expect(deck).to_be_visible()
    expect(bubbles).to_have_count(4)
    expect(pill).to_be_hidden()
    page.keyboard.press('Escape')
    expect(bubbles).to_have_count(0)
    assert len(calls)==3
    # Typed and spoken questions use identical commands and bubbles. No dictation,
    # Gemini, saved chat or microphone for a typed question.
    def type_question(text,submit='Enter'):
        page.click('#desktop-options')
        field=page.locator('#desktop-question')
        field.fill(text)
        if submit=='Enter':
            field.press('Enter')
        else:
            page.get_by_role('button',name='Ask Ava by text').click()
        expect(page.locator('#desktop-voice-menu')).to_be_hidden()
        expect(field).to_have_value('')
        expect(page.locator('#desktop-voice')).to_have_attribute('aria-pressed','false')

    starts=page.evaluate('started')
    before=len(calls)
    type_question("Show me the top 5 emails from my inbox")
    expect(bubbles).to_have_count(5)
    expect(page.locator('#cards-source')).to_contain_text('Latest 5 messages')
    assert calls[before:]==[('session',None,None,None),('jupiter-remote','inbox','workspace','')]
    typed=deck.inner_text()
    capture('typed-inbox')
    type_question('Show my top two unread emails','click')
    expect(bubbles).to_have_count(2)
    expect(deck.locator('.envelope.unread')).to_have_count(2)
    bubbles.last.click()
    expect(fields.first).to_have_text('Luis Reyes')
    assert calls[-1]==('jupiter-remote','inbox','workspace','is:unread')
    type_question('Check my calendar and my last three emails')
    expect(bubbles).to_have_count(3)
    expect(page.locator('.result-card.calendar')).to_have_count(3)
    before=len(calls)
    type_question('Delete the top five emails')
    expect(deck).to_be_hidden()
    expect(page.locator('#desktop-voice-status')).to_contain_text('Try')
    assert not any(c[0]!='session' for c in calls[before:])
    assert page.evaluate('started')==starts
    ask("Show me the top five emails from my inbox")
    expect(bubbles).to_have_count(5)
    assert deck.inner_text()==typed
    for width,height in [(1024,768),(768,640),(390,844),(320,568),(1280,800)]:
        resize(width,height)
        bubbles.first.click()
        expect(fields.first).to_have_text('Maya Chen')
        fits()
        box=pill.bounding_box()
        assert box['x']>=0 and box['x']+box['width']<=width
        assert box['y']>bubbles.first.bounding_box()['y'] and box['y']+box['height']<page.locator('#desktop-voice').bounding_box()['y']
        if width==390:capture('request-mobile')
        bubbles.first.click()
    page.click('#cards-close')
    ask("What's on my calendar?")
    expect(page.locator('.result-card.calendar')).to_have_count(3)
    expect(page.locator('.card-heading').first).to_have_text('9:30 AM')
    assert calls[-1]==('jupiter-remote','calendar','workspace','today')
    fits()
    capture('calendar')
    ask('Check my calendar and my unread emails')
    expect(page.locator('.result-card.calendar')).to_have_count(3)
    expect(bubbles).to_have_count(3)
    assert calls[-1]==('jupiter-remote','inbox','workspace','is:unread')
    capture('both')
    for width,height in [(1024,700),(768,680),(390,844),(320,568)]:
        resize(width,height)
        expect(deck).to_have_css('--columns','2' if width>=768 else '1')
        fits()
        if width==390:capture('phone')
    page.locator('.card-body').last.click()
    expect(page.locator('.card-detail').last).to_be_visible()
    page.locator('#cards-close').click()
    expect(deck).to_be_hidden()
    page.click('#desktop-options')
    field=page.locator('#desktop-question')
    field.fill('Check my emails')
    page.evaluate("document.body.classList.add('keyboard-open');document.documentElement.style.setProperty('--keyboard-inset','245px')")
    expect(field).to_be_visible()
    assert field.bounding_box()['y']+field.bounding_box()['height']<568-245
    capture('phone-type')
    page.keyboard.press('Escape')
    expect(field).to_have_value('')
    page.evaluate("document.body.classList.remove('keyboard-open');document.documentElement.style.removeProperty('--keyboard-inset')")
    resize(1280,800)
    page.emulate_media(reduced_motion='no-preference')
    page.evaluate("""()=>{
        window.fly=[];
        const animate=Element.prototype.animate;
        Element.prototype.animate=function(frames,opts){
          if(this.classList.contains('result-envelope')){
            // The options arrow returns after the request, moving the mic.
            // Sample both centers at launch, before that layout change.
            const mic=document.getElementById('desktop-voice').getBoundingClientRect();
            const box=this.getBoundingClientRect();
            const offset=new DOMMatrix(frames[0].transform);
            fly.push([frames[0].transform,opts.delay,
              box.left+box.width/2+offset.m41-(mic.left+mic.width/2),
              box.top+box.height/2+offset.m42-(mic.top+mic.height/2)]);
          }
          return animate.call(this,frames,opts);
        };
    }""")
    ask('Show me my top 5 emails')
    animation=page.evaluate('fly')
    assert [item[1] for item in animation]==[0,42,84,126,168]
    assert all('translate(' in item[0] for item in animation)
    assert all(abs(dx)<1 and abs(dy)<1 for _,_,dx,dy in animation),animation
    page.evaluate("""async()=>{await Promise.all(document.getAnimations()
        .filter(a=>a.effect?.target?.classList.contains('result-envelope')).map(a=>a.finished))}""")
    fits()
    bubbles.first.click()
    expect(fields.first).to_have_text('Maya Chen')
    page.evaluate("()=>Promise.all(document.getAnimations().map(a=>a.finished))")
    capture('first-pills')
    page.emulate_media(reduced_motion='reduce')
    bubbles.last.click()
    assert pill.evaluate('el=>el.getAnimations({subtree:true}).length===0')
    page.click('#cards-close')
    page.click('#desktop-options')
    expect(page.locator('#desktop-live')).to_be_visible()
    capture('voice-menu')
    page.keyboard.press('Escape')
    expect(page.locator('#desktop-voice-menu')).to_be_hidden()
    # A late recognizer result must never reopen dismissed cards or launch another lookup.
    page.evaluate("""()=>{
      const original=window.quickVoice.record;
      window.quickVoice.record=async(signal,listen)=>{
        window.quickVoice.record=original;
        listen();
        return new Promise(resolve=>{window.finishCapture=()=>resolve('cancelled');});
      };
    }""")
    before=len(calls)
    page.click('#desktop-voice')
    expect(page.locator('#desktop-voice-label')).to_have_text('Listening…')
    capture('listening')
    page.click('#desktop-voice')
    page.evaluate('finishCapture()')
    expect(deck).to_be_hidden()
    assert [c[0] for c in calls[before:]]==['session']
    events.clear()
    ask('Check my calendar tomorrow')
    expect(deck).to_contain_text('No events')
    expect(deck).to_contain_text('Tomorrow')
    capture('empty')
    mail[:]=['Unread · <script>bad</script> — <img src=x onerror=alert(1)>']
    ask('Show my last five emails')
    bubbles.first.click()
    expect(deck).to_contain_text('<img')
    assert deck.locator('img,script').count()==0
    headers[:]=[{'name':'Example — Team','email':'mail@example.test',
                 'subject':'<img> — '+'x'*350,'unread':False}]
    ask('Show me my top 5 emails')
    expect(bubbles).to_have_count(1)
    bubbles.first.click()
    expect(fields).to_have_text(['Example — Team','mail@example.test','<img> — '+'x'*350])
    assert pill.locator('img').count()==0 and pill.evaluate('p=>p.scrollWidth<=p.clientWidth')
    expect(deck.locator('.envelope.unread')).to_have_count(0)
    page.click('#result-dismiss')
    expect(deck).to_be_hidden()
    expect(fields).to_have_text(['','',''])
    headers.clear()
    mail.clear()
    ask('Check my last 5 emails')
    expect(deck).to_contain_text('No matching mail')
    expect(bubbles).to_have_count(0)
    ask('Check my emails and then delete them')
    expect(deck).to_be_hidden()
    expect(page.locator('#desktop-voice-status')).to_contain_text('Try')
    assert calls[-1][0]=='jupiter-dictate'
    offline=True
    ask('Check my calendar')
    expect(deck).to_contain_text('Jupiter is unavailable')
    offline=False
    page.click('[data-page=account]')
    expect(page.locator('#account-email')).to_have_text('owner@example.test')
    page.click('#jupiter-open')
    page.select_option('#j-profile','stacks')
    page.keyboard.press('Escape')
    page.click('[data-page=overview]')
    before=len(calls)
    ask('Check my email')
    assert not any(c[1]=='inbox' for c in calls[before:])
    expect(deck).to_contain_text('For Gmail')
    ask('Check my calendar')
    assert calls[-1][2]=='stacks'
    page.evaluate("window.dispatchEvent(new Event('pagehide'))")
    expect(page.locator('#cards-grid')).to_be_empty()
    ask('Check my calendar')
    page.click('[data-page=studio]')
    expect(page.locator('#cards-grid')).to_be_empty()
    page.click('[data-page=overview]')
    deny=True
    starts=page.evaluate('started')
    page.click('#desktop-voice')
    expect(page.locator('#vibe-signin')).to_be_visible()
    assert page.evaluate('started')==starts
    assert not errors,errors
    assert [c[0] for c in calls].count('account')==1
    assert {c[0] for c in calls}=={'session','account','jupiter-dictate','jupiter-remote'}
    browser.close()
    print('PASS: one-click mic, inbox, calendar, combined inquiries, responsive layout, safe dismissal, grants, expired auth and no Gemini or history requests')
