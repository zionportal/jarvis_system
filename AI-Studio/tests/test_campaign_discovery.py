"""Discover and review a keyword on the real board using only synthetic owner data."""
import copy
from pathlib import Path

fixture = Path(__file__).with_name('test_campaign_inquiry.py')
setup = fixture.read_text(encoding='utf-8').split('with g["sync_playwright"]() as pw:', 1)[0]
env = {'__file__': str(fixture)}
exec(compile(setup, str(fixture), 'exec'), env)
g, f, expect, writes = (env[k] for k in ('g', 'f', 'expect', 'writes'))
data = g['campaign']['data']
data['keywords'][3]['angles'][0]['note'] = 'Keep the existing route notes.'
data['keywords'][3]['ranks'] = [dict(day='2024-12-29', position=7)]
before = copy.deepcopy(data)

# Only the two reviewed pages have new topics. The file title is already tracked.
f['index_fixture']['files'] = [['fixture_map', 'Coastal trail map.pdf', 0, 1761234567, 1]]
topics = ['Coastal trail map for wheelchair users in River City', 'Coastal trail access']
env['info']['pages'] = [
    dict(url=env['url'], title='Coastal trail map', h1='Coastal trail map', marketMentioned=True),
    *[dict(url=env['site'] + title.lower().replace(' ', '-') + '/', title=title,
           h1=title, marketMentioned=True) for title in topics],
]
question = 'Ava, what keywords are we missing in River City?'

with g['sync_playwright']() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1536, 'height': 694}, reduced_motion='reduce')
    page.set_default_timeout(8000)
    q = page.locator
    f['page'], f['q'] = page, q
    page.route('**/*', env['handle'])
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
    track = discovery.get_by_role('button', name='Track this keyword', exact=True)
    dialog = page.get_by_role('dialog', name='Track a keyword')
    keyword = dialog.locator('[name=keyword]')

    page.goto(f['site'], wait_until='networkidle')
    q('[data-page="cabinet"]').click()
    q('.cb-desk .cb-file').click()
    expect(q('.rankBlock b')).to_have_text('#5')
    ask('Ava, what keywords are we missing in Lake Town?')
    expect(q('.cb-status')).to_contain_text('River City')
    expect(q('.cp-surface.cb-book')).to_be_visible()
    expect(discovery).to_have_count(0)

    # The folder should open Explode directly, with no generic assistant fallback.
    ask(question)
    expect(discovery.get_by_role('heading', name='Keyword discovery', exact=True)).to_be_visible()
    expect(picks.first).to_have_attribute('aria-pressed', 'true')
    expect(picks.nth(1)).to_be_visible()
    for w, h in ((1920, 870), (1536, 694), (1280, 503), (1229, 555), (1024, 768), (320, 640)):
        page.set_viewport_size({'width': w, 'height': h})
        assert discovery.evaluate('e => e.clientWidth > .95 * e.parentElement.clientWidth')
        assert discovery.locator('.kd-focus').evaluate(
            'e => e.scrollWidth <= e.clientWidth+2 && e.scrollHeight <= e.clientHeight+2')
        assert discovery.locator('.kd-body').evaluate('e => e.clientHeight > 80')
        if w >= 1024:
            assert discovery.locator('.kd-body').evaluate('e => e.scrollHeight <= e.clientHeight + 1'), (w, h)
        assert picks.first.evaluate('e => e.clientHeight >= 42 && e.scrollHeight <= e.clientHeight+1')
    page.set_viewport_size({'width': 1536, 'height': 694})
    choices = picks.all_inner_texts()
    first, second = [next(t for t in topics if t.lower() in row.lower()) for row in choices[:2]]
    assert first != second and not page.evaluate('window.answers')
    ask('Show opportunity two')
    expect(picks.nth(1)).to_have_attribute('aria-pressed', 'true')
    ask('What do you recommend?')
    expect(picks.first).to_have_attribute('aria-pressed', 'true')
    ask('Why this one?')
    expect(discovery.locator('.kd-body')).to_contain_text(first)
    ask('Back to campaign')
    expect(discovery).to_have_count(0)
    expect(board.locator('.key.sel')).to_contain_text(env['terms'][0])

    say(question)
    expect(picks.first).to_have_attribute('aria-pressed', 'true')
    assert picks.all_inner_texts() == choices
    page.wait_for_function('window.answers.length > 0')
    spoken, local = page.evaluate('window.answers.at(-1)')
    assert local and first.lower() in spoken.lower(), spoken
    say('Next opportunity')
    expect(picks.nth(1)).to_have_attribute('aria-pressed', 'true')
    say('Track this keyword')
    expect(keyword).to_be_visible()
    candidate = keyword.input_value()
    assert second.lower() in candidate.lower() and candidate not in env['terms']
    keyword.fill('Discard this edit')
    ask('Cancel')
    expect(dialog).to_have_count(0)
    expect(picks.nth(1)).to_have_attribute('aria-pressed', 'true')
    assert g['campaign']['data'] == before and not writes()

    page.set_viewport_size({'width': 390, 'height': 844})
    for node in (board, discovery, track):
        expect(node).to_be_visible()
        assert node.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), str(node)
    picks.first.click()
    expect(picks.first).to_have_attribute('aria-pressed', 'true')
    picks.nth(1).click()
    track.click()
    expect(keyword).to_have_value(candidate)
    assert not writes() and len(env['checks']) == 1
    ask('Save changes')
    expect(dialog).to_have_count(0)
    expect(discovery).to_have_count(0)
    expect(board.locator('.key.sel')).to_contain_text(candidate)
    assert len(writes()) == 1 and g['campaign']['revision'] == 2
    stored = copy.deepcopy(writes()[0]['data'])
    added = stored['keywords'].pop()
    assert added['term'] == candidate and not added['ranks']
    assert 'Reviewed page' in added['angles'][0]['note'] and env['site'] in added['angles'][0]['note']
    assert stored == before
    ask(question)
    expect(picks).to_have_count(1)
    expect(picks.first).to_contain_text(first)
    ask('Track this keyword')
    keyword.fill('A different idea')
    ask(question)
    expect(keyword).to_have_value('A different idea')
    ask('Cancel')
    page.keyboard.press('Escape')
    expect(discovery).to_have_count(0)
    expect(board.locator('.key.sel')).to_contain_text(candidate)
    board.get_by_role('button', name='Discover missing keywords').click()
    expect(picks).to_have_count(1)
    assert len(writes()) == 1
    assert not env['errors'] and not g['network_attempts'] and not f['other'], (env['errors'], f['other'])
    assert not f['writes'] and not env['video_calls']
    browser.close()
print('PASS private keyword discovery, market scope, typed and spoken navigation, mobile review and explicit save')
