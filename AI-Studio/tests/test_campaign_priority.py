"""Check measured keyword priorities on the real board with synthetic owner data."""
from pathlib import Path
import re

fixture = Path(__file__).with_name('test_campaign_discovery.py')
setup = fixture.read_text(encoding='utf-8').split("\nwith g['sync_playwright']() as pw:", 1)[0]
scope = {'__file__': str(fixture)}
exec(compile(setup, str(fixture), 'exec'), scope)
g, f, env, expect, writes = (scope[k] for k in ('g', 'f', 'env', 'expect', 'writes'))
leader, candidate = scope['topics']
info, organic = env['info'], env['report']
candidate += ' in River City, GA'
info['pages'][2]['title'] = info['pages'][2]['h1'] = candidate
day, market = '2026-12-26', organic['market']
scope['data']['market'] = scope['before']['market'] = 'River City, GA'
# The measured landing URL differs from the reviewed page that suggested this phrase.
landing = info['site'] + 'access-guide/'
review = dict(
    source='serpapi', day=day, site=info['site'], market=market, device='desktop',
    rows=[
        dict(term=leader, position=1, depth=9, monthly=None, url=info['pages'][1]['url'],
             top=['example.org', 'guide.org', 'trail.org', 'lighthouse.org', 'river.org']),
        dict(term=candidate, position=4, depth=9, monthly=0, url=landing,
             top=['guide.org', 'trail.org', 'lighthouse.org', 'example.org', 'river.org'],
             local=dict(term=scope['topics'][1], position=None, depth=8, monthly=30, url='',
                        top=['guide.org', 'trail.org', 'lighthouse.org', 'hill.org', 'river.org'])),
    ],
    volume=dict(source='google-ads', provider='itseo', market=market, checkedAt=day, months=12),
)


def handle(route):
    req = route.request
    if req.url.split('?')[0] == f['site'] + 'api/workspace':
        body = req.post_data_json
        if body.get('action') == 'campaign-baseline':
            assert body == dict(action='campaign-baseline', folderId='demo', id='campaign-fixture')
            env['checks'].append(body)
            return route.fulfill(json=dict(info=info, baseline=None, organic=organic,
                                           reviews=env['reviews'], opportunityReview=review))
    return env['handle'](route)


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
        getVoices:()=>[{lang:'en-US',name:'Local',localService:true}],
        speak:m=>{window.answers.push([m.text,m.voice.localService]);m.onend?.()}, cancel:()=>{}
      },configurable:true});
    })()""")
    ask, say = f['navigate'], f['speak']
    board = q('.cp-board')
    discovery = board.locator('.campaign-discovery')
    picks = discovery.locator('button[data-discovery-pick]')
    focus = discovery.locator('.kd-focus')
    evidence = discovery.locator('.kd-evidence')
    track = focus.get_by_role('button', name='Track this keyword', exact=True)
    dialog = page.get_by_role('dialog', name='Track a keyword')

    def check_priority():
        expect(picks.first).to_have_attribute('aria-pressed', 'true')
        expect(picks.first).to_contain_text(candidate)
        expect(picks.nth(1)).to_contain_text(leader)
        expect(focus).to_contain_text(candidate)
        expect(focus).to_contain_text('#4')
        expect(focus.locator('.kd-compare tbody tr').first).to_contain_text('0 reported')
        expect(focus.locator('.kd-compare .kd-chosen')).to_contain_text('Outside first 8')
        expect(focus.locator('.kd-compare .kd-chosen td').last).to_have_text('30 est.')
        expect(evidence.locator(f'a[href="{landing}"]').first).to_be_visible()

    def readback(command):
        previous = page.evaluate('window.answers.length')
        say(command)
        page.wait_for_function('n => window.answers.length > n', arg=previous)
        text, local = page.evaluate('window.answers.at(-1)')
        assert local
        return text

    page.goto(f['site'], wait_until='networkidle')
    q('[data-page="cabinet"]').click()
    q('.cb-desk .cb-file').click()
    expect(q('.rankBlock b')).to_have_text('#5')
    ask('Show keyword priorities')
    check_priority()
    assert not page.evaluate('window.answers')
    ask('Back to campaign')
    expect(discovery).to_have_count(0)

    spoken = readback('Ava, which keyword opportunities should we go after first?')
    assert candidate.lower() in spoken.lower(), spoken
    assert 'position 4' in spoken and 'outside the first 8' in spoken, spoken
    check_priority()
    volume = readback('What is the search volume?')
    assert re.search(r'\b(30|thirty)\b', volume, re.I), volume
    check_priority()

    for width, height in ((1280, 503), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        for node in (board, discovery, picks.first, focus, focus.locator('.kd-body'),
                     focus.locator('.kd-actions'), track, evidence,
                     discovery.get_by_role('button', name='Next opportunity'),
                     discovery.get_by_role('button', name='Back to campaign')):
            expect(node).to_be_visible()
            assert node.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (width, height, str(node))

    say('Track this keyword')
    expect(dialog.locator('[name=keyword]')).to_have_value(candidate)
    assert not writes()
    ask('Cancel')
    expect(dialog).to_have_count(0)
    check_priority()
    assert not writes() and g['campaign']['data'] == scope['before'] and g['campaign']['revision'] == 1
    assert len(env['checks']) == 1 and not f['writes'] and not env['video_calls']
    assert not env['errors'] and not g['network_attempts'] and not f['other'], (env['errors'], f['other'])
    browser.close()
print('PASS measured keyword priorities, landing page, local readback, responsive controls and safe review')
