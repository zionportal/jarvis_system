"""Offline desktop through Studio's session, workspace, relay tickets and real memory broker."""
import json
from pathlib import Path
import re
import subprocess
from unittest.mock import patch

import test_campaign_screens as desk
from test_desk_events import jupiter, SAMPLE

root = Path(__file__).resolve().parents[1]
broker, expect = desk.env['broker'], desk.expect
calls, deliveries = [], []
scenario = 'normal'


def exchange(data):
    node.stdin.write(json.dumps(data) + '\n')
    node.stdin.flush()
    return json.loads(node.stdout.readline())


def route(route):
    req = route.request
    if req.url != desk.site+'api/workspace':
        if req.url.startswith(desk.site) and req.method == 'GET':
            return desk.f['handle'](route)
        return route.abort()
    body = req.post_data_json
    ack = body.get('events') not in (None, 'ready')
    if ack:
        calls.append(body['events'])
    row = exchange(dict(body=body, agent=req.headers['user-agent'], away=False))
    if 'ticket' in row:
        service, account, query = jupiter.authorize(row['ticket'], bytes([37])*32)
        assert service == 'screen-pair' and account == 'local'
        if ack:
            assert json.loads(query)['events'] == body['events']
            deliveries.append(body['events'])
        drop = ack and len(calls) == 1 and scenario in ('interrupted', 'navigation')
        result = {'error':'Transport interrupted'} if drop else jupiter.dispatch(service, account, query, {})
        row = exchange(result)
    assert row['code'] in (200, 503), (body.get('op'), row['code'])
    return route.fulfill(status=row['code'], json=row['value'])


def check(pw):
    global scenario
    browser, page = desk.desktop(pw, route=route)
    try:
        page.emulate_media(reduced_motion='no-preference')
        page.set_viewport_size({'width': 1350, 'height': 825})
        desktop = (root/'electron'/'desktop.cjs').read_text(encoding='utf-8')
        page.add_style_tag(content=re.search(r"const desktopLayout = '([^']+)';", desktop)[1])
        for zone in ('tv', 'tablet'):
            desk.connect(page, zone)
        failed = []
        for scenario in ('normal', 'same-page', 'hidden-range', 'during-paint', 'interrupted', 'navigation'):
            calls.clear()
            deliveries.clear()
            page.evaluate('StudioScreenLinks.survey()')
            assert broker.events('status')['state'] == 'ready', broker.events('status')
            assert broker.events('preview')['state'] == 'requested'
            page.evaluate("""mode=>{
                const mo=new MutationObserver(()=>{
                  if(!document.querySelector('.rd-review'))return;
                  mo.disconnect();
                  if(mode==='same-page')window.dispatchEvent(new CustomEvent('workspace-page',{detail:'overview'}));
                  if(mode==='hidden-range')document.querySelector('#scrub').dispatchEvent(new Event('input',{bubbles:true}));
                  if(mode==='during-paint')StudioScreenLinks.survey();
                });
                mo.observe(document.body,{childList:true,subtree:true});
            }""", scenario)
            page.evaluate('StudioScreenLinks.survey()')
            panel = page.locator('.rd-review')
            expect(panel).to_be_visible()
            page.evaluate('() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
            page.wait_for_timeout(250)
            first = broker.events('status')
            if scenario == 'navigation':
                # A real click returning to the same page invalidates the pending retry.
                assert len(deliveries)==1 and not first['laptop']
                page.locator('button.nav[data-page=overview]').click(timeout=1800)
            page.evaluate('StudioScreenLinks.survey()')
            outcome = broker.events('status')
            print(scenario,first['state'],'->',outcome['state'],'laptop',outcome['laptop'],'signed',len(deliveries),flush=True)
            if scenario == 'navigation':
                assert len(deliveries)==1 and outcome==dict(state='expired',laptop=False,tv=False,tablet=False)
            elif not outcome['laptop']:
                failed.append(scenario)
            else:
                assert len(set(calls))==1
                assert len(deliveries)==(2 if scenario=='interrupted' else 1)
                for z in ('tv', 'tablet'):
                    row = broker.rows[z]
                    data = dict(zone=z, viewer=desk.env['viewers'][z])
                    result = desk.env['call']('listen', **data, after=row['receipt'])
                    assert result['state']=='show' and result['frame']==SAMPLE
                    desk.env['call']('listen', **data, after=row['revision'])
                assert broker.events('status') == dict(state='showing', laptop=True,tv=True,tablet=True)
                with broker.changed:
                    for z in ('tv', 'tablet'):
                        row = broker.rows[z]
                        broker._blank(row)
                        desk.env['call']('listen',zone=z,viewer=desk.env['viewers'][z],after=row['revision'])
            if panel.count():
                page.keyboard.press('Escape')
            expect(panel).to_have_count(0)
        assert not desk.errors, desk.errors
        assert not failed, failed
    finally:
        browser.close()


with subprocess.Popen(['node', str(root/'tests'/'events_workspace.cjs')], stdin=subprocess.PIPE,
                      stdout=subprocess.PIPE, text=True, encoding='utf8') as node, \
        patch.object(jupiter, 'screens', broker), desk.f['sync_playwright']() as pw:
    check(pw)
