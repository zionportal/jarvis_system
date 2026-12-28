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


def measurements():
    page.wait_for_function("""() => Array.from(document.querySelectorAll('.sv-ag-box')).every(box => {
      const rect=box.lastElementChild.getBoundingClientRect();
      const label=box.firstElementChild.getBoundingClientRect();
      return rect.width>0 && rect.height>0 && label.height>0 && label.bottom<=rect.top+.5 &&
        box.firstElementChild.textContent===
        Math.round(rect.width)+' × '+Math.round(rect.height)+' px';
    })""",timeout=2200)
    return page.locator('.sv-ag-box').evaluate_all("""all=>all.map(b=>[
      b.dataset.template,b.firstElementChild.textContent,b.offsetLeft,b.offsetTop])""")


def verify(variant):
    stage=page.locator('.sv-ag-stage')
    expect(stage).to_have_attribute('data-variant',variant)
    expect(page.locator('.sv-ag-sample')).to_have_text('Sample data')
    assert len(measurements())=={'month':2,'week':3,'tv':4,'zone':4}[variant]
    if variant=='zone':
        expect(stage.locator('.sv-ag-compact .sv-ag-start')).to_have_text(['3:45 PM','5:00 PM'])
        expect(stage.locator('.sv-ag-compact .sv-ag-line')).to_have_text(['Review the campaign','Record the podcast'])
    else:
        for title in ['Content planning','Review the campaign','Record the podcast']:
            expect(stage.get_by_text(title,exact=True)).to_be_visible()
    if variant in ('month','tv'):
        expect(stage.locator('.sv-ag-today')).to_have_text('28')
    elif variant=='week':
        expect(stage.locator('.sv-ag-weekday')).to_have_count(7)
    # Look for hidden text on the cards, with margins for subpixel font metrics.
    bad=page.evaluate("""() => [...document.querySelectorAll(
        '.sv-scroll,[class^="sv-ag-"]'
        )].filter(e=>e.clientWidth>0&&(e.scrollWidth>e.clientWidth+1||
          ((e.classList.contains('sv-scroll')||e.childElementCount||getComputedStyle(e).overflowY==='hidden')&&
           e.scrollHeight>e.clientHeight+1))).map(e=>e.className)""")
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
    verify('zone')
    stable=measurements()
    hold=page.locator('.sv-ag-compact').element_handle()
    slot=page.locator('.sv-ag-slot')
    modes=['month','list','feature','tasks']
    for mode in modes[1:]+modes[:1]:
        page.clock.fast_forward(12100)
        expect(slot.locator('.sv-ag-'+mode)).to_be_visible()
        assert hold.evaluate('n=>n.isConnected') and measurements()==stable
    page.locator('.sv-ag-play').tap()
    page.clock.fast_forward(25000)
    expect(slot.locator('.sv-ag-month')).to_be_visible()
    page.locator('.sv-ag-play').tap()
    page.clock.fast_forward(12100)
    expect(slot.locator('.sv-ag-list')).to_be_visible()
    for w,h in [(1280,800),(800,1280),(1024,600),(1920,1080),(800,480),(390,844)]:
        page.set_viewport_size({'width':w,'height':h})
        for i,design in enumerate(('month','week','tv')):
            page.locator('.sv-ag-tab').nth(i).tap()
            page.clock.fast_forward(20100)
            verify(design)
        page.locator('.sv-ag-tab').nth(3).tap()
        stable=measurements()
        for i,mode in enumerate(modes):
            page.locator('.sv-ag-mode').nth(i).tap()
            page.clock.fast_forward(20100)
            verify('zone')
            expect(slot.locator('.sv-ag-'+mode)).to_be_visible()
            if mode=='list':
                expect(slot.locator('.sv-ag-line')).to_have_text(['Edit the episode','Publish the article','Year in review'])
            assert stable==measurements()
    # The same templates can be composed with another date, zone and appointment.
    assert page.evaluate("""() => {
        const day=StudioScreenView.agendaCards({dateKey:'2028-02-29',zone:'Eastern',
          events:[{at:'11:30 AM',duration:30,name:'Studio prep'}]});
        return day.month().querySelector('.sv-ag-today').textContent==='29' &&
          day.week().querySelector('.sv-ag-today').textContent==='Tue29' &&
          day.compact().textContent.includes('11:30 AM') && day.next().textContent.includes('Studio prep') &&
          day.events().textContent.includes('Eastern') && !StudioScreenView.agendaCards({dateKey:'2027-02-29',events:[{}]});
    }""")
    # The Events sample has its own cycle and stays separate from Calendar Mix.
    events={"kind":"calendar","title":"Events","subtitle":"Sample data · Design review","sections":[{"title":"2:30 PM","subtitle":"30 min","lines":["Content planning"]},{"title":"3:45 PM","subtitle":"45 min","lines":["Review the campaign"]},{"title":"5:00 PM","subtitle":"30 min","lines":["Record the podcast"]}]}
    assert valid_frame(events)
    assert page.evaluate("f=>StudioScreenView.render(document.querySelector('#sample'),f,'tablet')",events)
    variants=('focus','timeline','stack','columns')
    tabs=page.locator('.sv-ag-tab')
    stage=page.locator('.sv-ag-stage')
    play=page.locator('.sv-ag-head .sv-ag-play')
    expect(tabs).to_have_text(['A · Focus','B · Agenda','C · Wide','D · Columns'])
    expect(play).to_have_text('Pause · 24s')
    expect(stage).to_have_attribute('data-variant','focus')
    page.clock.fast_forward(23000)
    expect(stage).to_have_attribute('data-variant','focus')
    page.clock.fast_forward(1100)
    for i,design in enumerate(('timeline','stack','columns','focus')):
        if i:
            page.clock.fast_forward(24100)
        expect(stage).to_have_attribute('data-variant',design)
        expect(tabs.nth((i+1)%4)).to_have_attribute('aria-pressed','true')
    play.tap()
    expect(play).to_have_text('Play · 24s')
    page.clock.fast_forward(75000)
    expect(stage).to_have_attribute('data-variant','focus')
    play.tap()
    page.clock.fast_forward(24100)
    expect(stage).to_have_attribute('data-variant','timeline')
    # Tapping even the selected design holds it until the user resumes.
    tabs.nth(1).tap()
    expect(play).to_have_text('Play · 24s')
    page.clock.fast_forward(50000)
    expect(stage).to_have_attribute('data-variant','timeline')
    play.tap()
    page.emulate_media(reduced_motion='reduce')
    expect(play).to_have_text('Play · 24s')
    page.clock.fast_forward(25000)
    expect(stage).to_have_attribute('data-variant','timeline')
    page.emulate_media(reduced_motion='no-preference')
    # A hidden review waits for a fresh full interval after returning.
    play.tap()
    page.evaluate("""() => {
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    page.clock.fast_forward(25100)
    expect(stage).to_have_attribute('data-variant','timeline')
    page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    page.clock.fast_forward(24100)
    expect(stage).to_have_attribute('data-variant','stack')
    for w,h in [(1280,800),(800,1280),(1024,600),(1920,1080),(800,480),(390,844),(360,740),(320,640)]:
        page.set_viewport_size(dict(width=w,height=h))
        for i,design in enumerate(variants):
            tabs.nth(i).tap()
            page.clock.fast_forward(25000)
            expect(stage).to_have_attribute('data-variant',design)
            expect(play).to_have_text('Play · 24s')
            expect(page.locator('.sv-ag-sample')).to_have_text('Sample data')
            assert len(measurements())==[2,1,3,3][i]
            assert not page.locator('.sv-ag-month,.sv-ag-week,.sv-ag-tile,.sv-ag-tasks').count()
            for title in ['Content planning','Review the campaign','Record the podcast']:
                expect(page.get_by_text(title,exact=True)).to_be_visible()
            if design=='columns':
                expect(stage.locator('.sv-ag-start')).to_have_text(['2:30 PM','3:45 PM','5:00 PM'])
                expect(stage.locator('.sv-ag-minutes')).to_have_text(['30','45','30'])
                expect(stage.locator('.sv-ag-note')).to_have_text([
                    'Ends 3:00 PM · Central','Ends 4:30 PM · Central','Ends 5:30 PM · Central'])
                assert stage.locator('.sv-ag-column').evaluate_all("""cards=>{
                    const rects=cards.map(n=>n.getBoundingClientRect());
                    return rects.length===3 && rects.every((r,i)=>Math.abs(r.width-rects[0].width)<1 &&
                        Math.abs(r.height-rects[0].height)<1 && r.top>=0 && r.bottom<=innerHeight &&
                        (!i || r.top>=rects[i-1].bottom || r.left>=rects[i-1].right));
                }""")
            bad=page.evaluate("""()=>[...document.querySelectorAll(
              '.sv-scroll,.sv-ag-box,.sv-ag-compact,.sv-ag-feature,.sv-ag-list,.sv-ag-event,.sv-ag-stage,'+
              '.sv-ag-column,.sv-ag-dial,.sv-ag-details,.sv-ag-head,.sv-ag-name,.sv-ag-tabs,.sv-ag-tab,.sv-ag-play'
            )].filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>n.className)""")
            assert not bad,(w,h,design,bad)
    # Hold a reference so removal alone cannot mask a timer running on a detached panel.
    detached=stage.element_handle()
    play.tap()
    page.evaluate("StudioScreenView.clear(document.querySelector('#sample'))")
    page.clock.fast_forward(25100)
    assert detached.evaluate("n=>!n.isConnected && n.dataset.variant==='columns'")
    page.evaluate("window.laptop=StudioScreenView.eventsPreview(); document.querySelector('#sample').append(laptop.panel)")
    expect(stage).to_have_attribute('data-variant','focus')
    page.clock.fast_forward(24100)
    expect(stage).to_have_attribute('data-variant','timeline')
    page.evaluate('laptop.stop()')
    page.clock.fast_forward(24100)
    expect(stage).to_have_attribute('data-variant','timeline')
    page.evaluate('laptop.panel.remove()')
    # A late Home join must land on C with 21 seconds left. A local hold
    # stops only that screen. Play rejoins the room at D without a restart.
    page.set_viewport_size(dict(width=1280,height=800))
    for surface in ('laptop','tablet'):
        if surface=='laptop':
            page.evaluate("""()=>{
                const frame=document.createElement('section');
                frame.className='sv-screen rd-review';
                frame.style.gridTemplate='100%/minmax(0,1fr)';
                window.laptop=StudioScreenView.eventsPreview([0,51000]);
                frame.append(laptop.panel);
                document.querySelector('#sample').append(frame);
            }""")
        else:
            page.evaluate("f=>StudioScreenView.render(document.querySelector('#sample'),f,'tablet')",dict(events,reviewClock=[0,51000]))
        page.clock.run_for(150)
        expect(stage).to_have_attribute('data-variant','stack')
        measure="StudioScreenView.reviewGeometry(document.querySelector('#sample'))"
        info=page.evaluate(measure)
        assert info and info[:4]==[2,1,1280,800] and 19500<=info[4]<=21000 and len(info)==17,info
        page.locator('.sv-ag-tab').first.tap()
        page.clock.fast_forward(24600)
        page.clock.run_for(80)
        expect(stage).to_have_attribute('data-variant','focus')
        assert page.evaluate(measure)[:5]==[0,0,1280,800,0]
        play.tap()
        page.clock.run_for(150)
        expect(stage).to_have_attribute('data-variant','columns')
        page.clock.fast_forward(21100)
        expect(stage).to_have_attribute('data-variant','focus')
        page.evaluate('laptop.stop(); laptop.panel.parentElement.remove()' if surface=='laptop' else "StudioScreenView.clear(document.querySelector('#sample'))")
        assert page.evaluate(measure) is None
    page.emulate_media(reduced_motion='reduce')
    page.evaluate("f=>StudioScreenView.render(document.querySelector('#sample'),f,'tablet')",events)
    expect(play).to_have_text('Play · 24s')
    page.clock.fast_forward(25100)
    expect(stage).to_have_attribute('data-variant','focus')
    play.tap()
    page.clock.fast_forward(25100)
    expect(stage).to_have_attribute('data-variant','timeline')
    # A separate synthetic, tablet-only comparison keeps the shared A-D clock intact.
    sizes=dict(events,subtitle="Sample data · Agenda sizes")
    assert valid_frame(sizes)
    render="([frame,zone])=>StudioScreenView.render(document.querySelector('#sample'),frame,zone)"
    assert page.evaluate(render,[sizes,"tablet"])
    expect(play).to_have_text('Play · 24s')
    page.clock.fast_forward(24600)
    expect(stage).to_have_attribute('data-variant','agenda-right')
    page.emulate_media(reduced_motion='no-preference')
    play.tap()
    for mode in ('left','full','right'):
        page.clock.fast_forward(24100)
        expect(stage).to_have_attribute('data-variant','agenda-'+mode)
        assert page.evaluate(measure) is None
    for w,h in [(1280,800),(800,1280),(1024,600),(800,480),(800,800),(390,844)]:
        page.set_viewport_size(dict(width=w,height=h))
        stacked=w<=720 or w/h<=1.1
        expect(tabs).to_have_text(['Agenda below','Agenda above','Full width'] if stacked
                                  else ['Agenda right','Agenda left','Full width'])
        for i,mode in enumerate(('right','left','full')):
            tabs.nth(i).tap()
            page.clock.fast_forward(25100)
            expect(play).to_have_text('Play · 24s')
            expect(stage).to_have_attribute('data-variant','agenda-'+mode)
            boxes=measurements()
            assert [b[0] for b in boxes]==[['next','events'],['events','next'],['events']][i]
            rows=stage.locator('.sv-ag-event')
            expect(rows.first).to_have_attribute('aria-current','step')
            expect(rows.locator('.sv-ag-start')).to_have_text([r['title'] for r in sizes['sections']])
            expect(rows.locator('.sv-ag-line')).to_have_text([r['lines'][0] for r in sizes['sections']])
            expect(rows.locator('.sv-ag-duration')).to_have_text([r['subtitle'] for r in sizes['sections']])
            listing=stage.locator('.sv-ag-list').bounding_box()
            if i<2:
                feature=stage.locator('.sv-ag-feature').bounding_box()
                if not stacked:
                    assert abs(feature['width']-2*listing['width'])<2
                    assert (feature['x']<listing['x'])==(i==0)
                else:
                    assert (feature['y']<listing['y'])==(i==0)
            else:
                assert abs(listing['width']-stage.bounding_box()['width'])<2
            bad=page.evaluate("""()=>[...document.querySelectorAll(
              '.sv-scroll,.sv-ag-box,.sv-ag-event,.sv-ag-list,.sv-ag-feature,.sv-ag-head,.sv-ag-tabs,.sv-ag-play'
            )].filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>n.className)""")
            assert not bad,(w,h,mode,bad)
    for frame,zone in [(sizes,'tv'),(dict(sizes,title='Events & Calendar'),'tablet'),
                       (dict(sizes,sections=sizes['sections'][:2]),'tablet')]:
        assert page.evaluate(render,[frame,zone])
        expect(page.locator('.sv-ag-panel')).to_have_count(0)
    page.emulate_media(reduced_motion='reduce')
    # Return to the comparison fixture's phone viewport for its existing checks.
    page.set_viewport_size(dict(width=390,height=844))
    events['sections'][0]['title']='10:30 AM'
    page.evaluate("f=>StudioScreenView.render(document.querySelector('#sample'),f,'tablet')",events)
    expect(page.locator('.sv-ag-panel')).to_have_count(0)
    # A real calendar and any TV frame must keep the normal generic reader.
    for target,data in [('tablet',dict(fixture,subtitle='Today')),('tv',fixture)]:
        assert page.evaluate("([data,zone])=>StudioScreenView.render(document.querySelector('#sample'),data,zone)",[data,target])
        expect(page.locator('.sv-ag-panel')).to_have_count(0)
        expect(page.locator('.sv-card')).to_have_count(2)
    page.emulate_media(reduced_motion='reduce')
    page.evaluate("StudioScreenView.render(document.querySelector('#sample'),sample,'tablet')")
    page.clock.fast_forward(20100)
    verify('month')
    page.locator('.sv-ag-tab').nth(3).tap()
    page.clock.fast_forward(25000)
    expect(slot.locator('.sv-ag-month')).to_be_visible()
    page.locator('.sv-ag-play').tap()
    page.evaluate("StudioScreenView.clear(document.querySelector('#sample'))")
    page.clock.fast_forward(70000)
    expect(page.locator('#sample')).to_be_empty()
    assert not errors,errors
    browser.close()
    print('Events and Calendar layouts, measured cards, fixed neighbors, rotation, touch, reduced motion, fallback and cleanup passed.')
