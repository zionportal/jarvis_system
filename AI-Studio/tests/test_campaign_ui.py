"""Campaign UI integration with synthetic data; no network or real microphone."""
import copy
import os
from pathlib import Path

# Reuse the Cabinet fixtures without running their module-scope integration suite.
fixture_path = Path(__file__).with_name('test_cabinet_ui.py')
source = fixture_path.read_text(encoding='utf-8').split('\nwith sync_playwright() as pw:', 1)[0]
f = {'__file__': str(fixture_path)}
exec(compile(source, str(fixture_path), 'exec'), f)
expect, sync_playwright = f['expect'], f['sync_playwright']

# These are invented names and records, including the linked Drive root.
f['folder'].update(cabinet='River Studio', title='Blue Coast Report')
f['items'].append(dict(id='root', kind='link', title='Project folder', body='',
                       url='https://drive.google.com/drive/folders/drive_fixture_01'))
campaign = dict(id='campaign-fixture', title='Blue Coast Campaign', revision=1,
                data=dict(market='River City', keywords=[dict(term='lighthouse guide',
                     ranks=[dict(day='2026-12-20', position=12)],
                     angles=[dict(question='What makes a good coastal guide?', note='Sample note', assets={})])]))
campaign_calls = []
additional = []
conflict_save = False
network_attempts = []

def handle(route):
    request = route.request
    if not request.url.startswith(f['site']):
        network_attempts.append(request.url)
        return route.abort()
    if request.url.split('?')[0] == f['site'] + 'api/workspace':
        body = request.post_data_json
        action = body.get('action')
        if action == 'campaign-baseline':
            assert body['folderId']=='demo' and body['id'] in [campaign['id'], *[v['id'] for v in additional]]
            return route.fulfill(json={'baseline': None, 'info': None})
        if action in ('campaign-list', 'campaign-save'):
            if not f['signed']:
                return route.fulfill(status=401, json={'error': 'Please sign in.'})
            campaign_calls.append(copy.deepcopy(body))
            assert body.get('folderId') == 'demo'
            if action == 'campaign-list':
                assert set(body) == {'action', 'folderId'}
                return route.fulfill(json={'campaigns': copy.deepcopy([campaign, *additional])})
            assert set(body) == {'action', 'folderId', 'id', 'title', 'revision', 'data'}
            if body['revision'] == 0:
                assert body['id'] and body['id'] != campaign['id'] and not additional
                created = dict(id=body['id'], title=body['title'], revision=1, data=copy.deepcopy(body['data']))
                additional.append(created)
                return route.fulfill(json={'campaign': created})
            assert body['id'] == campaign['id'] and body['revision'] == campaign['revision']
            if conflict_save:
                return route.fulfill(status=409, json={'error': 'Campaign changed. Refresh and try again.'})
            campaign.update(title=body['title'], data=copy.deepcopy(body['data']), revision=campaign['revision']+1)
            return route.fulfill(json={'campaign': copy.deepcopy(campaign)})
    return f['handle'](route)

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width':1280, 'height':720}, reduced_motion='reduce')
    page.set_default_timeout(20000)
    expect.set_options(timeout=12000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', handle)
    page.goto(f['site'], wait_until='networkidle')
    q = page.locator
    f['q'], f['page'] = q, page
    navigate = f['navigate']
    def speak(text):
        f['speech'] = text
        f['speak'](text)
    def dialog():
        return q('dialog.cp-dialog[open]')
    def wait_editor():
        expect(dialog()).to_be_visible()

    q('[data-page="cabinet"]').click()
    expect(q('.cb-desk .cb-file')).to_be_visible()
    q('.cb-desk .cb-file').click()
    expect(q('.cp-surface.cb-book')).to_be_visible()
    assert any(x['action']=='campaign-list' for x in campaign_calls)
    expect(q('.cp-surface')).to_contain_text('Blue Coast Campaign')

    # Text and synthetic dictated speech share the same route.
    navigate('Explode')
    expect(q('.cp-board')).to_be_visible()
    for selector in ('.tracking .key', '.angle', '.studio .format', '.plan .deliver', '.files .docBox'):
        expect(q(selector).first).to_be_visible()
    # Both rails must keep usable rows on the stacked board. Size containment
    # used to collapse all four panels to their padding at phone widths.
    for width, height in ((320,640),(390,844),(1024,768),(1280,720)):
        page.set_viewport_size({'width':width,'height':height})
        assert q('.cp-board .module').evaluate_all('(panels)=>panels.every(p=>p.clientHeight>145)')
        assert q('.cb-bar').evaluate('bar=>bar.scrollWidth<=bar.clientWidth+1')
        assert q('.cp-board').evaluate('board=>board.scrollWidth<=board.clientWidth+1')
        for rows in ('.keys','.angles','.deliverables'):
            assert q(rows).first.evaluate('list=>list.clientHeight>=25')
    speak('Gather')
    expect(q('.cp-surface.cb-book')).to_be_visible()
    speak('Explode')
    expect(q('.cp-board')).to_be_visible()
    navigate('Gather')
    expect(q('.cp-surface.cb-book')).to_be_visible()

    navigate('Open project notebook')
    expect(q('.cp-surface')).to_have_count(0)
    speak('Open campaign tracker')
    expect(q('.cp-surface.cb-book')).to_be_visible()
    navigate('Show project brief')
    expect(q('.cb-brief')).to_be_visible()
    navigate('Open campaign tracker')
    expect(q('.cp-surface.cb-book')).to_be_visible()
    expect(q('.cb-brief')).to_have_count(0)
    navigate('Explode')
    navigate('Edit script')
    wait_editor()
    navigate('Set headline to A coastal story')
    speak('Set script to A lighthouse stands by the sea')
    expect(dialog().locator('input').first).to_have_value('A coastal story')
    expect(dialog().locator('textarea').first).to_have_value('A lighthouse stands by the sea')
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    page.wait_for_timeout(300)
    assert any(x['action']=='campaign-save' for x in campaign_calls)
    assert 'A coastal story' in str(campaign['data'])
    assert 'A lighthouse stands by the sea' in str(campaign['data'])

    # The saved editor fields are fetched again after leaving and reopening.
    navigate('Open project notebook')
    expect(q('.cp-surface')).to_have_count(0)
    navigate('Open campaign tracker')
    navigate('Open video')
    navigate('Edit script')
    wait_editor()
    expect(dialog().locator('input').first).to_have_value('A coastal story')
    expect(dialog().locator('textarea').first).to_have_value('A lighthouse stands by the sea')
    navigate('Set headline to Unsaved conflict text')
    conflict_save = True
    stored_before = copy.deepcopy(campaign)
    navigate('Save changes')
    expect(dialog()).to_be_visible()
    expect(dialog().locator('input').first).to_have_value('Unsaved conflict text')
    assert campaign == stored_before
    conflict_save = False
    navigate('Cancel')
    expect(dialog()).to_have_count(0)
    navigate('Edit script')
    wait_editor()
    expect(dialog().locator('input').first).to_have_value('A coastal story')
    navigate('Set status to ready')
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    assert campaign['data']['keywords'][0]['angles'][0]['assets']['video']['status'] == 'ready'

    # A source view is populated by the simulated Drive index, not fabricated labels.
    navigate('Show sources')
    expect(q('.cp-dialog[open], .cp-board').get_by_text('Lighthouse.pdf', exact=True).first).to_be_visible()
    assert any(x=='cabinet-files' for x in f['reads'])
    # Linking is staged until explicit confirmation, as is unlinking.
    before_refs = copy.deepcopy(campaign['data']['keywords'][0]['angles'][0]['assets']['video']['refs'])
    navigate('Link source one')
    assert campaign['data']['keywords'][0]['angles'][0]['assets']['video']['refs'] == before_refs
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    linked = campaign['data']['keywords'][0]['angles'][0]['assets']['video']['refs']
    assert len(linked) == len(before_refs) + 1
    navigate('Show sources')
    navigate('Unlink source one')
    assert campaign['data']['keywords'][0]['angles'][0]['assets']['video']['refs'] == linked
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    assert campaign['data']['keywords'][0]['angles'][0]['assets']['video']['refs'] == before_refs

    # Input is preserved through both entry methods and save operations.
    speak('Track keyword coastal photos')
    wait_editor()
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    page.wait_for_timeout(300)
    assert any(k['term']=='coastal photos' for k in campaign['data']['keywords'])
    navigate('Record rank eight')
    wait_editor()
    speak('Save changes')
    expect(dialog()).to_have_count(0)
    page.wait_for_timeout(300)
    assert any(r['position']==8 for k in campaign['data']['keywords'] for r in k['ranks'])

    # Each keyword and angle retains its own creative work.
    navigate('Add angle What makes the shore special')
    wait_editor()
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    navigate('Open video')
    navigate('Edit script')
    wait_editor()
    navigate('Set headline to Second keyword angle title')
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    navigate('Select keyword one')
    navigate('Select angle one')
    navigate('Open video')
    navigate('Edit script')
    wait_editor()
    expect(dialog().locator('input').first).to_have_value('A coastal story')
    navigate('Cancel')
    navigate('Select keyword two')
    navigate('Select angle two')
    navigate('Edit script')
    wait_editor()
    expect(dialog().locator('input').first).to_have_value('Second keyword angle title')
    navigate('Cancel')

    # Use the actual editor and go back to exactly this campaign. Generating
    # or saving audio requires another deliberate action in Audio Studio.
    navigate('Open audio')
    navigate('Edit script')
    wait_editor()
    before_edits = len(campaign_calls)
    speak('Set headline to Please save changes')
    expect(dialog().locator('input').first).to_have_value('Please save changes')
    navigate('Set headline to Coastal narration')
    navigate('Set script to Welcome to the shoreline.')
    day = dialog().locator('input[type="date"]')
    warning = dialog().locator('.cp-warning')
    navigate('Set date to 2028-02-29')
    expect(day).to_have_value('2028-02-29')
    navigate('Set date to 2027-02-29')
    expect(warning).to_contain_text('after reviewing your edits')
    expect(day).to_have_value('2028-02-29')
    speak('Set date to February 12th, 2027.')
    expect(day).to_have_value('2027-02-12')
    expect(warning).to_be_empty()
    speak('Save changes and then publish')
    expect(warning).to_contain_text('after reviewing your edits')
    expect(day).to_have_value('2027-02-12')
    assert len(campaign_calls) == before_edits
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    assert len(campaign_calls) == before_edits + 1
    active_angle = campaign['data']['keywords'][1]['angles'][1]
    assert active_angle['assets']['audio']['day'] == '2027-02-12'
    navigate('Open in audio studio')
    expect(q('#script-title')).to_have_value('Coastal narration')
    expect(q('#script')).to_have_value('Welcome to the shoreline.')
    q('#audio-close').click()
    expect(q('.studio .recordTitle')).to_contain_text('Coastal narration')
    expect(q('.research .angle.sel')).to_contain_text('What makes the shore special')
    navigate('Open campaign note')
    navigate('Set note to Check the coastal map')
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    navigate('Gather the board')
    expect(q('.cp-pad .note')).to_contain_text('Check the coastal map')
    navigate('Open thumbnail')
    navigate('Change crop')
    navigate('Save draft')
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    assert campaign['data']['keywords'][1]['angles'][1]['assets']['thumb']['style'] == 1
    with page.expect_download() as download:
        navigate('Download image')
    assert download.value.suggested_filename.endswith('.png')
    navigate('Open blog image')
    expect(q('.work .canvas.blog')).to_be_visible()
    navigate('Open Pinterest')
    expect(q('.work .canvas.pin')).to_be_visible()
    navigate('Open article')
    expect(q('.work .paperPreview')).to_be_visible()
    navigate('Show sources')
    navigate('Search sources for Lighthouse')
    expect(dialog().locator('.sourceList a')).to_have_count(4)
    navigate('Cancel')
    assert not q('#cabinet-page img[src="x"]').count()

    # A second campaign under the same owner does not modify the first.
    original = copy.deepcopy(campaign)
    navigate('Show campaigns')
    navigate('Add a campaign')
    navigate('Set campaign name to Other creative work')
    navigate('Set market to River City')
    navigate('Set keyword to sunrise photos')
    assert not additional
    navigate('Save changes')
    expect(dialog()).to_have_count(0)
    expect(q('.trackerCard')).to_contain_text('Other creative work')
    assert len(additional) == 1 and additional[0]['data']['keywords'][0]['term'] == 'sunrise photos'
    assert campaign == original
    navigate('Show campaigns')
    navigate('Choose campaign one')
    expect(q('.trackerCard')).to_contain_text('Blue Coast Campaign')

    # The project is unambiguous in this fixture.
    q('[data-page="overview"]').click()
    expect(q('#cabinet-page')).to_be_hidden()
    navigate('Open campaign tracker')
    expect(q('.cp-surface, .cp-board').first).to_be_visible()
    q('[data-page="overview"]').click()
    navigate('Open Blue Coast Report campaign tracker')
    expect(q('.cp-surface, .cp-board').first).to_be_visible()
    navigate('Open video')
    navigate('Edit script')
    wait_editor()
    page.evaluate('window.studioSession.logout()')
    expect(q('dialog.cp-dialog[open]')).to_have_count(0)
    expect(q('.cp-surface, .cp-board')).to_have_count(0)
    assert not errors, errors
    assert not f['other'], f['other']
    assert not network_attempts, network_attempts
    print('PASS campaign folder, board, text and simulated voice, saves, Drive fixture and logout')
    browser.close()
