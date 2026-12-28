"""All 35 cards, placement, isolated drafts and on-demand readings in an offline Studio."""
import test_campaign_screens as desk

requests = []


def route(r):
    if r.request.url.split('?')[0] == desk.site+'api/workspace':
        body = r.request.post_data_json
        assert 'my private' not in str(body)
        if body['action'] == 'day-context':
            requests.append(body['action'])
            return r.fulfill(json={'weather': {'title': 'Local · Today', 'detail': 'Forecast fixture'},
                                   'local': [{'title': 'A <b>literal</b> headline'}], 'world': []})
    return desk.handle(r)


def run(pw):
    browser, page = desk.desktop(pw, route)
    q, expect = page.locator, desk.expect
    page.set_default_timeout(5500)
    dialog = q('#rd-dialog')
    choose = q('#rd-set')
    card = lambda name: q('#rd-grid [data-rest-card="'+name+'"]')
    expect(q('#resting-desktop')).to_be_hidden()
    q('#resting-show').click()
    expect(card('calendar')).to_be_visible()
    assert not requests
    assert page.evaluate('window.studioCanOpenCampaign()')

    def geometry():
        return page.evaluate("""()=>{
          const L=StudioRestingLayout, el=document.querySelector('#rd-grid'), grid=el.getBoundingClientRect();
          const gap=parseFloat(getComputedStyle(el).columnGap), pitch=(grid.width+gap)/12;
          const boxes=[...el.children].map(n=>[n.dataset.restCard,n.getBoundingClientRect()]);
          return boxes.length>0 && boxes.every(([id,a],i)=>{
            const [w,h]=L.shapeOf(id);
            return Math.abs(w*pitch-a.width-gap)<1 && Math.abs(h*pitch-a.height-gap)<1 &&
              a.left>=grid.left-1 && a.top>=grid.top-1 && a.right<=grid.right+1 && a.bottom<=grid.bottom+1 &&
              boxes.slice(i+1).every(([,b])=>a.left>=b.right || b.left>=a.right || a.top>=b.bottom || b.top>=a.bottom)
          })
        }""")

    for name in ['briefing', 'studio', 'travel', 'personal', 'business', 'everyday']:
        choose.select_option(name)
        assert geometry(), name
    assert not requests
    # Use the picker, including a switch to a different layout, for every footprint.
    entries = page.evaluate('Object.keys(StudioRestingLayout.boxes)')
    assert len(entries) == 35
    for i, key in enumerate(entries):
        q('#rd-cards').click()
        listing = q('.rd-library .rd-entry')
        expect(listing).to_have_count(35)
        listing.nth(i).click()
        if dialog.is_visible():
            q('.rd-places .rd-entry').first.click()
        expect(card(key)).to_be_visible()
        assert geometry(), key
    assert not requests and not desk.receipts
    choose.select_option('everyday')
    q('#rd-cards').click()
    q('#rd-dialog .rd-reset').click()
    expect(card('clock')).to_be_visible()

    # The layout follows the pointer and keyboard, including after a reload.
    q('#rd-move').click()
    assert not page.evaluate('window.studioCanOpenCampaign()')
    card('clock').press('ArrowDown')
    assert card('clock').evaluate("e=>e.style.gridRowStart")== '3'
    card('clock').drag_to(card('scripture'))
    expect(dialog).to_be_hidden()
    assert card('clock').evaluate("e=>e.style.gridRowStart")== '1'
    card('clock').press('ArrowDown')
    q('#rd-move').click()
    page.reload(wait_until='networkidle')
    expect(q('#resting-desktop')).to_be_hidden()
    q('#resting-show').click()
    expect(card('clock')).to_be_visible()
    assert card('clock').evaluate("e=>e.style.gridRowStart")== '3'
    assert geometry()
    assert not page.evaluate("""studioResting.command('Move clock to the top left on the TV')""")
    assert page.evaluate("""studioResting.command('Replace the tasks with reminders')""")
    expect(card('reminders')).to_be_visible()

    card('weather').click()
    expect(card('weather')).to_contain_text('Forecast fixture')
    choose.select_option('briefing')
    expect(card('news')).to_contain_text('<b>literal</b>')
    assert not card('news').locator('b').count()
    assert requests == ['day-context']
    choose.select_option('everyday')
    for name in ('notes','reminders'):
        card(name).click()
        q('#rd-dialog .rd-input').fill('my private '+name)
        q('#rd-dialog .rd-button').click()
        if name=='reminders':
            q('#rd-dialog input[type=checkbox]').check()
            expect(card(name)).to_contain_text('0 left')
            page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()
        # Native close is dispatched after the dialog becomes invisible.
        expect(dialog).to_be_empty()
    expect(card('notes')).to_contain_text('my private notes')
    expect(card('reminders')).to_be_focused()
    assert not page.evaluate('studioWorkIsIdle()')
    assert page.evaluate('studioCanOpenCampaign()')
    assert 'my private' not in page.evaluate('JSON.stringify([localStorage,sessionStorage])')
    assert not desk.errors, desk.errors
    # Local storage is untrusted, even when it contains valid JSON.
    page.evaluate("""()=>{
      const data=JSON.parse(localStorage.getItem('ava.resting.v1'));
      data.layouts.everyday[0]=['__proto__',-1,1000];
      localStorage.setItem('ava.resting.v1',JSON.stringify(data));
    }""")
    page.reload(wait_until='networkidle')
    expect(q('#resting-desktop')).to_be_hidden()
    q('#resting-show').click()
    expect(card('tasks')).to_be_visible()
    assert geometry() and 'my private' not in page.content()
    assert not desk.f['writes'] and not desk.errors and not desk.receipts
    browser.close()


if __name__ == '__main__':
    with desk.f['sync_playwright']() as pw:
        run(pw)
    print('All resting card choices, square cells, editing, isolation and restoration passed.')
