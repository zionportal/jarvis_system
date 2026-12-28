"""Exercise the isolated receiving display with synthetic snapshots and no network."""
import os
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
    assert p.evaluate('view.layout === getComputedStyle(document.documentElement).getPropertyValue("--ava-layout").trim()')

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
    # Explode's saved plan. Older card shapes above keep the generic reader.
    display = dict(kind='campaign', title='Blue Coast Report', subtitle='Winter visitors · Coastal travel guide')
    next_item = dict(title='Next up', subtitle='2 of 6 saved items ready for review',
                     lines=['Blog article','Draft · 2027-01-05'])
    formats = dict(title='Content plan', lines=['Voice-over · Planned · Unscheduled',
        'Short video · Planned · 2027-01-07', 'Thumbnail · Ready · 2027-01-01',
        'Blog image · Ready · 2027-01-02','Pinterest pin · Planned · 2027-01-10'])
    content = dict(display, sections=[next_item,formats])

    def shot(name):
        directory = os.getenv('SCREENS_TEST_SHOTS')
        if directory:
            p.screenshot(path=str(Path(directory)/('ava-tablet-'+name+'.png')), animations='disabled')

    def fits():
        assert p.locator('.sv-scroll').evaluate('s => s.clientHeight >= s.scrollHeight')
        assert p.locator('.sv-plan-row,.sv-plan-detail,.sv-plan-id,.sv-plan-head,.sv-plan-term').evaluate_all(
            'nodes => nodes.every(e=>e.scrollWidth<=e.clientWidth)')

    for width,height in [(1280,800),(800,1280),(1024,600),(600,1024),(1200,800),(360,700),(320,568)]:
        p.set_viewport_size(dict(width=width,height=height))
        show(content,'tablet')
        assert p.locator('.sv-plan-project').inner_text() == display['title']
        assert p.locator('.sv-plan-campaign').inner_text() == 'Winter visitors'
        assert p.locator('.sv-plan-term').inner_text() == 'Coastal travel guide'
        assert p.locator('.sv-plan-task').inner_text() == 'Blog article'
        assert p.locator('.sv-plan-detail time').get_attribute('datetime') == '2027-01-05'
        assert p.locator('.sv-plan-row').count() == 6 and p.locator('.sv-filled').count() == 2
        assert p.locator('.sv-now .sv-plan-status').inner_text() == 'Draft'
        assert 'Unscheduled' in p.locator('.sv-plan-list').inner_text()
        assert not p.locator('nav,button,input,img,a,[contenteditable]').count()
        assert 'Connected' not in p.locator('main').inner_text()
        if width in (1280,800):
            shot('landscape' if width > height else 'portrait')
        if width >= 600:
            fits()
    # The same open receiver follows a saved item from an empty angle to review.
    term = 'family bike tours and accessible cycle rentals in Cedar Harbor near downtown and the beach'
    angle = dict(display, subtitle='Cedar Harbor local search · '+term)
    empty = dict(angle,sections=[dict(title='Content plan',lines=['No saved deliverables for this angle.',
                                                                'Choose a format on the laptop to plan the first item.'])])
    planned = dict(angle,sections=[dict(title='Next up',subtitle='0 of 1 saved item ready for review',
                                       lines=['Short video','Planned · 2027-01-05'])])
    single = dict(angle,sections=[dict(title='Next up',subtitle='0 of 1 saved item ready for review',
                                      lines=['Short video','Draft · Unscheduled'])])
    completed = dict(angle,sections=[dict(title='Content plan',lines=['1 of 1 saved item ready for review']),
        dict(title='Saved work',lines=['Short video · Ready · Unscheduled'])])
    for width,height in [(1280,800),(800,1280),(1024,600),(600,1024),(800,480)]:
        p.set_viewport_size(dict(width=width,height=height))
        show(empty,'tablet')
        assert 'No saved deliverables' in p.locator('.sv-plan-empty').inner_text()
        assert not p.locator('.sv-plan-row,[role=progressbar]').count()
        fits()
        if width==1280:
            shot('empty')
        scene = p.locator('.sv-coast').element_handle()
        current = p.locator('.sv-stage[aria-current="step"] .sv-stage-label')
        show(planned,'tablet')
        assert current.inner_text()=='Planned'
        assert p.locator('time[datetime="2027-01-05"]').count()==1
        fits()
        show(single,'tablet')
        assert p.locator('.sv-plan-term').inner_text()==term
        assert p.locator('.sv-plan-task').inner_text()=='Short video'
        assert p.locator('.sv-stage-label').all_text_contents()==['Planned','Draft','Ready']
        assert current.inner_text()==p.locator('.sv-plan-detail .sv-plan-status').inner_text()=='Draft'
        assert p.locator('.sv-plan-detail .sv-plan-day').inner_text()=='Unscheduled'
        assert p.locator('.sv-plan-count').inner_text()=='0 of 1 ready'
        assert p.locator('.sv-plan-row').count()==1 and not p.locator('.sv-filled,.sv-card,.sv-plan-empty').count()
        assert 'Voice-over' not in p.locator('main').inner_text()
        assert not p.locator('.sv-plan-panels time,.sv-stages .sv-icon-check').count()
        assert p.locator('.sv-plan-rows').evaluate('e => e.clientHeight >= e.parentElement.clientHeight * .45')
        fits()
        if width==1280 or height==1280:
            shot('single' if width>height else 'single-portrait')
        show(completed,'tablet')
        assert p.locator('.sv-filled').count()==1 and not p.locator('.sv-now').count()
        assert current.inner_text()=='Ready'
        assert p.locator('.sv-plan-detail').inner_text().startswith('Short video')
        assert p.locator('.sv-plan-task').inner_text()=='Ready for review'
        assert p.locator('.sv-plan-count').inner_text()=='1 of 1 ready'
        assert scene.evaluate('e => e === document.querySelector(".sv-coast")')
        fits()
    p.set_viewport_size(dict(width=1200,height=800))
    some = dict(display,sections=[dict(next_item,subtitle='1 of 3 saved items ready for review'),
                                dict(formats, lines=['Voice-over · Planned · Unscheduled','Short video · Ready · 2027-01-07'])])
    show(some,'tablet')
    assert not p.locator('.sv-stages').count()
    assert p.locator('.sv-plan-row').count()==3 and p.locator('.sv-filled').count()==1
    fits()
    shot('partial')
    steps = dict(display,sections=[
        dict(title='Next up',subtitle='2 of 6 complete',lines=['Check the page title','Open · 2027-01-08']),
        dict(title='Top 3 plan',lines=['Review the search results · Done · 2027-01-03',
          'Verify local intent · Done · 2027-01-06','Confirm the destination · Open · 2027-01-10',
          'Check links · Open · 2027-01-11','Compare positions · Open · 2027-01-13'])])
    show(steps,'tablet')
    assert p.locator('.sv-plan-title').inner_text()=='Top 3 plan'
    assert p.locator('.sv-plan-count').inner_text()=='2 of 6 complete'
    assert p.locator('.sv-now .sv-plan-status').inner_text()=='Open'
    fits()
    shot('steps')
    for bad in [dict(next_item,subtitle='1 of 6 saved items ready for review'),
                dict(next_item,lines=['Blog article','Draft · 2027-02-30'])]:
        show(dict(display,sections=[bad,formats]),'tablet')
        assert not p.locator('.sv-plan').count() and p.locator('.sv-card').count()==2
    # Older senders may send just a summary, or a campaign title that
    # contains the separator. Keep all the supplied text without guessing.
    show(dict(display,sections=[dict(next_item,lines=['Blog article','Draft'])]),'tablet')
    assert p.locator('.sv-brief .sv-coast').is_visible()
    assert p.locator('.sv-brief .sv-line').all_text_contents()==['Blog article','Draft']
    assert not p.locator('.sv-plan,.sv-stages').count()
    ambiguous = 'Winter · Road trips · Coastal travel guide'
    show(dict(single,subtitle=ambiguous),'tablet')
    assert p.locator('.sv-plan-term').inner_text()==ambiguous and not p.locator('.sv-plan-campaign').count()
    assert p.locator('.sv-plan-status').inner_text()=='Draft'
    show(content,'tv')
    assert not p.locator('.sv-plan,.sv-plan-project').count()
    steps['sections'][0]['lines'][0] = 'Review ' + 'a'*93
    for width,height in [(800,1280),(1200,800),(360,700)]:
        p.set_viewport_size(dict(width=width,height=height))
        show(dict(steps,title='a'*120,subtitle='b'*87+' · '+'c'*90),'tablet')
        assert p.locator('.sv-plan-task').inner_text()==steps['sections'][0]['lines'][0]
    assert not p.evaluate('frame => view.render(host, frame, "tv")', dict(reader, sections=[dict(title='x', lines=['a'*601])]))
    assert not p.locator('main > *').count()
    show(inbox)
    p.evaluate('view.clear(host)')
    assert not p.locator('main > *').count() and not p.evaluate('view.page(host, 1)')
    assert not errors, errors
    browser.close()
print('Screen views passed')
