"""Navigation uses synthetic messages. Only an explicit mail request opens the field."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
site = os.environ.get('STUDIO_TEST_SITE', 'https://studio.test/')
remote = []
errors = []
phrase = ''


def handle(route):
    req = route.request
    if req.url == site+'api/workspace':
        body = req.post_data_json
        action = body['action']
        if action == 'restore':
            return route.fulfill(json={'signedIn': True})
        if action == 'session':
            return route.fulfill(json={'ok': True})
        if action == 'jupiter-dictate':
            return route.fulfill(json={'text': phrase})
        if action == 'jupiter-remote':
            assert body['account'] == 'workspace'
            service = body['service']
            remote.append(service)
            if service == 'calendar':
                return route.fulfill(json={'source': 'Test calendar', 'items': ['10 AM · Test run']})
            if service == 'unread-list':
                return route.fulfill(json={'ids': [str(i) for i in range(122)], 'next': ''})
            if service == 'unread-header':
                return route.fulfill(json={'header': {
                    'name': 'Nina', 'email': 'nina@example.test', 'subject': 'Winter studio review'}})
        return route.fulfill(status=400, json={'error': 'Unexpected action'})
    if not req.url.startswith(site) or req.method != 'GET':
        return route.abort()
    if site != 'https://studio.test/':
        return route.continue_()
    path = root/(req.url[len(site):] or 'index.html')
    return route.fulfill(path=str(path)) if path.is_file() else route.fulfill(status=404)


def ask(text, spoken=False):
    global phrase
    if spoken:
        phrase = text
        page.click('#desktop-voice')
    else:
        page.click('#desktop-options')
        page.fill('#desktop-question', text)
        page.press('#desktop-question', 'Enter')
    expect(mic).to_have_attribute('aria-pressed', 'false')


def center(button):
    b = button.bounding_box()
    return (b['x']+b['width']/2, b['y']+b['height']/2)


def wait_for_flights():
    buttons.first.wait_for()
    page.evaluate("""async () => Promise.all(document.querySelector('#mail-icons')
         .getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})))""")


def pinch():
    session = page.context.new_cdp_session(page)
    x, y = center(viewport)
    for event, gap in [('touchStart', 44), ('touchMove', 62), ('touchMove', 85), ('touchEnd', 0)]:
        points = [{'id': i, 'x': x+sign*gap, 'y': y} for i, sign in enumerate([-1, 1])]
        session.send('Input.dispatchTouchEvent', {'type': event, 'touchPoints': points if gap else []})
    session.detach()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1440, 'height': 810}, has_touch=True)
    page.route('**/*', handle)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("""localStorage.setItem('studio.mailBubbles','on');
        window.addEventListener('DOMContentLoaded',()=>{
          window.quickVoice.record=async(signal,listen)=>{listen();return btoa('x'.repeat(16000))};
        });""")
    page.goto(site)
    mic = page.locator('#desktop-voice')
    rings = page.locator('.ava-rings')
    viewport = page.locator('#field-scroll')
    buttons = page.locator('#mail-icons button')
    scale = page.locator('#view-scale')
    toggle = page.locator('#drift-toggle')
    field = page.locator('#mail-bubbles')
    expect(rings).to_be_visible()
    expect(page.locator('#ava-clock')).not_to_have_text('')
    assert all(abs(a-b)<1 for a, b in zip(center(mic), (720, 405)))
    options = page.locator('#desktop-options')
    point = center(options)
    options.click()
    expect(page.locator('#desktop-question')).to_be_visible()
    assert center(options) == point
    options.click()
    expect(field).to_be_hidden()
    ask('Check my calendar')
    expect(page.locator('#desktop-results')).to_be_visible()
    expect(rings).to_be_hidden()
    assert remote == ['calendar']
    ask('Check my emails', spoken=True)
    expect(buttons).to_have_count(122)
    expect(rings).to_be_hidden()
    expect(toggle).to_have_attribute('aria-pressed', 'false')
    wait_for_flights()
    first, far = buttons.first, buttons.last
    # Hover anchors one envelope. Others continue to drift in three dimensions.
    page.mouse.move(*center(first))
    page.wait_for_timeout(190)
    target = first.bounding_box()
    before = far.bounding_box()
    page.wait_for_timeout(600)
    assert first.bounding_box() == target and far.bounding_box() != before
    ask('Pause floating', spoken=True)
    expect(toggle).to_have_attribute('aria-pressed', 'true')
    still = far.bounding_box()
    page.wait_for_timeout(260)
    assert far.bounding_box() == still
    x, y = center(first)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+142, y+40, steps=7)
    page.mouse.up()
    assert center(first)[0]-x > center(far)[0]-still['x'] > 60
    expect(page.locator('#mail-pill')).to_be_hidden()
    assert remote == ['calendar', 'unread-list']
    page.mouse.wheel(0, -350)
    expect(scale).to_have_text('163%')
    page.wait_for_timeout(850)
    assert first.bounding_box()['width'] > target['width']*1.6
    page.click('#view-fit')
    expect(scale).to_have_text('100%')
    page.wait_for_timeout(850)
    viewport.focus()
    page.keyboard.press('=')
    expect(scale).to_have_text('130%')
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('0')
    expect(scale).to_have_text('100%')
    ask('Zoom out', spoken=True)
    expect(scale).to_have_text('77%')
    ask('Pan right')
    ask('Reset the view')
    expect(scale).to_have_text('100%')
    assert remote == ['calendar', 'unread-list']
    page.click('#field-close')
    expect(rings).to_be_visible()
    expect(buttons).to_have_count(0)
    page.reload()
    page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_timeout(900)
    expect(field).to_be_hidden()
    assert remote == ['calendar', 'unread-list']

    page.set_viewport_size({'width': 390, 'height': 844})
    expect(rings).to_be_visible()
    ask('Show all unread')
    expect(buttons).to_have_count(122)
    expect(toggle).to_have_attribute('aria-pressed', 'true')
    wait_for_flights()
    pinch()
    expect(scale).not_to_have_text('100%')
    assert int(scale.text_content().strip('%')) > 170
    assert 'unread-header' not in remote
    page.click('#view-fit')
    page.wait_for_timeout(850)
    page.touchscreen.tap(*center(first))
    expect(page.locator('#mail-pill dd')).to_have_text(['Nina', 'nina@example.test', 'Winter studio review'])
    page.keyboard.press('Escape')
    expect(page.locator('#mail-pill')).to_be_hidden()
    ask('Resume floating')
    expect(toggle).to_have_attribute('aria-pressed', 'false')
    page.emulate_media(reduced_motion='reduce')
    expect(toggle).to_be_disabled()
    page.click('#zoom-in')
    expect(scale).to_have_text('130%')
    page.click('#view-fit')
    expect(scale).to_have_text('100%')
    assert remote == ['calendar', 'unread-list', 'unread-list', 'unread-header']
    # Even on a narrow phone at maximum zoom, a selected bubble leaves
    # room to see all three short fields together.
    page.set_viewport_size({'width': 320, 'height': 568})
    page.wait_for_function("document.querySelector('#field-scroll').clientWidth<300")
    for _ in range(6):
        page.click('#zoom-in')
    expect(scale).to_have_text('400%')
    page.touchscreen.tap(*center(viewport))
    preview = page.locator('#mail-pill')
    expect(preview).to_be_visible()
    assert preview.evaluate("""p=>{
      const v=p.getBoundingClientRect();
      const m=document.querySelector('#desktop-voice').getBoundingClientRect();
      const b=document.querySelector('#mail-icons [aria-expanded=true]').getBoundingClientRect();
      return p.scrollHeight<=p.clientHeight+1 && v.bottom<m.top && (v.bottom<=b.top || v.top>=b.bottom);
    }""")
    assert remote.count('unread-header') == 2
    ask('Close my inbox', spoken=True)
    expect(field).to_be_hidden()
    expect(rings).to_be_visible()
    expect(buttons).to_have_count(0)
    assert not errors, errors
    browser.close()
    print('PASS quiet Home, mic, drift, drag, zoom, voice navigation, touch, reduced motion and dismissal')
