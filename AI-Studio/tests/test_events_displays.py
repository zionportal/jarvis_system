"""Events-only design review. Real local broker, signed-in fixture and simulated Home screens."""
import os
from pathlib import Path

import test_campaign_screens as desk

broker=desk.env['broker']
expect=desk.expect

with desk.f["sync_playwright"]() as pw:
    browser, page=desk.desktop(pw)
    q=page.locator
    try:
        expect(q('#resting-desktop')).to_be_hidden()
        expect(q('#ava-greeting')).to_be_visible()
        desk.connect(page,'tv')
        desk.connect(page,'tablet')
        page.evaluate('StudioScreenLinks.survey()')
        assert broker.events('status')['state']=='ready'
        # A draft takes precedence over an in-flight review.
        assert broker.events('preview')['state']=='requested'
        q('#desktop-options').click()
        q('#desktop-question').fill('Do not replace my work')
        page.evaluate('StudioScreenLinks.survey()')
        assert not q('.rd-review').count()
        assert not any('frame' in row for row in broker.rows.values())
        q('#desktop-question').fill('')
        q('#desktop-options').click()
        page.evaluate('StudioScreenLinks.survey()')
        assert broker.events('status')['state']=='ready'
        assert broker.events('preview')['state']=='requested'
        page.evaluate('StudioScreenLinks.survey()')
        panel=q('.rd-review')
        expect(panel).to_be_visible()
        expect(panel.locator('.sv-ag-sample')).to_have_text('Sample data')
        expect(panel.locator('.sv-ag-stage')).to_have_attribute('data-variant','stack')
        assert not page.evaluate('studioWorkIsIdle()||studioCanOpenCampaign()')
        for _ in range(60):
            if broker.events('status')['laptop']:
                break
            page.wait_for_timeout(50)
        assert broker.events('status')['laptop'],broker.events('status')
        for zone in ('tv','tablet'):
            row=broker.rows[zone]
            assert row['revision']>row['receipt']
            frame=desk.env['call']('listen',zone=zone,viewer=desk.env['viewers'][zone],after=row['receipt'])
            assert frame['state']=='show' and frame['frame']=={"kind":"calendar","title":"Events","subtitle":"Sample data · Design review","sections":[{"title":"2:30 PM","subtitle":"30 min","lines":["Content planning"]},{"title":"3:45 PM","subtitle":"45 min","lines":["Review the campaign"]},{"title":"5:00 PM","subtitle":"30 min","lines":["Record the podcast"]}]}
            desk.env['call']('listen',zone=zone,viewer=desk.env['viewers'][zone],after=row['revision'])
        assert broker.events('status')==dict(state='showing',tv=True,tablet=True,laptop=True)
        page.evaluate('StudioScreenLinks.survey()')
        assert q('.rd-review').count()==1
        for w,h in [(1376,770),(1280,720),(1024,640),(1920,1080)]:
            page.set_viewport_size(dict(width=w,height=h))
            for i in [2,0,1]:
                panel.locator('.sv-ag-tab').nth(i).click()
                page.mouse.move(w-3,h-3)
                page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))')
                for text in ['2:30 PM','3:45 PM','5:00 PM','Review the campaign','Record the podcast','Content planning']:
                    expect(panel.get_by_text(text,exact=True)).to_be_visible()
                assert not panel.locator('.sv-ag-month,.sv-ag-week,.sv-ag-tile,.sv-ag-tasks').count()
                assert panel.evaluate("""r=>[...r.querySelectorAll('.sv-ag-box')].every(b=>{
                  const a=b.lastElementChild.getBoundingClientRect();
                  return b.firstChild.textContent===Math.round(a.width)+' × '+Math.round(a.height)+' px'
                     && a.bottom<=innerHeight-82 && a.left>=104;
                })""")
                desk.f['fits']('.sidebar','#desktop-voice','#desktop-options','.rd-review-close')
                if os.getenv('AVA_EVENT_SHOTS') and w in (1376,1024):
                    page.screenshot(path=str(Path(os.getenv('AVA_EVENT_SHOTS'))/f'laptop-{w}-{i}.png'))
                bad=panel.evaluate("""r=>[r,...r.querySelectorAll('.sv-ag-compact,.sv-ag-feature,.sv-ag-event,.sv-ag-list,.sv-ag-stage,.sv-ag-box')]
                  .filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>n.className)""")
                assert not bad,(w,h,i,bad)
        page.keyboard.press('Escape')
        expect(panel).to_have_count(0)
        expect(q('#resting-desktop')).to_be_hidden()
        expect(q('#resting-show')).to_be_visible()
        assert not desk.receipts and not desk.f['writes'] and not desk.errors
    finally:
        browser.close()
print('Events review passed. Idle launch, busy rejection, paint, three receipts, laptop layouts, close and default dial.')
