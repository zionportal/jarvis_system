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
extra, requests, errors = [], [], []
drop = None


def handle(r):
    if r.request.url.split('?')[0] == site+'api/workspace':
        data = r.request.post_data_json
        action = data['action']
        if action == 'screen-pair':
            # Like real receivers, keep listening between acknowledgements.
            # A longer local speech run can otherwise outlive the fresh signal.
            if data['op']=='presence':
                for zone,viewer in env['viewers'].items():
                    row=env['broker'].rows.get(zone)
                    if row and row['receipt']==row['revision']:
                        assert env['call']('listen', zone=zone, viewer=viewer, after=row['receipt'])['state']=='idle'
            if data['op'] == 'show' and data['zone'] == drop:
                return r.fulfill(status=410, json=dict(error='Not connected.'))
            return env['route'](r)
        if action == 'jupiter-dictate' and mic:
            return mic.dictate(r,data)
        requests.append(action)
        if action == 'campaign-list':
            return r.fulfill(json={'campaigns':[campaign,*extra]})
        if action in ('campaign-briefing','campaign-baseline'):
            return r.fulfill(json={'baseline':None,'info':None})
    return f['handle'](r)


with f['sync_playwright']() as pw:
    browser = pw.chromium.launch(args=['--use-fake-device-for-media-stream'] if mic else [])
    page = browser.new_page(viewport=dict(width=1376,height=770), reduced_motion='reduce',
                            user_agent='Mozilla/5.0 AI-BOX/1.0.4 Electron/42.0.0')
    page.set_default_timeout(12000)
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.route('**/*', handle)
    q, ask = page.locator, f['navigate']
    f.update(page=page, q=q)
    page.goto(site,wait_until='networkidle')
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

    def connect(zone):
        env['arrive'](zone)
        page.evaluate('StudioScreenLinks.survey()')
        q('[data-light='+zone+']').click()
        q('[data-sc=match]').click()
        expect(q('[data-zone='+zone+'] .sc-state')).to_have_text('Connecting')
        assert env['arrive'](zone)['state']=='connect'
        expect(q('[data-light='+zone+']')).to_have_attribute('data-state','ready',timeout=7000)
        q('[data-sc=close]').click()

    connect('tv')
    connect('tablet')
    expect(q('[data-light=laptop] svg')).to_be_visible()
    # Ambiguity must leave the current desk alone.
    extra.append(dict(campaign,id='other'))
    ask(command)
    show_result('Choose a campaign')
    expect(prompt).to_be_hidden()
    extra.clear()
    ask(command)
    expect(prompt).to_be_visible(timeout=12000)
    expect(prompt.locator('h2')).to_have_text(project)
    expect(q('#screens-routes li')).to_have_count(3)
    expect(q('.cp-board')).to_be_visible()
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
    voice(command)
    expect(prompt).to_be_visible()
    voice('Confirm sharing')
    show_result('TV and Tablet')
    assert len(receipts)==2
    views = dict(receipts)
    tv, tablet = views['tv'], views['tablet']
    assert tv['kind']==tablet['kind']=='campaign' and tv!=tablet
    assert '#4' in json.dumps(tv) and 'Next up' in json.dumps(tablet)
    assert 'Private' not in json.dumps(views) and 'https:' not in json.dumps(views)
    assert not page.evaluate("document.body.classList.contains('sc-park')")
    f['fits']('[data-page=cabinet]', '.cb-screens','.cb-switch','#desktop-voice')
    expect(q('#screens-note')).to_be_hidden(timeout=8000)
    capture('campaign-laptop')
    q('.files button[data-act=showSources]').first.click()
    expect(q('.sourceList')).to_be_visible()
    assert requests.count('cabinet-files')==1
    ask('Cancel')
    expect(q('dialog.cp-dialog[open]')).to_have_count(0)
    for width,height in [(1280,720),(1024,660)]:
        page.set_viewport_size(dict(width=width,height=height))
        f['fits']('[data-light=laptop]','.cb-screens','.cb-switch')
    # Gather must not clear another view that replaced a campaign snapshot.
    ask('Show this on the TV')
    expect(prompt).to_be_visible()
    ask('Confirm sharing')
    show_result('Campaign on TV')
    assert len(receipts)==3
    q('.cb-switch').click()
    show_result('gathered')
    assert len(receipts)==4 and receipts[-1]==('tablet',None)
    expect(q('.cb-book')).to_be_visible()
    # One missing receipt must leave the successfully delivered side available.
    drop = 'tablet'
    ask(command)
    expect(prompt).to_be_visible()
    q('[data-sc=share]').click()
    show_result('No confirmation from Tablet')
    expect(q('.cp-board')).to_be_visible()
    ask('Gather from all screens')
    show_result('gathered')
    assert len(receipts)==6 and receipts[-1]==('tv',None)
    ask(command)
    expect(q('#screens-routes')).to_contain_text('skipped')
    ask('Cancel sharing')
    assert len(receipts)==6 and not errors and not f['writes']
    assert not any(a in requests for a in ['campaign-save','generate','write','cabinet-update','cabinet-add'])
    if shots:
        # Synthetic capture only. The TV preview uses the web renderer.
        for zone, size in [('tv',(1920,1080)),('tablet',(1200,800))]:
            p = browser.new_page(viewport=dict(width=size[0],height=size[1]))
            p.set_content('<style>body{margin:0}main{height:100dvh}</style><main></main>')
            p.add_style_tag(path=f['root']/'screen-view.css')
            p.add_script_tag(path=f['root']/'screen-view.js')
            assert p.evaluate('([frame,z]) => StudioScreenView.render(document.querySelector("main"),frame,z)',
                              [views[zone],zone])
            p.screenshot(path=str(Path(shots)/('campaign-'+zone+'.png')),animations='disabled')
    browser.close()
print('Campaign expansion, independent receipts, scoped Gather and failure handling passed.')
