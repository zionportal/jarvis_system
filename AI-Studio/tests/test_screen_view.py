"""Exercise the isolated receiving display with synthetic snapshots and no network."""
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
people = ['Maya Chen', 'Eli Brooks', 'Nora Ellis', 'Sam Rivera', 'Avery Park']
subjects = ['Studio review on Tuesday', 'Recording schedule', 'Episode notes', 'New opening cut', 'Sound check']
inbox = dict(kind='mail', title='Inbox', subtitle='5 unread', sections=[
    dict(title=subject, subtitle=sender, lines=['Dec 24']) for subject, sender in zip(subjects, people)])
contacts = dict(kind='contacts', title='Contacts', sections=[
    dict(title=name, lines=[name.split()[0]+'@example.test']) for name in people])
radar = dict(kind='radar', title='Market Radar', subtitle='Saved signals', sections=[
    dict(title='Winter travel', subtitle='Google Trends · 1 of 3', lines=['Dec 24', 'US trending searches']),
    dict(title='Sources', lines=[name+' · 3' for name in
         ['Google Trends', 'Pinterest', 'Google', 'Bing', 'YouTube', 'Instagram', 'X', 'Amazon']]),
    dict(title='Checks', lines=['Daily', 'Last check · Dec 24', 'Next check · Dec 25'])])
untrusted = '<img src="https://example.test/" onerror="alert(1)">'
reader = dict(kind='email', title='Email', subtitle='1 of 5', sections=[
    dict(title='A long email', subtitle=untrusted, lines=['Dec 24', untrusted] + ['w'*600]*9 + ['Last line'])])

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    p = browser.new_page(reduced_motion='reduce', has_touch=True)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('**/*', lambda r: (errors.append(r.request.url), r.abort()))
    p.set_content('<style>body{margin:0}main{height:100dvh}</style><main></main>')
    p.add_style_tag(path=root/'screen-view.css')
    p.add_script_tag(path=root/'screen-view.js')
    p.evaluate('window.host = document.querySelector("main")')
    p.evaluate('window.view = StudioScreenView')

    def show(frame, zone='tv'):
        assert p.evaluate('([frame, zone]) => view.render(host, frame, zone)', [frame, zone])
        assert p.evaluate('''() => {
          const s = host.querySelector('.sv-scroll');
          return s.clientHeight > 0 && s.scrollWidth <= s.clientWidth &&
            host.firstElementChild.scrollWidth <= innerWidth && document.body.scrollHeight <= innerHeight;
        }''')

    def top():
        return p.locator('.sv-scroll').evaluate('s => s.scrollTop')

    for width, height in [(1280, 720), (1920, 1080), (3840, 2160)]:
        p.set_viewport_size(dict(width=width, height=height))
        for frame in (inbox, dict(inbox, sections=inbox['sections'][:4]), radar):
            show(frame)
            assert p.locator('.sv-scroll').evaluate('s => s.scrollHeight <= s.clientHeight')
    assert p.locator('.sv-station').count() == 8
    assert p.locator('.sv-current').inner_text() == 'GT'
    assert p.locator('.sv-sweep').evaluate("e => getComputedStyle(e).animationName") == 'none'

    for width, height in [(1280, 800), (800, 1280), (360, 640), (320, 568)]:
        p.set_viewport_size(dict(width=width, height=height))
        show(contacts, 'tablet')
        assert p.locator('.sv-title').all_text_contents() == people
        show(radar, 'tablet')
        show(inbox, 'tablet')
        for kind in ('email', 'day', 'cabinet', 'calendar', 'campaign', 'research', 'study', 'income', 'audio'):
            show(dict(reader, kind=kind), 'tablet')

    show(reader, 'tablet')
    assert untrusted in p.locator('.sv-details').inner_text()
    assert not p.locator('img, a, input, button, textarea, [contenteditable]').count()
    assert not p.evaluate('view.page(host, -1)')
    assert p.evaluate('view.page(host, 1)')
    first = top()
    assert first > 0
    show(reader, 'tablet')
    show(dict(reader, subtitle='1 of 6'), 'tablet')
    assert top() == first
    p.keyboard.press('PageDown')
    assert top() > first
    p.keyboard.press('ArrowLeft')
    assert top() == first
    p.keyboard.press('End')
    assert p.locator('.sv-line').last.evaluate('el => el.getBoundingClientRect().bottom <= innerHeight')
    assert not p.evaluate('view.page(host, 1)')
    p.keyboard.press('Home')
    assert not top()
    p.locator('.sv-scroll').evaluate('s => s.scrollTop = 38')
    assert p.evaluate('view.page(host, -1)') and not top()
    p.keyboard.press('PageDown')
    show(contacts, 'tablet')
    assert not top()
    show(reader, 'tablet')
    touch = p.context.new_cdp_session(p)
    for event, y in [('touchStart', 430), ('touchMove', 330), ('touchMove', 175), ('touchEnd', 0)]:
        touch.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=[dict(x=150, y=y)] if y else []))
    p.wait_for_function('host.querySelector(".sv-scroll").scrollTop > 0', timeout=2500)
    touch.detach()
    plan = dict(kind='campaign',title='Studio',subtitle='Winter',sections=[
        dict(title='Next up',subtitle='1 of 3 saved items ready for review',lines=['Blog article','Draft']),
        dict(title='Content plan',lines=['Video · Ready','Audio · Planned'])])
    for width,height in [(1200,800),(800,1200),(360,700)]:
        p.set_viewport_size(dict(width=width,height=height))
        show(plan,'tablet')
        assert p.locator('progress').evaluate('bar => bar.value===1 && bar.max===3')
        assert not p.locator('nav,button,input,a').count()
    plan['sections'][0]['subtitle']='Unscheduled'
    show(plan,'tablet')
    assert not p.locator('progress').count()
    assert not p.evaluate('frame => view.render(host, frame, "tv")', dict(reader, sections=[dict(title='x', lines=['a'*601])]))
    assert not p.locator('main > *').count()
    show(inbox)
    p.evaluate('view.clear(host)')
    assert not p.locator('main > *').count() and not p.evaluate('view.page(host, 1)')
    assert not errors, errors
    browser.close()
print('Screen views passed')
