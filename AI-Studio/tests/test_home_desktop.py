"""Offline AI BOX desk and real broker. Receivers use synthetic identities."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import secrets
import sys
import time

fixture = Path(__file__).with_name('test_radar_ui.py')
g = {'__file__': str(fixture)}
exec(compile(fixture.read_text(encoding='utf-8').split('\nwith f["sync_playwright"]()', 1)[0],
             str(fixture), 'exec'), g)
f, site, expect = g['f'], g['site'], g['expect']
if site != 'https://studio.test/':
    raise ValueError('Use the intercepted local fixture.')
sys.path.insert(0, str(fixture.resolve().parents[1] / 'bridge'))
from screen_pair import Invitations

mic = None
if '--local-voice' in sys.argv:
    from display_voice import DisplayVoice
    mic = DisplayVoice(site)
broker = Invitations(wait=.01, ack=1)
owner = secrets.token_hex(32)
devices = {zone: secrets.token_hex(32) for zone in ('tv', 'tablet')}
viewers, errors, sent, receipts = {}, [], [], []
until = int(time.time()) + 600


def call(op, **msg):
    return broker.handle(json.dumps(dict(op=op, **msg)), site.rstrip('/'))


def arrive(zone, temporary=False):
    viewer = secrets.token_hex(32)
    reply = call('hello', zone=zone, device=devices[zone], viewer=viewer, until=until, temporary=temporary)
    if reply['state'] == 'connect':
        first = call('listen', zone=zone, viewer=viewer, after=0)
        assert first == {'state': 'ready', 'revision': 2}
        if not broker.rows[zone]['host']:
            # Jupiter has accepted the reader, but the desk cannot attach
            # until the reader acknowledges its fresh blank screen.
            assert call('presence', owner=owner, hosts={})['home'][zone] == {'saved': True}
        viewers[zone] = viewer
        assert call('listen', zone=zone, viewer=viewer, after=2)['state'] == 'idle'
    return reply


def returning_tv():
    previous = viewers['tv']
    assert arrive('tv')['state'] == 'connect'
    row = broker.rows['tv']
    assert not row['host'] and 'frame' not in row and row['viewer'] != previous
    assert call('listen', zone='tv', viewer=previous, after=0)['state'] == 'closed'
    return row


def route(r, *, approved_refresh=None):
    if r.request.url == site + 'api/workspace':
        data = r.request.post_data_json
        if data['action'] == 'jupiter-dictate' and mic:
            return mic.dictate(r, data)
        if data.pop('action') == 'screen-pair':
            op, zone = data['op'], data.get('zone')
            if op in ('presence', 'forget', 'remember', 'resume'):
                data['owner'] = owner
            if op in ('remember', 'resume'):
                data['host'] = secrets.token_hex(16)
            if op in ('show','clear'):
                assert zone in viewers
                if op == 'show' and not data['reviewed']:
                    assert approved_refresh and approved_refresh(zone, broker.rows[zone].get('frame'), data['frame'])
                before = broker.rows[zone]['revision']
                with ThreadPoolExecutor(1) as pool:
                    sender = pool.submit(call, **data)
                    with broker.changed:
                        assert broker.changed.wait_for(lambda: broker.rows[zone]['revision'] == before+1, 1)
                    reply = call('listen', zone=zone, viewer=viewers[zone], after=before)
                    assert reply['state'] == op
                    if op == 'show':
                        sent.append(reply['frame']['kind'])
                    call('listen', zone=zone, viewer=viewers[zone], after=before+1)
                    result = sender.result()
                    receipts.append((zone, reply.get('frame')))
            else:
                result = call(**data)
            if result.pop('state') != 'ok':
                return r.fulfill(status=410, json={'error':'Connection changed.'})
            if op in ('remember', 'resume'):
                result = {'host':data['host']}
            return r.fulfill(json=result or {'ok':True})
    return g['route'](r)


with f['sync_playwright']() as p:
    browser = p.chromium.launch(args=['--use-fake-device-for-media-stream'] if mic else [])
    ctx = browser.new_context(viewport={'width':1376,'height':770}, reduced_motion='reduce',
                              user_agent='Mozilla/5.0 AI-BOX/1.0.4 Electron/42.0.0')
    ctx.route('**/*', route)
    page = ctx.new_page()
    page.set_default_timeout(8000)
    page.on('pageerror', lambda _: errors.append('script error'))
    q, ask = page.locator, f['navigate']
    f.update(page=page, q=q)
    page.goto(site, wait_until='networkidle')

    def voice(text):
        if mic:
            mic.say(page, text)
        else:
            f['speak'](text)

    def refresh():
        page.evaluate('StudioScreenLinks.survey()')

    def ready(zone):
        expect(q('[data-light='+zone+']')).to_have_attribute('data-state','ready',timeout=6500)
        assert page.evaluate('z=>{const l=StudioScreenLinks.get(z);return l.home && !l.frame && !l.allow}',zone)

    first = arrive('tv')
    refresh()
    ask("What's connected?")
    expect(q('#screens-note')).to_contain_text('Remember the TV')
    assert first['phrase'] not in q('#screens-note').inner_text()
    assert not broker.rows
    ask('Remember my TV')
    expect(q('#screens-prompt h2')).to_have_text(first['phrase'])
    ask('Confirm sharing')
    assert not broker.rows
    voice('Remember the TV')
    expect(q('#screens-prompt h2')).to_have_text(first['phrase'])
    voice('Words match')
    expect(q('#screens-note')).to_contain_text('Connecting TV')
    assert arrive('tv')['state'] == 'connect'
    ready('tv')
    assert not sent
    q('[data-radar]').click()
    expect(q('.mr-signal h4')).to_have_text('Winter travel')
    ask("What's connected?")
    assert not sent
    # A remembered display starts blank. A deliberate Move is its own approval.
    ask('Move this up')
    expect(q('#screens-park')).to_be_visible()
    expect(q('#screens-prompt')).to_be_hidden()
    assert sent == ['radar']
    with page.expect_response(lambda r: r.url == site+'api/workspace' and
                              r.request.post_data_json.get('op') == 'stop'):
        ask('Disconnect the TV')
    expect(q('#screens-park')).to_be_hidden()
    idle_tv = returning_tv()
    refresh()
    assert page.evaluate("StudioScreenLinks.isPaused('tv') && !StudioScreenLinks.get('tv') && !!StudioScreenLinks.home('tv')?.tag")
    assert not idle_tv['host'] and sent == ['radar']
    q('[data-light=tv]').click()
    expect(q('[data-sc=reconnect]')).to_be_visible()
    q('[data-sc=close]').click()

    # A new laptop session attaches to the same blank Jupiter reader.
    # No second TV arrival, code, or restored radar view.
    with page.expect_request(lambda r: r.url == site+'api/workspace' and
                             r.post_data_json.get('op') == 'resume' and r.post_data_json['zone'] == 'tv'):
        page.reload(wait_until='networkidle')
    ready('tv')
    assert broker.rows['tv'] is idle_tv and idle_tv['host'] and 'frame' not in idle_tv and sent == ['radar']
    other = arrive('tablet')
    refresh()
    q('[data-light=tablet]').click()
    expect(q('.sc-phrase')).to_have_text(other['phrase'])
    expect(q('#screens-details')).to_contain_text('No code needed')
    f['fits']('[data-sc=match]', '[data-sc=pair]')
    q('[data-sc=match]').click()
    expect(q('[data-zone=tablet] .sc-state')).to_have_text('Connecting')
    assert arrive('tablet')['state'] == 'connect'
    ready('tablet')
    expect(q('[data-sc=forget]')).to_be_visible()
    assert not q('.sc-phrase,.sc-number,#screens-details canvas').count()
    if os.getenv('SCREENS_TEST_SHOTS'):
        page.mouse.move(0,0)
        page.screenshot(path=str(Path(os.environ['SCREENS_TEST_SHOTS'])/'remembered.png'),animations='disabled')
    q('[data-sc=close]').click()
    ask('Forget the TV')
    expect(q('#screens-prompt h2')).to_have_text('Forget TV?')
    ask('Cancel connection')
    assert set(broker.saved) == {'tv','tablet'}
    ask('Forget the TV')
    ask('Confirm forget')
    assert set(broker.saved) == set(broker.rows) == {'tablet'}
    assert arrive('tv', temporary=True)['state'] == 'match'
    refresh()
    assert 'tv' not in broker.rows and sent == ['radar']
    # A one-visit Home connection is Ready but has no remembered grant.
    q('[data-light=tv]').click()
    expect(q('[data-sc=match]')).to_contain_text('Connect once')
    q('[data-sc=match]').click()
    expect(q('[data-zone=tv] .sc-state')).to_have_text('Connecting')
    assert arrive('tv', temporary=True)['state'] == 'connect'
    ready('tv')
    q('[data-sc=close]').click()
    q('[data-radar]').click()
    expect(q('.mr-signal h4')).to_have_text('Winter travel')
    ask('Show this on the TV')
    expect(q('#screens-prompt')).to_be_visible()
    ask('Cancel sharing')
    expect(q('#screens-prompt')).to_be_hidden()
    assert 'tv' not in broker.saved and 'frame' not in broker.rows['tv'] and sent == ['radar']
    assert not errors
    ctx.close()
    browser.close()
print('One-time match, blank automatic return, deliberate disconnect, sharing and revoke passed.')
