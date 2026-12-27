"""Read-only cross-project overview with synthetic Cabinet data and a local voice stub."""
import copy
import re
from datetime import datetime, timezone
from pathlib import Path

fixture = Path(__file__).with_name('test_project_briefing.py')
setup = fixture.read_text(encoding='utf-8').split("\nwith g['sync_playwright']() as pw:", 1)[0]
mb = {'__file__': str(fixture)}
exec(compile(setup, str(fixture), 'exec'), mb)
g, f, env, expect, writes, case = (mb[k] for k in ('g', 'f', 'env', 'expect', 'writes', 'case'))

# Sunday, 8:15 a.m. in Chicago. The overnight task was created Saturday at 10:35 p.m.
morning = datetime(2026, 12, 27, 14, 15, tzinfo=timezone.utc)
project, notebook = mb['folders'][:2]
mb['folders'][:] = [notebook, project]  # Priority order must differ from source order.
task = next(item for item in f['items'] if item['kind'] == 'task')
task.update(title='Check the trail notice', created_at='2026-12-27T04:35:00Z')
older = dict(task, id='older', title='Sort the dune photos', created_at='2026-12-12T17:30:00Z')
steps = [
    ('2026-12-25', 'Identify the trail page', True),
    ('2026-12-26', 'Confirm the route map', False),
    ('2026-12-27', 'Review visitor questions', False),
    ('2026-12-28', 'Check the trail directions', False),
    ('2027-01-04', 'Compare search results', False),
    ('2027-01-11', 'Verify the new ranking', False),
]
campaign = g['campaign']
campaign['data']['keywords'][3]['rankPlan'] = dict(
    source='serpclean', observed='2026-12-25', position=4,
    steps=[dict(title=title, day=day, detail='Private planning detail', done=done)
           for day, title, done in steps])
before = copy.deepcopy(campaign)
reads = []


def handle(route):
    req = route.request
    if req.url.split('?')[0] == f['site'] + 'api/workspace':
        body = req.post_data_json
        action, folder = body.get('action'), body.get('folderId')
        if action == 'jupiter-dictate':
            assert not f['page'].evaluate('window.reading'), 'Readback overlapped the next question'
        if body.get('overview') is True and action != 'cabinet-list':
            assert folder in (project['id'], notebook['id'])
            reads.append((action, folder))
            main = folder == project['id']
            if action == 'cabinet-open':
                return route.fulfill(json={'items': f['items'] if main else [older]})
            if action == 'campaign-list':
                return route.fulfill(json={'campaigns': [campaign] if main else []})
            assert action == 'campaign-briefing' and main and body['id'] == campaign['id']
            return route.fulfill(json=dict(info=env['info'], baseline=None, organic=env['report'],
                                           reviews=env['reviews'], opportunityReview=case['review']))
    return mb['handle'](route)


with g['sync_playwright']() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1536, 'height': 694}, reduced_motion='reduce',
                            timezone_id='America/Chicago')
    page.clock.set_fixed_time(morning)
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
        speak:m=>{window.answers.push([m.text,m.voice.localService]);window.reading=true},
        cancel:()=>{window.reading=false}
      },configurable:true});
    })()""")
    ask, say = f['navigate'], f['speak']
    header = q('#cabinet-page .cb-bar')
    panel = q('.day-overview')
    hero = panel.locator('.day-hero')
    changes = panel.locator('.day-changes')
    projects = panel.locator('.day-projects')
    first = projects.locator('[data-day-action=select][data-index="1"]')
    second = projects.locator('[data-day-action=select][data-index="2"]')
    read = header.get_by_role('button', name='Read that back', exact=True)
    prompt = 'Ava, give me an overview of the day'

    def check_all():
        expect(panel).to_be_visible()
        expect(panel).to_have_attribute('data-mode', 'all')
        expect(header.get_by_role('heading', name='Today', exact=True, level=1)).to_be_visible()
        expect(first).to_contain_text(project['title'])
        expect(second).to_contain_text(notebook['title'])
        expect(hero).to_contain_text(steps[1][1])
        expect(changes).to_contain_text(task['title'])
        expect(changes).not_to_contain_text(older['title'])
        expect(panel).not_to_contain_text(task['body'])
        expect(panel).not_to_contain_text('Private planning detail')

    def speech_after(count):
        page.wait_for_function('n=>window.answers.length>n', arg=count)
        text, local = page.evaluate('window.answers.at(-1)')
        assert local and project['title'].lower() in text.lower(), text
        return text

    page.goto(f['site'], wait_until='networkidle')
    expect(q('#cabinet-page')).to_be_hidden()
    ask(prompt)
    check_all()
    assert not page.evaluate('window.answers') and not mb['dictations']
    assert sorted(reads) == sorted([('cabinet-open', project['id']), ('cabinet-open', notebook['id']),
                                   ('campaign-list', project['id']), ('campaign-list', notebook['id']),
                                   ('campaign-briefing', project['id'])])
    assert not mb['opens']
    for width, height in ((1536, 694), (1280, 503), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        for node in (header, panel, hero, changes, projects, first, second, read):
            expect(node).to_be_visible()
            assert node.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (width, height, str(node))
        for target in (second, read):
            target.scroll_into_view_if_needed()
            expect(target).to_be_in_viewport(ratio=0.9)
    page.set_viewport_size({'width': 1536, 'height': 694})
    read.click()
    typed_answer = speech_after(0)
    ask('What should we tackle first?')
    expect(panel).to_have_attribute('data-mode', 'next')
    expect(hero).to_contain_text(steps[1][1])
    expect(changes).to_contain_text('Up next')
    expect(changes).to_contain_text(steps[2][1])
    ask('What changed overnight?')
    expect(panel).to_have_attribute('data-mode', 'changes')
    expect(changes).to_contain_text(task['title'])
    page.keyboard.press('Escape')
    expect(panel).to_be_hidden()

    for alias in ('What’s new', 'Show me my day', 'Let’s get some work done'):
        ask(alias)
        check_all()
        ask('Close day overview')
        expect(panel).to_be_hidden()

    previous = page.evaluate('window.answers.length')
    say(prompt)
    check_all()
    assert speech_after(previous) == typed_answer
    assert mb['dictations'] == [prompt]
    assert not mb['opens']
    assert page.evaluate('window.reading')
    say('What should we tackle first?')
    expect(panel).to_have_attribute('data-mode', 'next')
    assert mb['dictations'][-1] == 'What should we tackle first?'
    ask('Stop')
    page.wait_for_function('!window.reading')
    ask('Open project one')
    brief = q('.campaign-briefing')
    expect(brief.get_by_role('heading', name='Morning briefing', exact=True)).to_be_visible()
    expect(brief).to_contain_text(project['title'])
    expect(brief).to_contain_text(campaign['title'])
    expect(brief).to_contain_text(steps[1][1])
    expect(brief).not_to_contain_text(notebook['title'])
    expect(panel).to_be_hidden()
    header.get_by_role('button', name='Back to day overview').click()
    check_all()
    panel.get_by_role('button', name='Priority', exact=True).click()
    ask('Open next item one')
    expect(brief.locator('.mb-priority')).to_contain_text('Review visitor questions')
    ask('Show me my day')
    check_all()
    changes.get_by_role('button', name=re.compile('Check the trail notice')).click()
    expect(brief).to_contain_text(task['title'])
    expect(brief).not_to_contain_text('No campaign in this folder.')
    assert not writes() and campaign == before and not f['writes']
    assert not env['checks'] and not env['video_calls'] and 'cabinet-files' not in f['reads']
    assert not env['errors'] and not g['network_attempts'] and not f['other'], (env['errors'], f['other'])
    browser.close()
print('PASS daily overview, overnight work, priorities, project handoff, local voice and mobile layout')
