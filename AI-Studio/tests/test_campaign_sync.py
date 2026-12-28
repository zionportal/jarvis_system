"""One explicit expansion, a real in-process broker and two synthetic receivers."""
from copy import deepcopy
import json

import test_campaign_screens as desk

f, expect, campaign, terms = desk.f, desk.expect, desk.campaign, desk.terms
other = dict(f['folder'], id='second', title='Mountain Report')
second = deepcopy(campaign)
second['data']['keywords'][1]['term'] = 'Private mountain keyword'
shows, saves, approved, reports = [], [], {}, []
hold_report = True


def same_campaign(zone, previous, frame):
    def matches(view):
        if not view or view['kind'] != 'campaign' or view['title'] != desk.project:
            return False
        if zone == 'tv':
            return view['subtitle'] == campaign['title'] and len(view['sections']) == 6
        return view['subtitle'].startswith(campaign['title']+' · ')

    return (desk.env['broker'].rows[zone] is approved.get(zone)
            and matches(previous) and matches(frame))


def route(r):
    if r.request.url == desk.site+'api/workspace':
        data = r.request.post_data_json
        action = data['action']
        if action == 'screen-pair' and data['op'] == 'show':
            zone, frame = data['zone'], data['frame']
            if data['reviewed']:
                approved[zone] = desk.env['broker'].rows[zone]
            shows.append((zone, data['reviewed'], frame))
        if action == 'cabinet-list':
            return r.fulfill(json=dict(folders=[f['folder'], other]))
        if action == 'campaign-briefing' and hold_report:
            return reports.append(r)
        if data.get('folderId') == other['id']:
            if action == 'cabinet-open':
                return r.fulfill(json=dict(items=[]))
            if action == 'campaign-list':
                return r.fulfill(json=dict(campaigns=[second]))
        if action == 'campaign-save':
            assert data['folderId'] == 'demo' and data['id'] == campaign['id']
            assert data['revision'] == campaign['revision']
            saves.append(data)
            # First reply echoes the proposal without advancing its saved revision.
            result = dict(campaign, data=data['data'])
            if len(saves) == 2:
                campaign.update(result, revision=campaign['revision']+1)
                result = campaign
            return r.fulfill(json=dict(campaign=result))
    return desk.handle(r, approved_refresh=same_campaign)


with f['sync_playwright']() as pw:
    browser, page = desk.desktop(pw, route)
    q, ask = page.locator, f['navigate']
    prompt, note = q('#screens-prompt'), q('#screens-note')
    following = q('#screen-lights [data-following]')
    topic = q('.cp-board .studioTopic')
    for zone in ('tv', 'tablet'):
        desk.connect(page, zone)

    def voice(text, *, editor=''):
        if desk.mic:
            desk.mic.say(page, text, editor=editor)
        else:
            f['speak'](text)

    def submit(text):
        # Start the command without waiting for a held response.
        q('#desktop-options').click()
        q('#desktop-question').fill(text)
        q('#desktop-question').press('Enter')

    def expand():
        before = len(shows)
        ask('Ava, expand '+desk.project+' across all screens')
        expect(note).to_contain_text('TV and Tablet')
        expect(prompt).to_be_hidden()
        expect(q('body.sc-production')).to_have_count(1)
        expect(following).to_have_count(2)
        assert len(shows) == before+2 and all(reviewed for _, reviewed, _ in shows[before:])

    def updated(index, before, ready=False):
        expect(topic).to_have_text(terms[index])
        page.wait_for_function("""([term, status]) => {
          const tv = StudioScreenLinks.get('tv'), tablet = StudioScreenLinks.get('tablet');
          return !tv.sending && !tablet.sending && tv.frame?.sections[0].title===term &&
            tv.frame.sections[5].lines[0]===status && tablet.frame?.subtitle.endsWith(' · '+term);
        }""", arg=[terms[index], 'Article · '+('Ready' if ready else 'Planned')])
        expect(prompt).to_be_hidden()
        assert len(shows) == before+2 and not any(reviewed for _, reviewed, _ in shows[before:])
        latest = dict(desk.receipts)
        tv, tablet = latest['tv'], latest['tablet']
        assert tv['sections'][0]['title'] == terms[index] and tablet['subtitle'].endswith(' · '+terms[index])
        assert tv['sections'][0]['lines'][0] == '#'+str(index+4)
        # The native dashboard validates the selected phrase against the first watch row.
        assert tv['sections'][1]['lines'][0] == f'#{index+4} · {terms[index]}'
        assert tv['sections'][4]['lines'] == tablet['sections'][0]['lines']
        assert tablet['sections'][0]['subtitle'].startswith(('2' if ready else '1')+' of 3 ')

    # Both were Ready when asked. A new link in the same TV position while
    # the project loads cannot inherit the old link's approval.
    with page.expect_request(lambda r: r.url == desk.site+'api/workspace' and
                             r.post_data_json['action'] == 'campaign-briefing'):
        submit('Ava, expand '+desk.project+' across all screens')
    expect(q('.cp-board')).to_be_visible()
    with page.expect_response(lambda r: r.url == desk.site+'api/workspace' and
                              r.request.post_data_json.get('op') == 'stop'):
        page.evaluate("StudioScreenLinks.disconnect('tv')")
    idle_tv = desk.env['returning_tv']()
    page.evaluate('StudioScreenLinks.survey()')
    page.evaluate("StudioScreenLinks.reconnect('tv')")
    expect(q('[data-light=tv]')).to_have_attribute('data-state','ready', timeout=7000)
    assert desk.env['broker'].rows['tv'] is idle_tv and idle_tv['host']
    assert len(reports) == 1 and not shows and not desk.receipts
    hold_report = False
    reports.pop().fulfill(json=dict(baseline=None, info=None))
    expect(q('[data-light=tablet][data-following]')).to_have_count(1)
    expect(prompt).to_be_hidden()
    assert [(z, reviewed) for z, reviewed, _ in shows] == [('tablet', True)]
    assert 'frame' not in desk.env['broker'].rows['tv']
    ask('Gather from all screens')
    expect(note).to_contain_text('gathered')
    assert desk.receipts[-1] == ('tablet', None)
    expand()
    for send, command, index in [(voice, 'Next keyword', 1), (ask, 'Previous keyword', 0),
                                 (voice, 'Previous keyword', 3), (ask, 'Next keyword', 0),
                                 (ask, 'Next keyword', 1), (ask, 'Next keyword', 2),
                                 (voice, 'Select keyword two', 1), (ask, 'Next keyword', 2),
                                 (ask, 'Select keyword two', 1)]:
        before = len(shows)
        send(command)
        updated(index, before)
        expect(q('body.sc-production')).to_have_count(1)

    before = len(shows)
    ask('Edit script')
    ask('Set headline to Private headline')
    ask('Set script to Private editorial copy')
    voice('Set status to ready', editor='draft')
    expect(q('dialog.cp-dialog[open] select[name=status]')).to_have_value('ready')
    ask('Save changes')
    expect(q('dialog.cp-dialog[open]')).to_contain_text('verify this save')
    page.wait_for_timeout(600)
    assert len(saves) == 1 and len(shows) == before
    voice('Save changes', editor='draft')
    updated(1, before, ready=True)
    assert len(saves) == 2 and campaign['revision'] == 2
    assert dict(desk.receipts[-2:])['tablet']['sections'][0]['lines'][0] == 'Voice-over'

    def tv_received(index):
        page.wait_for_function("term => StudioScreenLinks.get('tv').frame.sections[0].title===term",
                               arg=terms[index])
        assert len(desk.held) == 1

    def release_tablet():
        desk.hold_tablet = False
        desk.env['route'](desk.held.pop(), approved_refresh=same_campaign)

    # The TV advances independently while the tablet still owes a receipt.
    # Only the last rapid selection should reach each, with no replay on TV.
    ask('Show me the full board')
    desk.hold_tablet = True
    ask('Select keyword three')
    tv_received(2)
    before = len(shows)
    page.evaluate("""() => {
      for (const i of [0, 2, 0, 3]) document.querySelectorAll('.tracking .key')[i].click();
    }""")
    tv_received(3)
    assert [zone for zone, _, _ in shows[before:]] == ['tv']
    release_tablet()
    updated(3, before)
    ask('Select keyword four')
    page.wait_for_timeout(600)
    assert [zone for zone, _, _ in shows[before:]] == ['tv', 'tablet']

    # Gather while a real show is in flight. A late receipt cannot resurrect it.
    desk.hold_tablet = True
    ask('Select keyword one')
    tv_received(0)
    before, count = len(shows), len(desk.receipts)
    submit('Gather from all screens')
    expect(following).to_have_count(0)
    page.wait_for_function("!StudioScreenLinks.get('tv').frame")
    assert desk.held and desk.receipts[-1] == ('tv', None)
    release_tablet()
    expect(note).to_contain_text('gathered')
    assert [(zone, bool(frame)) for zone, frame in desk.receipts[count:]] == [
        ('tv', False), ('tablet', True), ('tablet', False)]
    ask('Next keyword')
    expect(topic).to_have_text(terms[1])
    page.wait_for_timeout(600)
    assert len(shows) == before

    expand()
    ask('Disconnect the TV')
    expect(q('body.sc-production')).to_have_count(0)
    expect(q('[data-light=tv][data-following]')).to_have_count(0)
    ask('Gather from all screens')
    expect(note).to_contain_text('gathered')
    expect(following).to_have_count(0)
    # Only the remembered tablet is Ready. Its grant cannot include a later TV.
    before = len(shows)
    ask('Ava, expand')
    expect(prompt).to_be_hidden()
    expect(q('[data-light=tablet][data-following]')).to_have_count(1)
    expect(q('body.sc-production')).to_have_count(0)
    ask('Next keyword')
    expect(topic).to_have_text(terms[2])
    page.wait_for_function("term => StudioScreenLinks.get('tablet').frame?.subtitle.endsWith(' · '+term)",
                           arg=terms[2])
    assert [(z, reviewed) for z, reviewed, _ in shows[before:]] == [('tablet', True), ('tablet', False)]
    idle_tv = desk.env['returning_tv']()
    page.evaluate('StudioScreenLinks.survey()')
    q('[data-light=tv]').click()
    q('[data-sc=reconnect]').click()
    expect(q('[data-zone=tv] .sc-state')).to_have_text('Connecting')
    expect(q('[data-light=tv]')).to_have_attribute('data-state','ready', timeout=7000)
    assert desk.env['broker'].rows['tv'] is idle_tv and idle_tv['host']
    q('[data-sc=close]').click()
    expect(q('[data-light=tv][data-following]')).to_have_count(0)
    ask('Next keyword')
    expect(topic).to_have_text(terms[3])
    page.wait_for_function("term => StudioScreenLinks.get('tablet').frame?.subtitle.endsWith(' · '+term)",
                           arg=terms[3])
    assert [z for z, _, _ in shows[before:]] == ['tablet']*3
    assert 'frame' not in desk.env['broker'].rows['tv']
    ask('Ava, stop syncing')
    expect(note).to_contain_text('gathered')
    expect(following).to_have_count(0)
    assert desk.receipts[-1] == ('tablet', None)

    # A separately approved TV copy survives leaving the original project.
    expand()
    for forbidden in ('Private', 'https:', 'Lighthouse.pdf', 'Where should the journey begin?', other['title']):
        assert forbidden not in json.dumps(shows), forbidden
    ask('Show this on the TV')
    expect(note).to_contain_text('Campaign on TV')
    expect(prompt).to_be_hidden()
    expect(q('[data-light=tv][data-following]')).to_have_count(0)
    replacement = desk.receipts[-1]
    assert replacement[0] == 'tv' and replacement[1]
    before, count = len(shows), len(desk.receipts)
    ask('Open project '+other['title'])
    expect(q('.cb-path h1')).to_have_text(other['title'])
    expect(following).to_have_count(0)
    ask('Open campaign tracker')
    expect(q('.trackerCard')).to_be_visible()
    ask('Explode')
    ask('Select keyword two')
    expect(topic).to_have_text(second['data']['keywords'][1]['term'])
    page.wait_for_timeout(600)
    assert len(shows) == before and desk.receipts[count:] == [('tablet',None)]
    assert desk.env['broker'].rows['tv']['frame'] == replacement[1]

    # A separate command may stop an expansion before the project finishes
    # opening. Releasing its delayed report must not send or clear a view.
    hold_report = True
    count = len(desk.receipts)
    with page.expect_request(lambda r: r.url == desk.site+'api/workspace' and
                             r.post_data_json['action'] == 'campaign-briefing'):
        page.evaluate("""text => {
            window.pendingExpansion = studioScreens.run(StudioScreenIntent.parse(text));
        }""", 'Ava, expand '+desk.project+' across all screens')
    expect(q('.cb-path h1')).to_have_text(desk.project)
    ask('Ava, stop syncing')
    expect(note).to_contain_text('stopped')
    assert len(reports) == 1
    reports.pop().fulfill(json=dict(baseline=None, info=None))
    page.evaluate('window.pendingExpansion')
    expect(prompt).to_be_hidden()
    expect(following).to_have_count(0)
    assert len(shows) == before and len(desk.receipts) == count
    assert not desk.errors and not f['writes'] and not f['other'], (desk.errors, f['other'])
    browser.close()
print('Live campaign updates, verified saves, coalescing, in-flight Gather and approval boundaries passed.')
