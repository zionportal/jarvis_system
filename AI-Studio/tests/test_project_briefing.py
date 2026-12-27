"""Exercise project briefings from Overview with synthetic owner, search and voice data."""
import copy
from pathlib import Path
import re

fixture = Path(__file__).with_name('test_campaign_movement.py')
setup = fixture.read_text(encoding='utf-8').split("\nwith g['sync_playwright']() as pw:", 1)[0]
scope = {'__file__': str(fixture)}
exec(compile(setup, str(fixture), 'exec'), scope)
g, f, env, expect, writes, case = (scope[k] for k in ('g', 'f', 'env', 'expect', 'writes', 'case'))
candidate = scope['candidate']['term']
folders = [f['folder'], dict(f['folder'], id='dunes', title='Amber Dunes'),
           dict(f['folder'], id='harbor', title='Amber Harbor')]
opens, dictations, snapshots = [], [], []
missing = None


def handle(route):
    req = route.request
    if req.url.split('?')[0] == f['site'] + 'api/workspace':
        body = req.post_data_json
        action = body.get('action')
        if action == 'cabinet-list':
            assert f['signed']
            return route.fulfill(json={'folders': folders})
        if action == 'jupiter-dictate':
            dictations.append(f['speech'])
        if action in ('cabinet-open', 'cabinet-files', 'campaign-list', 'campaign-baseline', 'campaign-briefing'):
            opens.append((action, body.get('folderId')))
            assert body['folderId'] == f['folder']['id'], opens
        if action == 'campaign-list' and missing == 'empty':
            return route.fulfill(json={'campaigns': []})
        if action == 'campaign-list' and missing == 'campaigns':
            return route.fulfill(status=503, json={'error': 'Unavailable'})
        if action == 'campaign-briefing':
            assert set(body) == {'action', 'folderId', 'id'}
            assert body['id'] in [g['campaign']['id'], *[v['id'] for v in g['additional']]]
            snapshots.append(body['id'])
            if missing == 'search':
                return route.fulfill(status=503, json={'error': 'Private service exception'})
            return route.fulfill(json=dict(info=env['info'], baseline=None, organic=env['report'],
                                           reviews=env['reviews'], opportunityReview=case['review']))
    return case['handle'](route)


with g['sync_playwright']() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1280, 'height': 503}, reduced_motion='reduce')
    page.set_default_timeout(8000)
    q = page.locator
    f['page'], f['q'] = page, q
    page.route('**/*', handle)
    page.on('pageerror', lambda error: env['errors'].append(str(error)))
    page.add_init_script("""(() => {
      window.answers=[];
      window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
      Object.defineProperty(window,'speechSynthesis',{value:{
        getVoices:()=>[{lang:'en-US',name:'Remote',localService:false},{lang:'en-US',name:'Local',localService:true}],
        speak:m=>{window.answers.push([m.text,m.voice.localService]);m.onend?.()}, cancel:()=>{}
      },configurable:true});
    })()""")
    ask, say = f['navigate'], f['speak']
    board = q('.cp-board')
    brief = board.locator('.campaign-briefing')
    movement = board.locator('.kd-movement')
    status = q('.cb-status')

    def overview():
        page.goto(f['site'], wait_until='networkidle')
        expect(q('[data-page=overview]')).to_have_class(re.compile(r'\bactive\b'))
        expect(q('#cabinet-page')).to_be_hidden()

    def check_brief(title=g['campaign']['title']):
        expect(brief.get_by_role('heading', name='Morning briefing', exact=True)).to_be_visible()
        expect(brief).to_contain_text(f['folder']['title'])
        expect(brief).to_contain_text(title)
        counts = brief.locator('.mb-counts')
        for label in ('up', 'down', 'unchanged'):
            expect(counts).to_contain_text(re.compile(r'1\s*' + label, re.I))
        expect(brief.locator('.mb-up')).to_contain_text(scope['leader']['term'])
        expect(brief.locator('.mb-down')).to_contain_text(candidate)
        priority = brief.locator('.mb-priority')
        for value in (candidate, '#2', '#4', '0 reported'):
            expect(priority).to_contain_text(value)
        coverage = brief.locator('.mb-coverage')
        for source in ('SerpApi', 'SerpClean', '2027-01-02', '1 conflict'):
            expect(coverage).to_contain_text(source)
        expect(brief.locator('[data-act=movementAll]')).to_be_visible()

    def check_spoken():
        page.wait_for_function('window.answers.length > 0')
        answer, local = page.evaluate('window.answers.at(-1)')
        assert local and 'blue' in answer.lower() and candidate.lower() in answer.lower(), answer
        assert '1 up' in answer.lower() and '1 down' in answer.lower(), answer
        return answer

    # A partial match must never expose a folder's contents until it is unique.
    for project, prompt in (('Amber', 'Choose a folder'), ('Violet', 'No matching folder')):
        overview()
        ask(f'Ava, how’s {project} doing?')
        expect(status).to_contain_text(prompt)
        expect(q('.cb-desk .cb-file')).to_have_count(len(folders))
        expect(brief).to_have_count(0)
        assert not opens and not env['checks'], opens

    overview()
    ask('Ava, how’s Blue doing?')
    check_brief()
    assert not page.evaluate('window.answers') and not dictations
    assert snapshots == [g['campaign']['id']]
    assert not env['checks'] and 'cabinet-files' not in f['reads']
    for width, height in ((1280, 503), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        for node in (board, brief, brief.locator('.mb-main'), brief.locator('.mb-side'),
                     brief.locator('.mb-actions'), brief.locator('.mb-priority'),
                     brief.locator('[data-act=briefRead]'), brief.locator('[data-act=briefClose]')):
            expect(node).to_be_visible()
            assert node.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (width, height, str(node))
        # The second panel falls below the fold on phones. Its evidence and
        # the return button must both be reachable inside the scrollable board.
        for target in (brief.locator('.mb-coverage h3'), brief.locator('[data-act=briefClose]')):
            target.scroll_into_view_if_needed()
            expect(target).to_be_in_viewport(ratio=0.95)
    page.set_viewport_size({'width': 1280, 'height': 503})
    ask('Read that back')
    typed_answer = check_spoken()
    assert not env['checks'] and 'cabinet-files' not in f['reads']
    ask('Show keyword movement')
    expect(movement).to_be_visible()
    expect(movement.locator('.kd-move-tip')).to_contain_text(candidate)
    expect(brief).to_have_count(0)
    ask('Back to campaign')
    expect(movement).to_have_count(0)
    expect(board.locator('.key.sel')).to_contain_text(env['terms'][0])
    active_reads = len(env['checks'])
    ask('Show my morning briefing')
    check_brief()
    assert len(snapshots) == 1 and len(env['checks']) == active_reads
    ask('Back to campaign')
    expect(brief).to_have_count(0)
    expect(board.locator('.key.sel')).to_contain_text(env['terms'][0])

    # Re-enter from a fresh Overview by the real recording input, using a stub transcript.
    overview()
    prior_reads = len(opens)
    question = "Ava, how's Blue doing?"
    say(question)
    check_brief()
    assert dictations == [question] and check_spoken() == typed_answer
    assert snapshots == [g['campaign']['id']] * 2
    assert not any(action in ('cabinet-files', 'campaign-baseline') for action, _ in opens[prior_reads:])

    # A unique folder can still have two campaigns. Wait for an explicit choice.
    g['additional'].append(dict(copy.deepcopy(g['campaign']), id='other', title='Second campaign'))
    overview()
    prior_reads = len(opens)
    ask('Ava, how’s Blue doing?')
    picker = page.get_by_role('dialog', name='Campaigns', exact=True)
    expect(picker.locator('[data-act^="chooseCampaign-"]')).to_have_count(2)
    expect(brief).to_have_count(0)
    assert len(snapshots) == 2
    ask('Choose campaign two')
    expect(picker).to_have_count(0)
    check_brief('Second campaign')
    assert snapshots == [g['campaign']['id'], g['campaign']['id'], 'other']
    assert not any(action in ('cabinet-files', 'campaign-baseline') for action, _ in opens[prior_reads:])
    g['additional'].clear()

    # Search outages leave saved work intact and never disclose provider errors.
    missing = 'search'
    overview()
    ask("Ava, how's Blue doing?")
    expect(brief).to_contain_text('Search report unavailable')
    expect(brief).not_to_contain_text('Private service exception')
    expect(brief).not_to_contain_text('0 up')
    expect(brief.locator('.mb-work')).to_contain_text('open task')
    missing = None
    ask('Refresh briefing')
    check_brief()
    page.keyboard.press('Escape')
    expect(brief).to_have_count(0)
    expect(board.locator('.key.sel')).to_be_visible()

    # Existing drafts are never dismissed by a read-only request.
    ask('Track keyword coastal art')
    field = q('.cp-dialog input[name=keyword]')
    expect(field).to_be_visible()
    field.fill('saved only when I approve')
    ask("Ava, how's Blue doing?")
    expect(field).to_have_value('saved only when I approve')
    expect(brief).to_have_count(0)
    ask('Cancel')

    # A folder with no campaign has its own useful, private notebook summary.
    for missing, notice in (('empty', 'No campaign'), ('campaigns', 'Campaigns are unavailable')):
        overview()
        prior_reads = len(opens)
        ask('Give me my morning briefing')
        expect(status).to_contain_text('Choose a folder')
        ask('Folder one')
        expect(brief).to_contain_text(notice)
        expect(brief.locator('.mb-priority')).to_contain_text('Check dates')
        expect(brief).not_to_contain_text('Verify the inventory')
        expect(brief.locator('[data-act=movementAll]')).to_have_count(0)
        assert all(a in ('cabinet-open', 'campaign-list') for a, _ in opens[prior_reads:])
        reads_before = len(opens)
        ask('Refresh briefing')
        expect(brief).to_contain_text(notice)
        page.wait_for_function("() => document.querySelector('.mb-notebook') !== null")
        assert sorted(a for a, _ in opens[reads_before:]) == ['cabinet-open', 'campaign-list']
        ask('Read that back')
        page.wait_for_function("() => window.answers.some(([text]) => text.includes('Check dates'))")
        ask('Back to notebook')
        expect(brief).to_have_count(0)
        expect(q('.cb-checklist')).to_be_visible()
    assert not writes() and g['campaign']['data'] == case['scope']['before']
    assert not f['writes'] and not env['video_calls']
    assert not env['errors'] and not g['network_attempts'] and not f['other'], (env['errors'], f['other'])
    browser.close()
print('PASS Overview briefing, folder and campaign disambiguation, typed and spoken parity, layout and movement')
