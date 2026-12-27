"""Synthetic end-to-end host, a real extended window and one stand-in tablet."""
from pathlib import Path
import os
import sys

test = Path(__file__).with_name('test_radar_ui.py')
g = {'__file__': str(test)}
exec(compile(test.read_text(encoding='utf8').split('\nwith f["sync_playwright"]()', 1)[0], str(test), 'exec'), g)
fixture = g['f']
site, expect = g['site'], g['expect']
frames, commands, errors = [], [], []
approved = joined = fail_move = False
mic = None
if "--local-voice" in sys.argv:
    from display_voice import DisplayVoice
    mic = DisplayVoice(site)


def route(r):
    global approved
    if r.request.url == site+'api/workspace':
        body = r.request.post_data_json
        if mic and body['action'] == 'jupiter-dictate':
            return mic.dictate(r, body)
        if body['action'] == 'screen-pair':
            assert body['zone'] == 'tablet'
            op = body['op']
            commands.append(op)
            if op == 'start':
                return r.fulfill(json={'code': '12345678', 'host': 'a'*32})
            if op == 'check':
                return r.fulfill(json={'verify': '1234' if joined and not approved else None, 'connected': approved})
            if op == 'approve':
                assert joined and body['verify'] == '1234'
                approved = True
            if op == 'show':
                assert approved
                if fail_move:
                    return r.fulfill(status=410, json={'error': 'offline'})
                frames.append(body['frame'])
            return r.fulfill(json={'ok': True})
    return g['route'](r)


with fixture['sync_playwright']() as p:
    browser = p.chromium.launch(args=['--use-fake-device-for-media-stream'] if mic else [])
    context = browser.new_context(viewport={'width': 1366, 'height': 738}, reduced_motion='reduce')
    context.route('**/*', route)
    page = context.new_page()
    page.set_default_timeout(9000)
    q, ask = page.locator, fixture['navigate']

    def speak(phrase):
        if mic:
            mic.say(page, phrase)
        else:
            fixture['speak'](phrase)

    def expect_review(target):
        expect(q('#screens-prompt')).to_be_visible()
        expect(q('#screens-prompt small')).to_have_text('Laptop → ' + target)
        expect(q('#screens-prompt h2')).to_have_text('Move Market Radar?')
        assert not frames
        expect(tv.locator('.sv-screen')).to_have_count(0)

    fixture.update(page=page, q=q)
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.goto(site, wait_until='networkidle')
    q('[data-page=account]').click()
    q('#screens-open').click()
    panel = q('#studio-screens')
    expect(panel).to_be_visible()
    for width, height in [(1366,738),(390,844),(1280,720)]:
        page.set_viewport_size(dict(width=width,height=height))
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        if os.getenv('SCREENS_TEST_SHOTS'):
            page.screenshot(path=str(Path(os.environ['SCREENS_TEST_SHOTS'])/f'layout-{width}.png'))
    with page.expect_popup() as received:
        q('[data-sc=local]').click()
    tv = received.value
    tv.set_default_timeout(5000)
    tv.on('pageerror', lambda exc: errors.append(str(exc)))
    expect(tv.locator('#heading')).to_have_text('TV above')
    expect(tv.locator('.sidebar,#voice-control,#vibe-page')).to_have_count(0)
    q('[data-sc=approve]').click()
    expect(q('[data-zone=tv]')).to_have_class('online')
    q('[data-zone=tablet]').click()
    q('[data-sc=pair]').click()
    expect(q('.sc-number')).to_have_text('1234 5678')
    joined = True
    expect(q('.sc-number')).to_have_text('1234')
    assert not frames
    q('[data-sc=approve]').click()
    expect(q('[data-zone=tablet]')).to_have_class('online')
    q('[data-sc=close]').click()
    q('[data-radar]').click()
    expect(q('.mr-signal h4')).to_have_text('Winter travel')
    for direction, target in [('right', 'Tablet'), ('up', 'TV')]:
        command = 'Move this ' + direction
        ask(command)
        expect_review(target)
        ask('Cancel sharing')
        expect(q('#screens-prompt')).to_be_hidden()
        speak('Okay Ava, move this up' if not mic and direction == 'up' else command)
        expect_review(target)
        cancel = speak if direction == 'right' else ask
        cancel('Cancel sharing')
        expect(q('#screens-prompt')).to_be_hidden()
    ask('Move the radar up')
    speak('Confirm sharing')
    expect(tv.locator('.sv-screen')).to_contain_text('Winter travel')
    expect(q('.mr-board')).to_be_hidden()
    expect(q('#screens-park')).to_contain_text('TV above')
    expect(q('#desktop-voice')).to_be_visible()
    if os.getenv('SCREENS_TEST_SHOTS'):
        tv.screenshot(path=str(Path(os.environ['SCREENS_TEST_SHOTS'])/'extended.png'))
        page.screenshot(path=str(Path(os.environ['SCREENS_TEST_SHOTS'])/'parked.png'))
    ask('Move this from the TV to the tablet')
    expect(q('#screens-prompt')).to_be_visible()
    assert not frames
    ask('Confirm sharing')
    assert frames[-1]['kind'] == 'radar'
    expect(q('#screens-park')).to_contain_text('Tablet right')
    expect(tv.locator('.sv-screen')).to_have_count(0)
    speak('Bring it back from the tablet')
    expect(q('#screens-park')).to_be_hidden()
    expect(q('.mr-board')).to_be_visible()
    assert 'clear' in commands
    ask('Put Market Radar on the Roku')
    q('[data-sc=share]').click()
    expect(tv.locator('.sv-screen')).to_be_visible()
    expect(q('.mr-board')).to_be_visible()
    ask('Show Market Radar on the right')
    ask('Confirm sharing')
    ask('Bring this back')
    expect(q('#screens-note')).to_contain_text('Which screen')
    speak('Clear the tablet')
    fail_move = True
    ask('Move this from the TV to the tablet')
    ask('Confirm sharing')
    expect(tv.locator('.sv-screen')).to_contain_text('Winter travel')
    expect(q('#screens-note')).to_contain_text('did not confirm')
    ask('Clear both screens')
    expect(tv.locator('.sv-screen')).to_have_count(0)
    ask('Disconnect all screens')
    expect(q('#screens-status')).to_be_hidden()
    assert not errors and not g['errors'] and not fixture['other'], (errors, g['errors'], fixture['other'])
    browser.close()
print('Laptop → TV → tablet → laptop via speech and text, privacy, loss and disconnect passed')
