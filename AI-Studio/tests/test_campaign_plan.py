"""Exercise the real board with synthetic ranking, storage and microphone fixtures."""
from pathlib import Path
import copy

fixture = Path(__file__).with_name('test_campaign_inquiry.py')
# Share the same API responses for research, the content plan and the rank plan.
setup = fixture.read_text(encoding='utf-8').split('with g["sync_playwright"]() as pw:', 1)[0]
env = {'__file__': str(fixture)}
exec(compile(setup, str(fixture), 'exec'), env)
g, f, expect, writes = (env[k] for k in ('g', 'f', 'expect', 'writes'))
data = g['campaign']['data']
data['keywords'][3]['angles'][0]['note'] = 'Existing material'
before = copy.deepcopy(data)
build = 'Ava, build me a plan to get Blue into the top 3'
with g['sync_playwright']() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width':1536, 'height':694}, reduced_motion='reduce')
    page.set_default_timeout(7000)
    q = page.locator
    f['page'], f['q'] = page, q
    page.route('**/*', env['handle'])
    page.on('pageerror', lambda e:env['errors'].append(str(e)))
    page.add_init_script("""(() => {
      window.answers=[];
      window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
      Object.defineProperty(window,'speechSynthesis',{value:{
        getVoices:()=>[{lang:'en-US',name:'Local',localService:true}],
        speak:m=>{window.answers.push([m.text,m.voice.localService]);m.onend?.()}, cancel:()=>{}
      },configurable:true});
    })()""")
    ask, say = f['navigate'], f['speak']
    def start():
        page.goto(f['site'],wait_until='networkidle')
        q('[data-page="cabinet"]').click()
        q('.cb-desk .cb-file').click()
        expect(q('.rankBlock b')).to_have_text('#5')
    start()
    ask('Explode')
    ask(build)
    expect(q('.rp-target')).to_contain_text('beach hikes')
    expect(q('.rp-target')).to_contain_text('#4')
    expect(q('.rp-side .deliver')).to_have_count(6)
    assert not writes() and len(env['checks']) == 1
    ask('Exactly how are we doing the keyword research?')
    expect(q('.iq-answer')).to_contain_text('Search volume is unknown')
    ask('Close investigation')
    expect(q('.rp-side .deliver')).to_have_count(6)
    ask('Open campaign note')
    ask('Cancel')
    expect(q('.rp-focus')).to_have_count(1)
    ask('Next step')
    expect(q('.rp-focus article')).to_contain_text('route map')
    say('Complete step two')
    expect(q('.rp-side .week')).to_contain_text('1 of 6')
    say('Ava, build me a plan to get Blue into the top three.')
    expect(q('.rp-side .week')).to_contain_text('1 of 6')
    assert page.evaluate('window.answers.at(-1)')[1]
    ask('Edit step three')
    ask('Set title to Test one heading')
    ask('Set details to Try a heading with the tide times')
    ask('Set date to January 9, 2027')
    ask('Apply to draft')
    expect(q('.rp-focus h3')).to_have_text('Test one heading')
    assert not writes()
    ask('Open content studio')
    expect(q('.rp-focus')).to_have_count(0)
    ask('Open campaign note')
    expect(q('textarea[name=note]')).to_have_value('Existing material')
    ask('Save changes')
    assert 'rankPlan' not in writes()[-1]['data']['keywords'][3]
    ask('Show my top three plan')
    expect(q('.rp-side .week')).to_contain_text('1 of 6')
    g['conflict_save']=True
    ask('Save plan')
    expect(q('.cb-status')).to_contain_text('changed')
    expect(q('.rp-side .week')).to_contain_text('1 of 6')
    g['conflict_save']=False
    say('Save plan')
    expect(q('.rp-side .week')).to_contain_text('Saved')
    stored=copy.deepcopy(writes()[-1]['data'])
    plan=stored['keywords'][3].pop('rankPlan')
    assert stored == before
    assert plan['steps'][1]['done'] and plan['steps'][2]['title']=='Test one heading' and plan['steps'][2]['day']=='2027-01-09'
    assert len(writes())==3
    start()
    ask(build)
    expect(q('.rp-side .week')).to_contain_text('Saved')
    ask('Select keyword two')
    ask(build)
    expect(q('.cb-status')).to_contain_text('already in the top three')
    ask('Select keyword one')
    ask(build)
    expect(q('.cb-status')).to_contain_text('disagree')
    ask(env['prompt'])
    ask('Compare competitor two')
    ask('What should we do next?')
    expect(q('.iq-answer')).to_contain_text('tide chart')
    say(build)
    expect(q('.rp-side .week')).to_contain_text('1 of 6')
    ask('Show step three')
    expect(q('.rp-focus h3')).to_have_text('Test one heading')
    assert len(writes())==3
    for w,h in [(1536,694),(1229,555),(390,844)]:
        page.set_viewport_size({'width':w,'height':h})
        assert q('.cp-board').evaluate("e=>e.scrollWidth<=e.clientWidth+1 && getComputedStyle(e).scrollbarWidth==='none'")
        assert q('.rp-focus .studioTools').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        q('.rp-side .deliver').last.click()
        expect(q('.rp-focus h3')).to_contain_text('Verify')
    assert not env['errors'] and not g['network_attempts'] and not f['other'], (env['errors'],f['other'])
    browser.close()
print('PASS private plan, keyword selection, draft isolation, storage and voice parity')
