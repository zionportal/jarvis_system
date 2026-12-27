"""Exercise read-only rank movement with local synthetic campaign and speech fixtures."""
from pathlib import Path

fixture = Path(__file__).with_name('test_campaign_priority.py')
setup = fixture.read_text(encoding='utf-8').split("\nwith g['sync_playwright']() as pw:", 1)[0]
case = {'__file__': str(fixture)}
exec(compile(setup, str(fixture), 'exec'), case)
g, f, env, expect, writes = (case[k] for k in ('g', 'f', 'env', 'expect', 'writes'))
review, organic = case['review'], case['organic']
leader, candidate = review['rows']
review['update'] = dict(state='current', due='2027-01-02')
leader['history'] = [dict(source='serpapi', day='2026-12-19', depth=9, position=3)]
candidate['history'] = [dict(source='serpapi', day='2026-12-19', depth=9, position=2)]
# The short phrase now falls outside the checked depth. Its old rank cannot supply
# a numeric drop, or replace the history of the city-qualified wording.
candidate['local']['history'] = [dict(source='serpapi', day='2026-12-19', depth=8, position=7)]
organic['rows'][1]['history'] = [dict(source='serpclean', day='2024-12-26', depth=20, position=1)]
organic['rows'][2]['history'] = [dict(source='serpapi', day='2024-12-26', depth=20, position=7)]

with g['sync_playwright']() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1280, 'height': 503}, reduced_motion='reduce')
    page.set_default_timeout(8000)
    q = page.locator
    f['page'], f['q'] = page, q
    page.route('**/*', case['handle'])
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
    panel = board.locator('.campaign-discovery.kd-movement')
    rows = panel.locator('.kd-move-row')
    tip = panel.locator('.kd-move-tip')

    def selected(view):
        expect(panel.locator(f'[data-act=movement{view}]')).to_have_attribute('aria-pressed', 'true')
        expect(panel.locator('.kd-move-tabs [aria-pressed=true]')).to_have_count(1)

    def readback(text):
        previous = page.evaluate('window.answers.length')
        say(text)
        page.wait_for_function('n => window.answers.length > n', arg=previous)
        answer, local = page.evaluate('window.answers.at(-1)')
        assert local
        return answer.lower()

    page.goto(f['site'], wait_until='networkidle')
    q('[data-page="cabinet"]').click()
    q('.cb-desk .cb-file').click()
    expect(q('.rankBlock b')).to_have_text('#5')
    ask('Show keyword movement')
    expect(panel.get_by_role('heading', name='Rank movement')).to_be_visible()
    selected('All')
    expect(rows).to_have_count(len(organic['rows']) + 3)
    expect(rows.filter(has_text='Provider changed')).to_contain_text(organic['rows'][2]['term'])
    expect(rows.filter(has_text='Unchanged')).to_contain_text(organic['rows'][1]['term'])
    short = rows.filter(has_text='Local wording')
    expect(short).to_have_attribute('data-direction', 'unknown')
    expect(short).to_contain_text('#7')
    expect(short).to_contain_text('Outside first 8')
    expect(tip).to_contain_text(candidate['term'])
    expect(panel.locator('.kd-move-source')).to_have_count(2)
    assert not page.evaluate('window.answers')

    for width, height in ((1280, 503), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        for node in (board, panel, panel.locator('.kd-focus'), panel.locator('.kd-move-tabs'),
                     panel.locator('.kd-focus .kd-scroll'), panel.locator('.kd-evidence'),
                     panel.get_by_role('button', name='Read that back'),
                     panel.get_by_role('button', name='Back to campaign')):
            expect(node).to_be_visible()
            assert node.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (width, height, str(node))
    panel.get_by_role('button', name='Up', exact=True).click()
    selected('Up')
    expect(rows).to_have_count(1)
    expect(rows).to_contain_text(leader['term'])
    expect(rows).to_contain_text('Up 2')
    ask('Show drops')
    selected('Down')
    expect(rows).to_have_count(1)
    expect(rows).to_contain_text(candidate['term'])
    expect(rows).to_contain_text('Down 2')
    ask('Show all')
    selected('All')
    ask('Back to campaign')
    expect(panel).to_have_count(0)
    expect(board.locator('.key.sel')).to_contain_text(env['terms'][0])

    answer = readback('Ava, which keywords moved up or down and what should we tackle next?')
    selected('All')
    assert '1 up' in answer and '1 down' in answer and candidate['term'].lower() in answer, answer
    assert leader['term'].lower() in readback('Show gains')
    selected('Up')
    answer = readback('What should we tackle next?')
    selected('Next')
    expect(rows.first).to_contain_text(candidate['term'])
    assert candidate['term'].lower() in answer and readback('Read that back') == answer
    ask('Stop')
    selected('Next')
    ask('Back to campaign')
    expect(panel).to_have_count(0)

    ask('Open campaign note')
    note = q('textarea[name=note]')
    note.fill('Keep this unsaved note')
    ask('Show ranking changes')
    expect(note).to_have_value('Keep this unsaved note')
    expect(panel).to_have_count(0)
    ask('Cancel')
    assert not writes() and g['campaign']['data'] == case['scope']['before'] and g['campaign']['revision'] == 1
    assert len(env['checks']) == 1 and not f['writes'] and not env['video_calls']
    assert not env['errors'] and not g['network_attempts'] and not f['other'], (env['errors'], f['other'])
    browser.close()
print('PASS keyword movement, exact comparisons, scoped commands, local speech and draft protection')
