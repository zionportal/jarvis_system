"""AI BOX to Samsung Home with a real local broker and invented saved work."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from pathlib import Path
import secrets

import test_campaign_screens as desk
from test_tablet_roundtrip import ASSETS, VIEWER_STATE

expect, env, site = desk.expect, desk.env, desk.site
broker, call = env['broker'], env['call']
broker.ack = 6
viewer, grant, ticket = secrets.token_hex(32), 'synthetic-reader', 'synthetic-device'
polls, sends, receipts = [], [], []
video = dict(desk.assets['video'], status='draft', day='', body='Private script')
for word in desk.keywords[:2]:
    word['angles'][0]['assets'] = dict(video=deepcopy(video))
desk.keywords[1]['angles'].append(dict(question='Private second angle', note='', assets={}))


def receiver(route):
    req = route.request
    path = req.url.removeprefix(site)
    if req.method == 'GET' and path in ASSETS - {'screen-links.js'}:
        return route.fulfill(path=desk.f['root']/path)
    assert path == 'api/display' and req.method == 'POST'
    assert not {'cookie', 'authorization', 'referer'}.intersection(req.all_headers())
    data = req.post_data_json
    if data['op'] == 'available':
        assert req.headers['x-ava-home'] == '1' and data['zone'] == 'tablet'
        reply = call('hello', zone='tablet', viewer=viewer, device=env['devices']['tablet'],
                     until=env['until'], temporary=False)
        if reply['state'] == 'connect':
            assert data.get('ticket') == ticket
            reply['access'] = grant
        return route.fulfill(json=dict(reply, ticket=ticket))
    assert data.pop('access') == grant
    reply = call(**data, zone='tablet', viewer=viewer)
    if data['op'] == 'leave':
        return route.fulfill(status=204)
    assert data['op'] == 'listen'
    if not data['after']:
        assert reply == dict(state='ready', revision=2)
        return route.fulfill(json=reply)
    # The reader's next actual listen is the receipt. Hold its idle response
    # until the next desktop update, as a long-running display request would.
    assert reply == dict(state='idle', revision=data['after']) and not polls
    polls.append(route)
    if sends:
        host, sender, envelope = sends.pop()
        assert sender.result() == dict(state='ok', revision=data['after'])
        receipts.append(envelope)
        host.fulfill(json=dict(ok=True))


def controller(route):
    if route.request.url == site+'api/workspace':
        data = route.request.post_data_json
        action = data.pop('action')
        if action == 'campaign-save':
            assert data['id'] == desk.campaign['id'] and data['revision'] == 1
            desk.campaign.update(data=data['data'], revision=2)
            return route.fulfill(json=dict(campaign=desk.campaign))
        if action == 'screen-pair' and data['op'] in ('show', 'clear'):
            assert data['zone'] == 'tablet' and len(polls) == 1 and not sends
            poll = polls.pop()
            after = poll.request.post_data_json['after']
            if data['op'] == 'show':
                assert data['reviewed'] is (after == 2)
            sender = pool.submit(call, **data)
            with broker.changed:
                assert broker.changed.wait_for(lambda: broker.rows['tablet']['revision'] == after+1, 3)
            envelope = call('listen', zone='tablet', viewer=viewer, after=after)
            assert envelope['state'] == data['op'] and envelope['revision'] == after+1
            sends.append((route, sender, envelope))
            return poll.fulfill(json=envelope)
    return desk.handle(route)


with desk.f['sync_playwright']() as pw, ThreadPoolExecutor(1) as pool:
    browser, laptop = desk.desktop(pw, controller)
    tablet = browser.new_page(viewport=dict(width=1280, height=800), is_mobile=True, has_touch=True,
                              reduced_motion='reduce', service_workers='block')
    tablet.set_default_timeout(7000)
    tablet.on('pageerror', lambda err: desk.errors.append(str(err)))
    tablet.route('**/*', receiver)
    tablet.clock.install()
    tablet.goto(site+'screen.html')
    q, ask, screen = laptop.locator, desk.f['navigate'], tablet.locator('#screen')
    expect(tablet.locator('#instruction')).to_contain_text('Compare')
    laptop.evaluate('StudioScreenLinks.survey()')
    q('[data-light=tablet]').click()
    expect(q('.sc-phrase')).to_have_text(tablet.locator('#heading').inner_text())
    q('[data-sc=match]').click()
    expect(q('[data-zone=tablet] .sc-state')).to_have_text('Connecting')
    tablet.clock.fast_forward(20100)
    expect(q('[data-light=tablet]')).to_have_attribute('data-state', 'ready', timeout=7000)
    q('[data-sc=close]').click()
    expect(screen).to_be_empty()
    assert tablet.evaluate(VIEWER_STATE) == 2 and not receipts

    def plan(revision, term, sections):
        laptop.wait_for_function("""n => {
            const link = StudioScreenLinks.get('tablet');
            return link.version === n && !link.sending;
        }""", arg=revision-2)
        assert receipts[-1] == dict(state='show', revision=revision, page=0,
            frame=dict(kind='campaign', title=desk.project, subtitle=desk.campaign['title']+' · '+term,
                       sections=sections))
        assert tablet.evaluate(VIEWER_STATE) == 1
        expect(screen.locator('.sv-plan[data-zone=tablet]')).to_be_visible()
        expect(screen.locator('.sv-plan-term')).to_have_text(term)
        expect(screen.locator('.sv-coast')).to_be_visible()
        expect(screen.locator('.sv-card, button, input, textarea, a')).to_have_count(0)
        expect(tablet.locator('.sidebar, #desktop-voice, #direction, #screens-prompt')).to_have_count(0)
        assert 'Private' not in screen.inner_text()

    draft = [dict(title='Next up', subtitle='0 of 1 saved item ready for review',
                  lines=['Short video', 'Draft · Unscheduled'])]
    ask('Ava, expand '+desk.project)
    plan(3, desk.terms[0], draft)
    expect(screen.locator('.sv-plan-task')).to_have_text('Short video')
    expect(screen.locator('.sv-plan-count')).to_have_text('0 of 1 ready')
    expect(screen.locator('.sv-plan-status')).to_have_text('Draft')
    expect(screen).to_contain_text('Unscheduled')
    for width, height in [(1280,800), (800,1280), (1024,600)]:
        tablet.set_viewport_size(dict(width=width, height=height))
        for selector in ('.sv-plan-task', '.sv-plan-count', '.sv-plan-status'):
            expect(screen.locator(selector)).to_be_in_viewport(ratio=.99)
        if desk.shots:
            tablet.screenshot(path=str(Path(desk.shots)/f'campaign-home-{width}x{height}.png'))
    ask('Next keyword')
    plan(4, desk.terms[1], draft)
    expect(screen).not_to_contain_text(desk.terms[0])
    ask('Next angle')
    plan(5, desk.terms[1], [dict(title='Content plan', lines=['No saved deliverables for this angle.',
        'Choose a format on the laptop to plan the first item.'])])
    expect(screen).to_contain_text('No saved deliverables')
    expect(screen).not_to_contain_text('Short video')
    expect(screen.locator('[role=progressbar]')).to_have_count(0)
    ask('Previous angle')
    plan(6, desk.terms[1], draft)
    ask('Open video')
    ask('Edit script')
    ask('Set status to ready')
    assert len(receipts) == 4 and desk.campaign['revision'] == 1
    ask('Save changes')
    plan(7, desk.terms[1], [dict(title='Content plan', lines=['1 of 1 saved item ready for review']),
                           dict(title='Saved work', lines=['Short video · Ready · Unscheduled'])])
    expect(screen.locator('.sv-plan-count')).to_have_text('1 of 1 ready')
    expect(screen).to_contain_text('Short video')
    assert desk.campaign['revision'] == 2
    ask('Gather from all screens')
    expect(screen).to_be_empty()
    assert tablet.evaluate(VIEWER_STATE) == 2 and receipts[-1] == dict(state='clear', revision=8)
    assert broker.rows['tablet']['receipt'] == 8 and 'frame' not in broker.rows['tablet']
    assert not sends and not desk.errors and not desk.f['other'], (desk.errors, desk.f['other'])
    browser.close()
print('Samsung Home campaign, keyword, empty angle, saved status and clear receipts passed.')
