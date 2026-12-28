"""Local personality preferences with an intercepted desktop and synthetic TV."""
import test_campaign_screens as desk

f, expect = desk.f, desk.expect
marker = 'Orchid7961'
custom = f'Use {marker} as my example and answer in one sentence.'
command = 'Open personality settings'


def route(r):
    # Include display traffic, which is handled separately from desk.requests.
    req = r.request
    assert marker not in req.url + str(req.headers) + (req.post_data or '')
    return desk.handle(r)


def run(pw):
    browser, page = desk.desktop(pw, route=route)
    q = page.locator
    dialog = q('dialog#personality')
    rule = q('textarea#personality-rule')
    switches = dialog.locator('input[role=switch]')
    preview = q('#personality-preview')

    def settings():
        q('button.nav[data-page=account]').click()
        q('#personality-open').click()
        expect(dialog).to_be_visible()

    def states():
        return switches.evaluate_all('inputs => inputs.map(input => input.checked)')

    def check(text, values):
        expect(dialog).to_be_visible()
        expect(rule).to_have_value(text)
        assert states() == values

    def save():
        from_settings=q('#personality-open').is_visible()
        q('#personality-save').click()
        expect(dialog).to_be_hidden()
        if from_settings:
            expect(q('#personality-caption')).to_have_text('Personality saved on this device.')
        page.reload(wait_until='networkidle')

    desk.connect(page, 'tv')
    settings()
    expect(rule).to_be_editable()
    default_rule, defaults = rule.input_value(), states()
    assert len(defaults) >= 5
    before = preview.inner_text()
    for switch in switches.all():
        switch.press('Space')
    changed = [not value for value in defaults]
    assert states() == changed
    expect(preview).not_to_have_text(before)
    rule.fill(custom)
    save()

    f['navigate'](command)
    check(custom, changed)
    assert 'jupiter-dictate' not in desk.requests
    q('#personality-reset').click()
    check(default_rule, defaults)
    q('#personality-close').click()
    expect(dialog).to_be_hidden()

    # Cancelling a reset must preserve the last saved preference.
    q('button.nav[data-page=overview]').click()
    f['speak'](command)
    check(custom, changed)
    assert desk.requests.count('jupiter-dictate') == 1
    q('#personality-reset').click()
    save()
    settings()
    check(default_rule, defaults)
    assert set(desk.requests) <= {'restore', 'account', 'session', 'jupiter-dictate'}, desk.requests
    assert not desk.receipts and not f['writes'] and not desk.errors, desk.errors
    browser.close()


def clock_and_chat(pw):
    """Simulate a whole day, one typed conversation and a live clock lookup."""
    interactions = []

    def intercept(r):
        if r.request.url == desk.site+'api/workspace':
            body = r.request.post_data_json
            action = body['action']
            if action == 'history':
                return r.fulfill(json={'messages': []})
            if action in ('live-token', 'chat'):
                interactions.append(body)
                if action == 'chat':
                    return r.fulfill(body='{"delta":"A sample reply."}\n{"done":true}\n',
                                     content_type='application/x-ndjson')
                return r.fulfill(json={'token':'fixture','extras':{'tools':[{}]}})
        return route(r)

    browser=pw.chromium.launch()
    page=browser.new_page(timezone_id='America/Chicago', viewport={'width':1376,'height':770})
    page.on('pageerror',lambda e:desk.errors.append(str(e)))
    page.route('**/*',intercept)
    q=page.locator
    f.update(page=page,q=q)
    page.add_init_script("""window.spoken=[];
        window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
        Object.defineProperty(window,'speechSynthesis',{value:{
          getVoices:()=>[{localService:true,lang:'en-US',name:'Zira'}],
          speak:item=>{spoken.push(item.text);item.onend()},cancel(){} }});
        Object.defineProperty(navigator,'mediaDevices',{value:{
          getUserMedia:async()=>new AudioContext().createMediaStreamDestination().stream}});
        window.WebSocket=class{
          static OPEN=1;
          constructor(){window.socket=this;this.readyState=1;setTimeout(()=>this.onopen(),0)}
          send(text){const msg=JSON.parse(text);
            if(msg.setup) this.onmessage({data:JSON.stringify({setupComplete:{}})});
            if(msg.toolResponse)window.received=msg.toolResponse.functionResponses;
          }
          close(){this.readyState=3}
        };
    """)
    page.clock.install(time='2026-12-28T17:59:20Z')
    page.goto(desk.site,wait_until='networkidle')
    heading=q('#ava-greeting')
    expect(heading).to_have_text('Good morning, sir.')
    page.clock.fast_forward(60000)
    expect(heading).to_have_text('Good afternoon, sir.')
    f['navigate']('Ava, what time is it?')
    expect(q('#desktop-voice-status')).to_have_text('It’s 12:00 PM, sir.')
    assert not page.evaluate('spoken.length')
    f['speak']('Hello Ava')
    expect(q('#desktop-voice-status')).to_have_text('Good afternoon, sir.')
    assert page.evaluate('spoken')==['Good afternoon, sir.']
    f['navigate']('Ava, call me David.')
    expect(q('#personality-address')).to_have_value('David')
    q('#personality-rule').fill(custom)
    q('#personality-save').click()
    expect(heading).to_have_text('Good afternoon, David.')
    f['navigate']('Ava, turn off greetings')
    q('#personality-save').click()
    expect(heading).to_be_empty()
    f['navigate']('Ava, turn on greetings')
    q('#personality-save').click()
    expect(heading).to_have_text('Good afternoon, David.')
    page.clock.set_fixed_time('2026-12-28T23:00:00Z')
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    expect(heading).to_have_text('Good evening, David.')
    q('#desktop-options').click()
    q('#desktop-history').click()
    expect(q('.vibe-empty')).to_have_text('Good evening, David.')
    def chat(text):
        q('#vibe-text').fill(text)
        q('#vibe-send').click()
    chat('Ava, open personality settings')
    q('#personality-rule').press('Escape')
    expect(q('#vibe-page')).to_be_visible()
    chat('What time is it?')
    expect(q('.vibe-message.assistant').last).to_have_text('It’s 5:00 PM, David.')
    assert not interactions
    chat('Help me pick a topic.')
    expect(q('.vibe-message.assistant').last).to_have_text('A sample reply.')
    assert interactions[0]['personality']['rule']==custom
    assert interactions[0]['timeZone']=='America/Chicago'
    q('#vibe-talk').click()
    expect(q('#desktop-voice-status')).to_have_text('Microphone on')
    assert interactions[1]['personality']==interactions[0]['personality']
    assert interactions[1]['timeZone']=='America/Chicago'
    assert not interactions[1]['jupiter']
    page.clock.set_fixed_time('2026-12-29T06:01:00Z')
    page.evaluate("""socket.onmessage({data:JSON.stringify({toolCall:{functionCalls:[
      {name:'read_clock',args:{},id:'time'},
      {name:'read_jupiter',args:{service:'inbox'},id:'unapproved'}
    ]}})})""")
    page.wait_for_function("() => !!window.received")
    clock,blocked=page.evaluate('received')
    assert clock['response']['period']=='morning'
    assert 'Tuesday, December 29, 2026 at 12:01 AM' in clock['response']['result']
    assert blocked['response'].get('error')
    q('#vibe-talk').click()
    q('#dot-close').click()
    q('button.nav[data-page=account]').click()
    q('#account-logout').click()
    expect(q('#personality-open')).to_be_hidden()
    expect(heading).to_be_empty()
    expect(q('#personality-rule')).to_have_value('')
    expect(q('#personality-address')).to_have_value('')
    assert not desk.errors and not desk.receipts and not f['writes']
    browser.close()


if __name__ == '__main__':
    with f['sync_playwright']() as pw:
        run(pw)
        clock_and_chat(pw)
    print('Personality settings, local save and reset, text and speech, and privacy passed.')
