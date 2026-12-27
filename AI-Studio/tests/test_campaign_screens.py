"""A real local display broker with two simulated devices and invented project data."""
import json
import os
from pathlib import Path

fixture = Path(__file__).with_name('test_home_desktop.py')
env = {'__file__': str(fixture)}
exec(compile(fixture.read_text(encoding='utf-8').split("\nwith f['sync_playwright']()", 1)[0],
             str(fixture), 'exec'), env)
f, site, expect, mic, receipts = (env[k] for k in ('f','site','expect','mic','receipts'))
shots = os.getenv('SCREENS_TEST_SHOTS')
project = 'Blue Coast Report'
f['folder'].update(title=project)
f['items'].append(dict(id='root', kind='link', title='Project folder', body='',
                       url='https://drive.google.com/drive/folders/drive_fixture_01'))
terms = ['coastal travel guide', 'beach access', 'harbor hotels', 'walking tours']
assets = {key:dict(title='Where should the journey begin?', body=body, status=status,
                   refs=[],style=0,day='2026-12-'+day)
          for key,status,day,body in [('article','planned','29',''), ('audio','draft','30','Private script'),
                                      ('video','ready','27','')]}
keywords = [dict(term=term, ranks=[dict(day='2026-12-20', position=i+6),dict(day='2026-12-26', position=i+4)],
                 angles=[dict(question='Where should the journey begin?', note='Private note', assets=assets)])
            for i,term in enumerate(terms)]
campaign = dict(id='fixture', title='Winter visitors', revision=1,
                data=dict(market='River City', keywords=keywords))
extra, requests, errors, held = [], [], [], []
drop = quiet = None
hold_tablet = False


def handle(r, *, approved_refresh=None):
    if r.request.url.split('?')[0] == site+'api/workspace':
        data = r.request.post_data_json
        action = data['action']
        if action == 'screen-pair':
            # Like real receivers, keep listening between acknowledgements.
            # A longer local speech run can otherwise outlive the fresh signal.
            if data['op']=='presence':
                for zone,viewer in env['viewers'].items():
                    row=env['broker'].rows.get(zone)
                    if row and zone == quiet:
                        # Past the freshness threshold, still within the live session.
                        row['seen'] = env['broker'].clock()-30
                        continue
                    if row and row['receipt']==row['revision']:
                        assert env['call']('listen', zone=zone, viewer=viewer, after=row['receipt'])['state']=='idle'
            if data['op'] == 'show' and data['zone'] == drop:
                return r.fulfill(status=410, json=dict(error='Not connected.'))
            if data['op'] == 'show' and data['zone'] == 'tablet' and hold_tablet:
                return held.append(r)
            return env['route'](r, approved_refresh=approved_refresh)
        if action == 'jupiter-dictate' and mic:
            return mic.dictate(r,data)
        requests.append(action)
        if action == 'campaign-list':
            return r.fulfill(json={'campaigns':[campaign,*extra]})
        if action in ('campaign-briefing','campaign-baseline'):
            return r.fulfill(json={'baseline':None,'info':None})
    return f['handle'](r)


def desktop(pw, route=handle):
    browser = pw.chromium.launch(args=['--use-fake-device-for-media-stream'] if mic else [])
    page = browser.new_page(viewport=dict(width=1376,height=770), reduced_motion='reduce',
                            user_agent='Mozilla/5.0 AI-BOX/1.0.4 Electron/42.0.0')
    page.set_default_timeout(12000)
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.route('**/*', route)
    f.update(page=page, q=page.locator)
    page.goto(site,wait_until='networkidle')
    return browser, page


def connect(page, zone):
    q = page.locator
    env['arrive'](zone)
    page.evaluate('StudioScreenLinks.survey()')
    q('[data-light='+zone+']').click()
    q('[data-sc=match]').click()
    expect(q('[data-zone='+zone+'] .sc-state')).to_have_text('Connecting')
    assert env['arrive'](zone)['state']=='connect'
    expect(q('[data-light='+zone+']')).to_have_attribute('data-state','ready',timeout=7000)
    q('[data-sc=close]').click()


def run(pw):
    global drop, quiet, hold_tablet
    browser, page = desktop(pw)
    q, ask = page.locator, f['navigate']
    prompt = q('#screens-prompt')
    command = 'Ava, expand '+project+' across all of the screens'

    def voice(text):
        if mic:
            mic.say(page,text)
        else:
            f['speak'](text)

    def show_result(text):
        expect(q('#screens-note')).to_contain_text(text)

    def capture(name):
        if shots:
            page.mouse.move(0,0)
            page.screenshot(path=str(Path(shots)/(name+'.png')),animations='disabled')

    def full_board():
        expect(q('body.sc-production')).to_have_count(0)
        expect(q('.cp-board .tracking')).to_be_visible()
        expect(q('.cp-board .plan')).to_be_visible()

    def focused():
        expect(q('body.sc-production')).to_have_count(1)
        expect(q('.cb-focus')).to_have_accessible_name('Full board')
        expect(q('.cp-board .studio')).to_be_visible()
        expect(q('.cp-board .tracking')).to_be_hidden()
        expect(q('.cp-board .plan')).to_be_hidden()
        assert page.evaluate('StudioScreenContent.campaignSpread()') is None

    def share_again(replacing=True, manual=False):
        before = len(receipts)
        if manual:
            page.evaluate("StudioScreenLinks.get('tv').home=false")
        if replacing:
            q('.cb-screens').click()
        else:
            ask('Ava, expand')
        if manual:
            expect(prompt).to_be_visible()
            full_board()
            expect(q('#screens-routes')).to_contain_text('replaces current view')
            assert len(receipts)==before
            q('[data-sc=share]').click()
        show_result('TV and Tablet')
        expect(prompt).to_be_hidden()
        focused()
        assert len(receipts)==before+2 and dict(receipts[-2:])==views
        if manual:
            page.evaluate("StudioScreenLinks.get('tv').home=true")

    connect(page,'tv')
    connect(page,'tablet')
    expect(q('[data-light=laptop] svg')).to_be_visible()
    # Ambiguity must leave the current desk alone.
    extra.append(dict(campaign,id='other'))
    ask(command)
    show_result('Choose a campaign')
    expect(prompt).to_be_hidden()
    assert not receipts
    extra.clear()
    # Simulate one manual link. A mixed review cannot partially send to Home.
    page.evaluate("StudioScreenLinks.get('tv').home=false")
    ask(command)
    expect(prompt).to_be_visible(timeout=12000)
    expect(prompt.locator('h2')).to_have_text(project)
    expect(prompt.locator('p')).to_contain_text(terms[0])
    assert 'follow' in prompt.inner_text().lower()
    expect(q('#screens-routes li')).to_have_count(3)
    expect(q('#screens-routes strong')).to_have_text(['Laptop','TV','Tablet'])
    expect(q('#screens-routes li').nth(1)).to_contain_text('Rankings, history, competitors, next task and media status')
    expect(q('#screens-routes li').nth(2)).to_contain_text('Plan and next steps')
    expect(q('.cp-board')).to_be_visible()
    full_board()
    assert 'campaign-briefing' in requests and 'campaign-baseline' not in requests
    assert not receipts and 'cabinet-files' not in requests
    expect(q('.cp-board .files')).to_contain_text('Browse Drive')
    expect(q('#screens-note')).to_be_hidden()
    capture('campaign-review')
    ask('Cancel sharing')
    expect(prompt).to_be_hidden()
    q('.cb-screens').click()
    expect(prompt).to_be_visible()
    page.evaluate('StudioScreenLinks.survey()')
    expect(prompt).to_be_visible()
    q('.tracking .key').nth(1).click()
    ask('Confirm sharing')
    show_result('changed')
    assert not receipts
    q('.tracking .key').first.click()
    page.evaluate("StudioScreenLinks.get('tv').home=true")
    # The explicit voice command approves the two remembered Home displays.
    # The optional local speech runner waits for the command to finish.
    hold_tablet = not mic
    voice(command)
    if hold_tablet:
        page.wait_for_function("StudioScreenLinks.get('tv')?.frame?.kind==='campaign'")
        full_board()
        assert len(held)==len(receipts)==1 and receipts[0][0]=='tv'
        hold_tablet = False
        env['route'](held.pop())
    show_result('TV and Tablet')
    expect(prompt).to_be_hidden()
    assert len(receipts)==2
    focused()
    views = dict(receipts)
    tv, tablet = views['tv'], views['tablet']
    assert tv['kind']==tablet['kind']=='campaign' and tv!=tablet
    assert tv['title']==tablet['title']==project and tv['subtitle']==campaign['title']
    focus,watch,history,ahead,move,media = tv['sections']
    assert focus['title']==terms[0] and focus['subtitle']=='River City'
    assert focus['lines'][:3]==['#4','Up 2','Manual · 2026-12-26']
    assert watch==dict(title='Keyword watch',lines=[f'#{i+4} · {term}' for i,term in enumerate(terms)])
    assert history==dict(title='Rank history',lines=['2026-12-20 · #6','2026-12-26 · #4'])
    assert ahead==dict(title='Who’s ahead',lines=['No verified comparisons'])
    assert move==dict(title='Next move',subtitle='Content plan',lines=['Blog article','Planned · 2026-12-29'])
    assert media==dict(title='Media status',lines=['Article · Planned','Voice-over · Draft','Short video · Ready'])
    assert tablet['subtitle']==campaign['title']+' · '+terms[0]
    assert tablet['sections']==[
        dict(title='Next up',subtitle='1 of 3 saved items ready for review',lines=move['lines']),
        dict(title='Content plan',lines=['Voice-over · Draft · 2026-12-30','Short video · Ready · 2026-12-27'])]
    assert 'Private' not in json.dumps(views) and 'https:' not in json.dumps(views)
    assert not page.evaluate("document.body.classList.contains('sc-park')")
    f['fits']('[data-page=cabinet]', '.cb-screens','.cb-switch','#desktop-voice')
    expect(q('#screens-note')).to_be_hidden(timeout=8000)
    expect(q('.cp-board .work[data-format="article"]')).to_be_visible()
    expect(q('.cp-board .studioTopic')).to_have_text(terms[0])
    capture('campaign-laptop')
    ask('Show me the full board')
    full_board()
    ask('Focus the editor')
    focused()
    assert len(receipts)==2
    q('.cp-board .format[data-act="format-video"]').click()
    expect(q('.cp-board .work[data-format="video"]')).to_be_visible()
    focused()
    q('.cb-focus').press('Enter')
    full_board()
    expect(q('.cb-focus')).to_have_accessible_name('Focus editor')
    q('.files button[data-act=showSources]').first.click()
    expect(q('.sourceList')).to_be_visible()
    assert requests.count('cabinet-files')==1
    ask('Cancel')
    expect(q('dialog.cp-dialog[open]')).to_have_count(0)
    q('.cb-focus').press('Enter')
    focused()
    for width,height in [(1280,720),(1229,555),(1060,541),(980,540),(1024,660)]:
        page.set_viewport_size(dict(width=width,height=height))
        f['fits']('[data-light=laptop]','[data-light=tv]','[data-light=tablet]','[data-light=jupiter]',
                  '.cb-screens','.cb-switch','.cb-focus','#desktop-voice',
                  '#direction' if q('#direction').is_visible() else '#desktop-options',
                  '.studioTools [data-act=editScript]')
        capture(f'campaign-laptop-{width}x{height}')
    # The All screens button is also a deliberate command on a Home pair.
    share_again()
    expect(q('.cp-board .work[data-format="video"]')).to_be_visible()
    # Losing a live signal restores local work even before a session expires.
    quiet = 'tablet'
    page.evaluate('StudioScreenLinks.survey()')
    expect(q('[data-light=tablet]')).to_have_attribute('data-state','attention')
    full_board()
    quiet = None
    page.evaluate('StudioScreenLinks.survey()')
    expect(q('[data-light=tablet]')).to_have_attribute('data-state','ready')
    assert len(receipts)==4
    share_again(manual=True)
    ask('Gather from all screens')
    show_result('gathered')
    full_board()
    assert len(receipts)==8 and dict(receipts[-2:])=={'tv':None,'tablet':None}
    # Gather must not clear another view that replaced a campaign snapshot.
    share_again(replacing=False)
    ask('Show this on the TV')
    show_result('Campaign on TV')
    expect(prompt).to_be_hidden()
    assert len(receipts)==11
    full_board()
    q('.cb-switch').click()
    show_result('gathered')
    assert len(receipts)==12 and receipts[-1]==('tablet',None)
    expect(q('.cb-book')).to_be_visible()
    expect(q('body.sc-production')).to_have_count(0)
    # One missing receipt must leave the successfully delivered side available.
    drop = 'tablet'
    ask(command)
    show_result('No confirmation from Tablet')
    expect(prompt).to_be_hidden()
    expect(q('.cp-board')).to_be_visible()
    full_board()
    ask('Gather from all screens')
    show_result('gathered')
    full_board()
    assert len(receipts)==14 and receipts[-1]==('tv',None)
    page.evaluate("StudioScreenLinks.get('tv').home=false")
    ask(command)
    expect(prompt).to_be_visible()
    expect(q('#screens-routes')).to_contain_text('skipped')
    ask('Cancel sharing')
    page.evaluate("StudioScreenLinks.get('tv').home=true")
    assert len(receipts)==14 and not errors and not f['writes']
    assert not any(a in requests for a in ['campaign-save','generate','write','cabinet-update','cabinet-add'])
    if shots:
        # Keep the approved synthetic TV frame available for the native preview.
        (Path(shots)/'campaign-tv.json').write_text(json.dumps(tv), encoding='utf-8')
    # Verify the real web reader against the broker's approved frames.
    for zone, size in [('tv',(1920,1080)),('tablet',(1200,800))]:
        p = browser.new_page(viewport=dict(width=size[0],height=size[1]),offline=True)
        p.set_content('<style>body{margin:0}main{height:100dvh}</style><main></main>')
        p.add_style_tag(path=f['root']/'screen-view.css')
        p.add_script_tag(path=f['root']/'screen-view.js')
        assert p.evaluate('([frame,z]) => StudioScreenView.render(document.querySelector("main"),frame,z)',
                          [views[zone],zone])
        if zone=='tablet':
            expect(p.locator('.sv-plan-task')).to_have_text(move['lines'][0])
            expect(p.locator('.sv-plan-count')).to_have_text('1 of 3 ready')
            expect(p.locator('.sv-plan-row .sv-plan-status')).to_have_text(['Planned','Draft','Ready'])
        if shots:
            p.screenshot(path=str(Path(shots)/('campaign-'+zone+'.png')),animations='disabled')
    browser.close()


if __name__ == '__main__':
    with f['sync_playwright']() as pw:
        run(pw)
    print('Campaign expansion, independent receipts, scoped Gather and failure handling passed.')
