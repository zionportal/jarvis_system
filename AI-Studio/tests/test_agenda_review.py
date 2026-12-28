"""Run the sample through the real tablet reader with no device or account access."""
import json
from pathlib import Path
import sys
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'bridge'))
from screen_pair import valid_frame

url='https://studio.test/'
preview='docs/general-screens/agenda.html'
assets={preview,'docs/general-screens/agenda.js','screen-view.js','screen-view.css'}
errors=[]


def intercept(route):
    key=route.request.url.removeprefix(url)
    if key in assets and route.request.method=='GET':
        return route.fulfill(path=root/key)
    errors.append('Unexpected network request')
    return route.abort()


def verify(variant):
    stage=page.locator('.sv-ag-stage')
    expect(stage).to_have_attribute('data-variant',variant)
    expect(page.locator('.sv-ag-sample')).to_have_text('Sample data')
    for title in ['Content planning','Review the campaign','Record the podcast']:
        expect(stage.get_by_text(title,exact=True)).to_be_visible()
    if variant!='week':
        expect(stage.locator('.sv-ag-today')).to_have_text('28')
    else:
        expect(stage.locator('.sv-ag-weekday')).to_have_count(7)
    # Look for hidden text on the cards, with margins for subpixel font metrics.
    bad=page.evaluate("""() => [...document.querySelectorAll(
        '.sv-scroll,.sv-ag-list,.sv-ag-month,.sv-ag-bottom,.sv-ag-feature,.sv-ag-event,.sv-ag-stage,.sv-ag-week'
        )].filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1).map(e=>e.className)""")
    assert not bad,(page.viewport_size,variant,bad)


with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(has_touch=True,viewport=dict(width=1280,height=800),reduced_motion="no-preference")
    page.route('**/*',intercept)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.clock.install()
    page.goto(url+preview)
    fixture=json.loads(page.locator('#example').text_content())
    assert valid_frame(fixture)
    verify('month')
    page.clock.fast_forward(20100)
    verify('week')
    page.clock.fast_forward(20100)
    verify('tv')
    page.clock.fast_forward(20100)
    verify('month')
    for w,h in [(1280,800),(800,1280),(1024,600),(1920,1080),(800,480),(390,844)]:
        page.set_viewport_size({'width':w,'height':h})
        for i,design in enumerate(('month','week','tv')):
            page.locator('.sv-ag-tab').nth(i).tap()
            page.clock.fast_forward(20100)
            verify(design)
    # A real calendar and any TV frame must keep the normal generic reader.
    for target,data in [('tablet',dict(fixture,subtitle='Today')),('tv',fixture)]:
        assert page.evaluate("([data,zone])=>StudioScreenView.render(document.querySelector('#sample'),data,zone)",[data,target])
        expect(page.locator('.sv-ag-panel')).to_have_count(0)
        expect(page.locator('.sv-card')).to_have_count(2)
    page.emulate_media(reduced_motion='reduce')
    page.evaluate("StudioScreenView.render(document.querySelector('#sample'),sample,'tablet')")
    page.clock.fast_forward(20100)
    verify('month')
    page.evaluate("StudioScreenView.clear(document.querySelector('#sample'))")
    page.clock.fast_forward(70000)
    expect(page.locator('#sample')).to_be_empty()
    assert not errors,errors
    browser.close()
    print('Events and Calendar preview, 18 layouts, rotation, touch, reduced motion, fallback and cleanup passed.')
