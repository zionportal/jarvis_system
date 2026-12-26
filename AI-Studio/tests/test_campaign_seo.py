"""Campaign SEO baseline UI: synthetic data and mocked workspace calls only."""
import copy
import re
from pathlib import Path

# Reuse the existing Cabinet/Campaign request fixtures without running their suite.
fixture = Path(__file__).with_name('test_campaign_ui.py')
source = fixture.read_text(encoding='utf-8').split('\nwith sync_playwright() as pw:', 1)[0]
g = {'__file__': str(fixture)}
exec(compile(source, str(fixture), 'exec'), g)
f = g['f']
expect, sync_playwright = g['expect'], g['sync_playwright']


def keyword(term, rank):
    return dict(term=term, ranks=[dict(day='2026-12-20', position=rank)],
                angles=[dict(question='What could readers learn?', note='', assets={})])


g['campaign']['data']['keywords'] = [keyword('lighthouse guide', 12),
                                    keyword('coastal photos', 8),
                                    keyword('beach signs', 19)]
targets = g['campaign']['data']['keywords'] + [
    {**keyword(f'long beach walk near the coastal city {i}', 1), 'ranks': []} for i in range(4, 21)]
pages = [dict(url=f'https://example.test/harbor-{i}/', title=f'Guide {i}',
              h1=['Home', '', 'Coastal guide', 'East beach', 'South lighthouse'][i],
              marketMentioned=True) for i in range(5)]
info = dict(site='https://example.test/', status='access-required', checkedAt='2026-12-01',
            start='2026-11-01', end='2026-11-28', pages=pages,
            matches=[dict(term=t['term'], url=pages[i % 5]['url']) for i, t in enumerate(targets)])
state = {'mode': 'empty', 'requests': []}
baseline = dict(property='https://example.test/', start='2026-11-01', end='2026-11-28',
                source='search-console', rows=[
                    dict(term='LIGHTHOUSE GUIDE', clicks=0, impressions=0, ctr=0.0, position=0.0),
                    dict(term='coastal photos', clicks=4, impressions=32, ctr=0.125, position=6.5),
                    dict(term='beach signs unrelated', clicks=99, impressions=100, ctr=0.99, position=1.0),
                ])


def handle(route):
    request = route.request
    if request.url.split('?')[0] == f['site'] + 'api/workspace':
        body = request.post_data_json
        if body.get('action') == 'campaign-baseline':
            assert body == {'action': 'campaign-baseline', 'folderId': 'demo', 'id': 'campaign-fixture'}
            state['requests'].append(copy.deepcopy(body))
            if state['mode'] == 'error':
                return route.fulfill(status=503, json={'error': 'Baseline fixture unavailable'})
            if state['mode'] in ('access', 'unsafe'):
                evidence = copy.deepcopy(info)
                if state['mode'] == 'unsafe':
                    evidence['matches'][0]['url'] = 'https://untrusted.test/'
                    evidence['matches'][1]['url'] = 'javascript:alert(1)'
                return route.fulfill(json={'baseline': None, 'info': evidence})
            return route.fulfill(json={'baseline': copy.deepcopy(baseline) if state['mode'] == 'reported' else None})
    return g['handle'](route)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1280, 'height': 720}, reduced_motion='reduce')
    page.set_default_timeout(20000)
    expect.set_options(timeout=12000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', handle)
    q = page.locator
    f['q'], f['page'] = q, page
    navigate = f['navigate']

    def speak(text):
        f['speech'] = text
        f['speak'](text)

    def open_project():
        page.goto(f['site'], wait_until='networkidle')
        q('[data-page="cabinet"]').click()
        q('.cb-desk .cb-file').click()
        expect(q('.cp-surface.cb-book')).to_be_visible()

    def seo():
        dialog = q('dialog.cp-dialog.cp-seo[open]')
        expect(dialog).to_be_visible()
        return dialog

    # A missing report is not a row of zero measurements.
    open_project()
    navigate('Show SEO baseline')
    d = seo()
    expect(d).to_contain_text(re.compile(r'no.*baseline|no.*report|not.*available', re.I))
    assert not d.locator('.seo-status.is-reported').count()
    navigate('Cancel')
    expect(d).to_have_count(0)

    state['mode'] = 'access'
    g['campaign']['data']['keywords'] = targets
    open_project()
    navigate('Show SEO intelligence')
    d = seo()
    expect(d.locator('.seo-source')).to_have_text('Access needed')
    expect(d.locator('.seo-stat strong')).to_have_text(['20 / 20', '5', '5 / 5', '2'])
    expect(d.locator('.seo-page-link')).to_have_count(20)
    expect(d.locator('.seo-page-link').first).to_have_attribute('rel', 'noopener noreferrer')
    expect(d.locator('.seo-row')).to_have_count(20)
    expect(d.locator('.seo-number')).to_have_count(0)
    expect(d.locator('.seo-row').first).to_contain_text('Pending')
    expect(d).to_contain_text('2026-11-01')
    expect(d).to_contain_text('2026-11-28')
    speak('Review H one')
    expect(d.locator('.seo-row')).to_have_count(8)
    expect(d.locator('.seo-row').nth(1)).to_contain_text('No H1 found')
    navigate('Show pending keywords')
    expect(d.locator('.seo-row')).to_have_count(20)
    for w, h in ((390, 844), (320, 640), (1366, 768)):
        page.set_viewport_size({'width': w, 'height': h})
        assert d.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
        assert d.locator('.seo-table-wrap').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    state['mode'] = 'unsafe'
    d.locator('button[data-cp="seoRefresh"]').click()
    expect(d.locator('.seo-page-link')).to_have_count(18)
    state['mode'] = 'reported'
    speak('Refresh SEO baseline')
    expect(d.locator('.seo-source')).to_contain_text('Search Console')
    expect(d.locator('.seo-status.is-reported')).to_have_count(2)
    navigate('Cancel')
    expect(d).to_have_count(0)
    page.set_viewport_size({'width': 1280, 'height': 720})
    g['campaign']['data']['keywords'] = targets[:3]

    state['mode'] = 'reported'
    open_project()
    # The folder button opens the same baseline as the spoken/text command.
    q('.cp-surface [data-cp="showSeoBaseline"]').click()
    d = seo()
    expect(d.locator('.seo-source')).to_contain_text(re.compile(r'search.console', re.I))
    expect(d).to_contain_text('2026-11-01')
    expect(d).to_contain_text('2026-11-28')
    rows = d.locator('.seo-row[data-cp="seoSelect"]')
    expect(rows).to_have_count(3)
    for index in range(3):
        expect(rows.nth(index)).to_have_attribute('type', 'button')
        expect(rows.nth(index)).to_have_attribute('data-index', str(index))
    zero, reported, missing = rows.nth(0), rows.nth(1), rows.nth(2)
    expect(zero.locator('.seo-status')).to_have_class(re.compile(r'is-reported'))
    expect(zero).to_contain_text('0')
    expect(reported.locator('.seo-status')).to_have_class(re.compile(r'is-reported'))
    expect(reported).to_contain_text('32')
    expect(reported).to_contain_text('12.5%')
    expect(missing.locator('.seo-status')).to_have_class(re.compile(r'is-missing'))
    expect(missing).to_contain_text('—')
    expect(missing).not_to_contain_text('99')  # Similar title must not match the tracked term.
    expect(zero).to_contain_text('12')  # Manual rank stays distinct from reported zero.
    expect(reported).to_contain_text('8')

    navigate('Show missing keywords')
    expect(d.locator('.seo-row')).to_have_count(1)
    expect(d.locator('.seo-row')).to_contain_text('beach signs')
    speak('Show reported keywords')
    expect(d.locator('.seo-row')).to_have_count(2)
    navigate('Show all keywords')
    expect(d.locator('.seo-row')).to_have_count(3)
    navigate('Select keyword two')
    expect(d).to_have_count(0)
    navigate('Explode')
    expect(q('.cp-board .tracking .key.sel')).to_contain_text('coastal photos')

    # Board access and controls remain usable at desktop and phone sizes.
    for width, height in ((1280, 720), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        speak('Show SEO baseline')
        d = seo()
        assert d.evaluate('el => { const r=el.getBoundingClientRect(); return r.left>=-1 && r.top>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1; }')
        row = d.locator('.seo-row[data-index="1"]')
        row.scroll_into_view_if_needed()
        expect(row).to_be_visible()
        row.click()
        expect(d).to_have_count(0)
        expect(q('.cp-board .tracking .key.sel')).to_contain_text('coastal photos')
    page.set_viewport_size({'width': 1280, 'height': 720})

    # A failed baseline is surfaced and is not represented as empty metrics.
    state['mode'] = 'error'
    open_project()
    navigate('Show SEO baseline')
    d = seo()
    expect(d.locator('.seo-error')).to_contain_text('Baseline fixture unavailable')
    expect(d).to_contain_text(re.compile('baseline unavailable', re.I))
    assert not d.locator('.seo-status.is-reported').count()
    navigate('Cancel')
    expect(d).to_have_count(0)

    assert len(state['requests']) >= 3
    assert not any(call['action'] == 'campaign-save' for call in g['campaign_calls'])
    assert not errors, errors
    assert not f['other'], f['other']
    assert not g['network_attempts'], g['network_attempts']
    browser.close()
    print('PASS synthetic SEO baseline, filters, selection, no report and error states')
