"""Desktop voice UI, read-only result cards, permissions and privacy with test data."""
import base64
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
        if action=='jupiter-remote' and body.get('service')=='contacts' and not deny:
            assert body['account']=='workspace' and body['query']==''
            return route.fulfill(json={'contacts':[],'next':''})
        calls.append((action, body.get('service'), body.get('account'), body.get('query') if action!='jupiter-dictate' else 'clip'))
        if deny:
            return route.fulfill(status=401, json={'error':'Sign in again.'})
        if action == 'audio-library':
            return route.fulfill(json={'material':base64.b64encode(bytes(32)).decode()})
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
      const boxes=cards;
      const mic=document.querySelector('#desktop-voice').getBoundingClientRect();
      return deck.scrollWidth<=deck.clientWidth+1 && deck.getBoundingClientRect().bottom<mic.top
        && cards.every(b=>b.width>=240)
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
    center=page.locator('#mail-center')
    reader=page.locator('#mail-panes .current')
    count=page.locator('#mail-count')
    name=reader.locator('strong')
    expect(center).to_be_hidden()
    ask('Ava, show me my top five emails')
    expect(count).to_have_text('5 emails')
    expect(deck).to_be_hidden()
    expect(name).to_have_text('Maya Chen')
    expect(reader.locator('.mail-from span')).to_have_text('maya@example.test')
    expect(reader.locator('.mail-body')).to_contain_text('Only the header')
    assert calls[-1]==('jupiter-remote','inbox','workspace','')
    expect(page.locator('.mail-peek')).to_have_count(3)
    page.click('#mail-back')
    expect(name).to_have_text('Aaron Ellis')
    page.click('#mail-next')
    expect(name).to_have_text('Maya Chen')
    page.locator('.mail-peek').nth(1).focus()
    page.keyboard.press('Enter')
    expect(name).to_have_text('The Workshop')
    capture('request-open')
    page.click('#mail-gather')
    expect(center).to_be_hidden()
    expect(page.locator('#mail-restore')).to_have_text('Show email · 5')
    page.click('#mail-restore')
    expect(name).to_have_text('The Workshop')
    page.keyboard.press('Escape')
    expect(reader).to_have_count(0)
    expect(page.locator('#desktop-voice')).to_be_focused()
    assert len(calls)==3
    # Typed and spoken questions use identical commands. No dictation,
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
    expect(count).to_have_text('5 emails')
    assert calls[before:]==[('session',None,None,None),('jupiter-remote','inbox','workspace','')]
    typed=reader.inner_text()
    capture('typed-inbox')
    type_question('Show my top two unread emails','click')
    expect(count).to_have_text('2 unread')
    page.click('#mail-next')
    expect(name).to_have_text('Luis Reyes')
    assert calls[-1]==('jupiter-remote','inbox','workspace','is:unread')
    type_question('Check my calendar and my last three emails')
    expect(count).to_have_text('3 emails')
    expect(page.locator('#mail-agenda p')).to_have_count(3)
    before=len(calls)
    type_question('Delete the top five emails')
    expect(deck).to_be_hidden()
    expect(page.locator('#desktop-voice-status')).to_contain_text('Try')
    assert not any(c[0]!='session' for c in calls[before:])
    assert page.evaluate('started')==starts
    ask("Show me the top five emails from my inbox")
    expect(count).to_have_text('5 emails')
    assert reader.inner_text()==typed
    page.click('#mail-close')
    ask("What's on my calendar?")
    expect(page.locator('.result-card.calendar')).to_have_count(3)
    expect(page.locator('.card-heading').first).to_have_text('9:30 AM')
    assert calls[-1]==('jupiter-remote','calendar','workspace','today')
    fits()
    capture('calendar')
    ask('Check my calendar and my unread emails')
    expect(page.locator('#mail-agenda p')).to_have_count(3)
    expect(count).to_have_text('3 unread')
    assert calls[-1]==('jupiter-remote','inbox','workspace','is:unread')
    capture('both')
    ask("What's on my calendar?")
    expect(center).to_be_hidden()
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
    expect(reader).to_contain_text('<img')
    assert reader.locator('img,script').count()==0
    headers[:]=[{'name':'Example — Team','email':'mail@example.test',
                 'subject':'<img> — '+'x'*350,'unread':False}]
    ask('Show me my top 5 emails')
    expect(count).to_have_text('1 email')
    expect(name).to_have_text('Example — Team')
    expect(reader.locator('.mail-from span')).to_have_text('mail@example.test')
    expect(reader.locator('h3')).to_have_text('<img> — '+'x'*350)
    assert reader.locator('img').count()==0 and reader.locator('.mail-copy').evaluate('p=>p.scrollWidth<=p.clientWidth')
    page.click('#mail-close')
    expect(center).to_be_hidden()
    expect(reader).to_have_count(0)
    headers.clear()
    mail.clear()
    ask('Check my last 5 emails')
    expect(deck).to_contain_text('No matching mail')
    expect(reader).to_have_count(0)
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
    expect(page.locator('#library-title')).to_contain_text('city')
    page.click('[data-page=overview]')
    deny=True
    starts=page.evaluate('started')
    page.click('#desktop-voice')
    expect(page.locator('#vibe-signin')).to_be_visible()
    assert page.evaluate('started')==starts
    assert not errors,errors
    assert [c[0] for c in calls].count('account')==1
    assert [c[0] for c in calls].count('audio-library')==1
    assert {c[0] for c in calls}=={'session','account','jupiter-dictate','jupiter-remote','audio-library'}
    browser.close()
    print('PASS: one-click mic, inbox, calendar, combined inquiries, responsive layout, safe dismissal, grants, expired auth and no Gemini or history requests')
