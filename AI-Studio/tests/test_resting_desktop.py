"""Offline laptop home, using the real command router and synthetic speech."""
import re

import test_campaign_screens as desk

f, expect = desk.f, desk.expect


def run(pw):
    browser, page = desk.desktop(pw)
    q = page.locator
    home = q('#resting-desktop')
    clock = home.locator('[data-rest-card="clock"]')
    dock = ('[data-page=overview]', '[data-page=cabinet]', '[data-page=studio]',
            '[data-light=laptop]', '#desktop-voice', '#desktop-options')

    def check_home():
        expect(home).to_be_visible()
        expect(clock).to_be_visible()
        f['fits'](*dock)
        # Every card must fit without covering another card or a command control.
        assert home.evaluate("""el => {
          const boxes = (root, selector) => [...root.querySelectorAll(selector)]
            .filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect());
          const cards = boxes(el, '[data-rest-card]');
          const controls = boxes(document, '.sidebar, #desktop-voice, #desktop-options, #direction');
          return cards.every(a => a.width && a.height && a.left >= -1 && a.top >= -1 &&
            a.right <= innerWidth + 1 && a.bottom <= innerHeight + 1 &&
            [...cards, ...controls].every(b => a === b || a.right <= b.left + 1 ||
              b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1));
        }"""), page.viewport_size

    def check_corner(right, bottom):
        expect(clock).to_be_visible()
        box = clock.bounding_box()
        size = page.viewport_size
        assert (box['x'] + box['width'] / 2 > size['width'] / 2) == right, box
        assert (box['y'] + box['height'] / 2 > size['height'] / 2) == bottom, box

    def check_privacy():
        text = home.inner_text()
        for private in (desk.project, desk.campaign['title'], *desk.terms, 'Private note'):
            assert private not in text, private
        # This fixture supplies no traffic, finance, ranking or inbox statistics.
        assert not re.search(r'\$\s*\d|#\d+|\d[\d,.]*\s*(?:%|unread\b|visitors\b|views\b)', text, re.I), text

    expect(home).to_be_hidden()
    expect(q('#ava-greeting')).to_be_visible()
    expect(q('#resting-show')).to_be_visible()
    page.evaluate("""localStorage.setItem('ava.resting.v1',JSON.stringify({hidden:false,current:'everyday'}))""")
    page.reload(wait_until='networkidle')
    expect(home).to_be_hidden()
    q('#resting-show').click()
    check_home()
    check_privacy()
    for width, height in ((1280, 720), (1024, 640), (1376, 770)):
        page.set_viewport_size(dict(width=width, height=height))
        page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
        check_home()

    for dispatch in (f['navigate'], f['speak']):
        before = desk.requests.count('jupiter-dictate')
        dispatch('Hide resting displays')
        expect(home).to_be_hidden()
        f['fits'](*dock)
        dispatch('Show resting displays')
        check_home()
        # Exercise an actual move even when the default clock is already top left.
        dispatch('Move the clock to the bottom right')
        f['ready_for_command']()
        check_corner(True, True)
        dispatch('Move the clock to the top left')
        f['ready_for_command']()
        check_corner(False, False)
        check_home()
        assert desk.requests.count('jupiter-dictate') - before == (4 if dispatch == f['speak'] else 0)
    assert set(desk.requests) <= {'restore', 'session', 'jupiter-dictate'}, desk.requests

    q('[data-page=cabinet]').click()
    expect(q('.cb-desk .cb-file')).to_be_visible()
    expect(home).to_be_hidden()
    q('.cb-desk .cb-file').click()
    expect(q('#cabinet-page').get_by_role('heading', name=desk.project)).to_be_visible()
    expect(home).to_be_hidden()
    q('[data-page=overview]').click()
    expect(home).to_be_hidden()
    q('#resting-show').click()
    check_home()
    check_privacy()
    q('[data-page=studio]').click()
    expect(q('#studio-page')).to_be_visible()
    expect(home).to_be_hidden()
    q('#audio-close').click()
    expect(home).to_be_hidden()
    q('#resting-show').click()
    check_home()

    # Exercise both an in-place sign-out and a cold signed-out start.
    q('[data-page=account]').click()
    expect(q('#account-logout')).to_be_visible()
    f['signed'] = False
    q('#account-logout').click()
    expect(q('#account-signed-out')).to_be_visible()
    q('[data-page=overview]').click()
    expect(home).to_be_hidden()
    page.reload(wait_until='networkidle')
    assert page.evaluate('studioSession.signedIn') is False
    expect(home).to_be_hidden()
    expect(clock).to_be_hidden()
    assert not desk.errors and not f['writes'] and not desk.receipts, (desk.errors, f['writes'])
    browser.close()


if __name__ == '__main__':
    with f['sync_playwright']() as pw:
        run(pw)
    print('Resting desktop, laptop dock, text and speech commands, project and audio isolation passed.')
