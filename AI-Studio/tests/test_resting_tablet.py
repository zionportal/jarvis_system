"""Offline Samsung Home lifecycle using the installed viewer's asset list and status probe."""
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from test_tablet_roundtrip import ASSETS, ORIGIN, VIEWER_STATE

ROOT = Path(__file__).resolve().parents[1]
URL = ORIGIN + "/screen.html"
WEBVIEW = ("Mozilla/5.0 (Linux; Android 13; SM-T000 Build/TEST; wv) AppleWebKit/537.36 "
           "(KHTML, like Gecko) Version/4.0 Chrome/134.0.0.0 Safari/537.36")
TICKET, ACCESS = "SavedFixtureTicket", "FixtureGrant"
FRAME = dict(kind="day", title="Private fixture", subtitle="",
             sections=[dict(title="Today", lines=["A shared snapshot"])])


def intercept(route):
    request = route.request
    path = request.url.removeprefix(ORIGIN + "/")
    if request.method == "GET" and path in ASSETS - {"screen-links.js"}:
        return route.fulfill(path=ROOT / path)
    if request.method != "POST" or path != "api/display":
        errors.append("unexpected request " + path)
        return route.abort()
    assert not {"authorization", "referer", "cookie"}.intersection(request.all_headers())
    op = request.post_data_json["op"]
    if op == "leave":
        assert request.post_data_json == dict(op="leave", access=ACCESS)
        return route.fulfill(status=204)
    pending.append(route)


def take(op, **fields):
    deadline = time.monotonic() + 4
    while not pending and time.monotonic() < deadline:
        page.wait_for_timeout(10)
    assert pending, (op, errors)
    route = pending.pop(0)
    assert route.request.post_data_json == dict(op=op, **fields), route.request.post_data_json
    return route


def listen(after):
    return take("listen", after=after, access=ACCESS)


def quiet(route, after, ms=13000, release="a"):
    page.clock.fast_forward(ms)
    route.fulfill(json=dict(state="idle", revision=after), headers={"X-AVA-Release": release*24})
    return listen(after)


def fresh(mode="home"):
    global page
    assert not pending and not errors, errors
    page = browser.new_page(service_workers="block", has_touch=True, is_mobile=True,
                            viewport=dict(width=1280, height=800), reduced_motion="reduce",
                            user_agent=WEBVIEW.replace("; wv", "") if mode == "browser" else WEBVIEW)
    page.set_default_timeout(4000)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script("""window.violations=[];
        addEventListener('securitypolicyviolation', e=>violations.push(e.violatedDirective));""")
    page.route("**/*", intercept)
    page.clock.install()
    temporary = dict(temporary=True) if mode == "temporary" else {}
    if temporary:
        page.add_init_script("Object.defineProperty(window,'indexedDB',{get(){throw Error('blocked')}})")
    page.goto(URL)
    hint = take("available", zone="tablet", **temporary)
    if mode != "first":
        hint.fulfill(json=dict(state="match", phrase="Azure River Willow", ticket=TICKET))
        expect(page.locator("#heading")).to_have_text("Azure River Willow")
        if mode == "returning":
            # Complete the queued IndexedDB write, then prove a cold launch reads the ticket.
            page.evaluate("""() => new Promise((resolve, reject) => {
              const open=indexedDB.open('ava-display-home',1);
              open.onsuccess=()=>{
                const db=open.result;
                const read=db.transaction('home').objectStore('home').get('ticket');
                read.onsuccess=()=>{ db.close(); read.result ? resolve() : reject(); };
              };
            })""")
            page.reload()
        else:
            page.clock.fast_forward(20100)
        hint = take("available", zone="tablet", ticket=TICKET, **temporary)
    if mode == "missing":
        page.evaluate("delete window.StudioRestingCards")
    hint.fulfill(json=dict(state="connect", access=ACCESS, ticket=TICKET))
    listen(0).fulfill(json=dict(state="ready", revision=2))
    route = listen(2)
    blank(False)
    return route


def blank(resting):
    panel = page.locator("#resting-tablet")
    beacon = page.locator("#jupiter-link")
    expect(page.locator("#screen")).to_be_empty()
    expect(page.locator("#standby")).to_be_hidden()
    assert page.evaluate(VIEWER_STATE) == 2
    if resting:
        expect(panel).to_be_visible()
        expect(beacon).to_be_hidden()
        assert panel.evaluate("el => getComputedStyle(el).pointerEvents==='none'")
        assert panel.locator("[data-rest-card]").evaluate_all("nodes => nodes.map(n=>n.dataset.restCard)") == [
            "gallery", "calendar", "clock", "scripture", "journal", "travel", "activity"]
        expect(panel.locator(".rd-digital")).to_contain_text(":")
        assert not panel.locator("a,button,input,iframe,video,audio").count()
    else:
        expect(panel).to_be_hidden()
        expect(panel).to_be_empty()
        expect(beacon).to_be_visible()
    assert all(secret not in page.content() for secret in [TICKET, ACCESS, FRAME["title"]])
    assert not page.evaluate("violations")


def show(route, revision):
    route.fulfill(json=dict(state="show", revision=revision, frame=FRAME))
    request = listen(revision)
    expect(page.locator("#screen")).to_contain_text(FRAME["title"])
    assert page.evaluate(VIEWER_STATE) == 1
    expect(page.locator("#resting-tablet")).to_be_hidden()
    expect(page.locator("#resting-tablet")).to_be_empty()
    return request


with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    pending, errors = [], []
    held = fresh("returning")
    page.clock.fast_forward(13000)
    blank(False)  # Sending the receipt alone is insufficient while its answer is pending.
    held = quiet(held, 2, 1)
    blank(True)
    # A quiet, connected Home must still accept a reader release without
    # replacing the shared cards or confusing the native status probe.
    page.evaluate("""() => {
        window.originalReader=StudioScreenView;
        window.originalCards=StudioRestingCards;
        window.originalGrid=document.querySelector('#resting-tablet .rd-grid');
    }""")
    # 13s + 4 × 13s cross the minute. Let staged assets arrive before
    # advancing another 13s, which would fire their 12s timeout.
    for _ in range(4):
        held = quiet(held, 2, release="b")
    deadline = time.monotonic() + 4
    while page.evaluate("originalReader===StudioScreenView") and time.monotonic() < deadline:
        page.wait_for_timeout(10)
    assert page.evaluate("""originalReader!==StudioScreenView && originalCards===StudioRestingCards &&
                            originalGrid.isConnected""")
    blank(True)
    for width, height in ((800, 1280), (1280, 800)):
        page.set_viewport_size(dict(width=width, height=height))
        assert page.locator("#resting-tablet [data-rest-card]").evaluate_all("""cards=>{
          const boxes=cards.map(card=>card.getBoundingClientRect());
          return boxes.every((a,i)=>a.width>0 && a.height>0 && a.left>=0 && a.top>=0 &&
            a.bottom<=innerHeight && a.right<=innerWidth && boxes.slice(i+1).every(b=>
              a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top));
        }""")
    held = quiet(show(held, 3), 3)
    expect(page.locator("#resting-tablet")).to_be_hidden()
    held.fulfill(json=dict(state="clear", revision=4))
    held = quiet(listen(4), 4, 2500)
    page.clock.fast_forward(7500)
    blank(False)
    held = show(held, 5)  # Cancels a scheduled mount.
    page.clock.fast_forward(3500)
    expect(page.locator("#resting-tablet")).to_be_empty()
    held.fulfill(json=dict(state="clear", revision=6))
    held = quiet(listen(6), 6, 2500)
    page.clock.fast_forward(9800)
    blank(True)
    held.fulfill(status=503, json={})
    expect(page.locator("#status")).to_have_text("Reconnecting.")
    expect(page.locator("#resting-tablet")).to_be_empty()
    assert page.evaluate(VIEWER_STATE) == 3
    page.clock.fast_forward(900)
    listen(0).fulfill(json=dict(state="clear", revision=6))
    held = listen(6)
    blank(False)
    held = quiet(held, 6)
    blank(True)
    # QR takeover must restore the code-only session and revoke the idle screen.
    page.goto(URL + "#01234567")
    take("join", zone="tablet", code="01234567").fulfill(json=dict(access=ACCESS, verify="0012"))
    held.abort()
    listen(0).fulfill(json=dict(state="ready", revision=2))
    held = quiet(listen(2), 2)
    expect(page.locator("#resting-tablet")).to_be_empty()
    expect(page.locator("#resting-tablet")).to_be_hidden()
    held.fulfill(json=dict(state="closed", revision=0))
    page.context.close()

    for mode in ("browser", "temporary", "first", "missing"):
        held = quiet(fresh(mode), 2)
        blank(False)
        show(held, 3).fulfill(json=dict(state="closed", revision=0))
        page.context.close()

    held = quiet(fresh(), 2)
    blank(True)
    held.fulfill(json=dict(state="idle", revision=1))
    held = listen(2)
    blank(False)
    held.fulfill(json=dict(state="closed", revision=0))
    page.context.close()

    for event in ("closed", "refused", "offline", "hidden", "pagehide", "disconnect"):
        held = quiet(fresh(), 2)
        blank(True)
        if event == "closed":
            held.fulfill(json=dict(state="closed", revision=0))
        elif event == "refused":
            held.fulfill(status=410, json={})
        else:
            if event == "disconnect":
                page.touchscreen.tap(20, 20)
                page.locator("#disconnect").tap()
            elif event == "hidden":
                page.evaluate("""() => {
                    Object.defineProperty(document,'hidden',{value:true});
                    document.dispatchEvent(new Event('visibilitychange'));
                }""")
            else:
                page.evaluate("event=>dispatchEvent(new Event(event))", event)
            held.abort()
        expect(page.locator("#resting-tablet")).to_be_empty()
        expect(page.locator("#resting-tablet")).to_be_hidden()
        expect(page.locator("#standby")).to_be_visible()
        page.context.close()
    assert not pending and not errors, errors
    browser.close()
    print("PASS: idle Home receipts, native probe, clear, recovery, takeover, privacy and teardown")
