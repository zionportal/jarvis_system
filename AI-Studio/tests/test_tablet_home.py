"""Offline Home reconnect, storage boundaries and manual takeover."""
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
origin = "https://studio.test/"
url = origin + "screen.html"
assets = {"screen.html", "screen-icon.svg", "screen.webmanifest", "screen-receiver.css",
          "screen-receiver.js", "screen-view.js", "screen-view.css"}
ticket = "VGFibGV0SG9tZQ=="
grant = "fixture-session-only"
phrase = "Silver River Willow"
frame = dict(kind="day", title="Fixture", subtitle="Test only",
             sections=[dict(title="Day", lines=["Approved view"])])
pending, errors = [], []


def serve(route):
    req = route.request
    path = req.url.removeprefix(origin)
    if path in assets and req.method == "GET":
        return route.fulfill(path=root / path)
    if path != "api/display" or req.method != "POST":
        errors.append("unexpected request")
        return route.abort()
    assert not {"cookie", "authorization", "referer"}.intersection(req.all_headers())
    assert req.headers.get("x-ava-home") == ("1" if req.post_data_json["op"] == "available" else None)
    pending.append(route)


def take(op, **fields):
    deadline = time.monotonic() + 4
    while not pending and time.monotonic() < deadline:
        page.wait_for_timeout(15)
    assert pending, (op, errors)
    route = pending.pop(0)
    assert route.request.post_data_json == dict(op=op, **fields), route.request.post_data_json
    return route


def hint(**fields):
    return take("available", zone="tablet", **fields)


def listen(after):
    return take("listen", after=after, access=grant)


def advance():
    page.clock.fast_forward(20100)


def blank():
    expect(page.locator("#screen")).to_be_empty()
    assert all(value not in page.content() for value in (ticket, grant, "Approved view"))


def home(title="Looking for your laptop"):
    expect(page.locator("#heading")).to_have_text(title)
    expect(page.locator("#code")).to_be_hidden()
    expect(page.get_by_role("button", name="Use a code instead")).to_be_visible()


def fresh(script=""):
    ctx = browser.new_context(service_workers="block", reduced_motion="reduce")
    ctx.add_cookies([dict(name="fixtureOwner", value="private", url=origin)])
    ctx.route("**/*", serve)
    tab = ctx.new_page()
    tab.set_default_timeout(4000)
    tab.on("pageerror", lambda err: errors.append(str(err)))
    tab.clock.install()
    tab.add_init_script("""
      const send=window.fetch;
      window.fetch=(url,init)=>{
        if (init.credentials!=='omit'||init.cache!=='no-store'||init.redirect!=='error') throw Error('privacy');
        return send(url,init);
      };
      window.saved=[];
      window.parsed=0;
      const read=Response.prototype.json;
      Response.prototype.json=async function() {
        const reply=await read.call(this);
        window.parsed++;
        return reply;
      };
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(value,...args) {
        this.transaction.addEventListener('complete',()=>saved.push(value));
        return put.call(this,value,...args);
      };
    """ + script)
    tab.goto(url)
    return tab


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = fresh()
    home()
    hint().fulfill(json=dict(state="match", ticket=ticket, phrase=phrase))
    home(phrase)
    expect(page.locator("#instruction")).to_contain_text("Compare")
    blank()
    for width, height in ((320, 568), (720, 360), (800, 1280), (1280, 800)):
        page.set_viewport_size(dict(width=width, height=height))
        assert page.locator("#code-toggle").evaluate("""e=>{
          const rect=e.getBoundingClientRect();
          return rect.right<=innerWidth && rect.bottom<=innerHeight && rect.left>=0;
        }""")
    page.wait_for_function("saved.length===1")
    assert page.evaluate("saved") == [ticket]
    advance()
    hint(ticket=ticket).fulfill(json=dict(state="remembered", ticket=ticket))
    home("Waiting for your laptop")
    assert page.evaluate("saved") == [ticket]
    page.reload()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    blank()
    listen(0).fulfill(json=dict(state="ready", revision=2))
    # A brief relay interruption while connected and blank can recover
    # without opening another connection or receiving an old view.
    listen(2).fulfill(status=503, json={})
    expect(page.locator("#status")).to_have_text("Reconnecting.")
    blank()
    page.clock.fast_forward(1500)
    listen(0).fulfill(json=dict(state="ready", revision=2))
    listen(2).fulfill(json=dict(state="show", revision=3, frame=frame))
    expect(page.locator("#screen")).to_contain_text("Approved view")
    listen(3).fulfill(json=dict(state="closed", revision=0))
    home()
    blank()
    advance()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    # A previous frame may never be the first response on a new connection.
    listen(0).fulfill(json=dict(state="show", revision=3, frame=frame))
    take("leave", access=grant).fulfill(status=204)
    blank()
    assert page.evaluate("!saved.length && !localStorage.length && !sessionStorage.length")
    advance()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    listen(0).fulfill(json=dict(state="ready", revision=2))
    listen(2).fulfill(status=504, json={})
    expect(page.locator("#status")).to_have_text("Reconnecting.")
    page.clock.fast_forward(1500)
    listen(0).fulfill(json=dict(state="show", revision=3, frame=frame))
    take("leave", access=grant).fulfill(status=204)
    home()
    blank()
    advance()
    # Manual mode wins even before any digits are entered. Returning to
    # Home restores recognition, without a reload or an extra poll.
    waiting = hint(ticket=ticket)
    page.get_by_role("button", name="Use a code instead").click()
    page.locator("#code").blur()
    waiting.fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    take("leave", access=grant).fulfill(status=204)
    expect(page.locator("#code")).to_be_visible()
    page.get_by_role("button", name="Back to Home").click()
    home()
    advance()
    waiting = hint(ticket=ticket)
    code = page.locator("#code")
    page.get_by_role("button", name="Use a code instead").click()
    expect(code).to_be_focused()
    code.fill("012")
    waiting.fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    take("leave", access=grant).fulfill(status=204)
    expect(code).to_have_value("012")
    code.fill("01234567")
    code.press("Enter")
    take("join", zone="tablet", code="01234567").fulfill(json=dict(access="manual", verify="0012"))
    expect(page.locator("#verify")).to_have_text("0012")
    take("listen", access="manual", after=0)
    page.locator("#disconnect").click()
    take("leave", access="manual").fulfill(status=204)
    advance()
    blank()
    assert not pending
    page.reload()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    listen(0).fulfill(json=dict(state="ready", revision=2))
    listen(2)
    page.goto(url + "#01234567")
    take("leave", access=grant).fulfill(status=204)
    take("join", zone="tablet", code="01234567").fulfill(json=dict(access="manual", verify="0123"))
    expect(page.locator("#verify")).to_have_text("0123")
    assert page.url == url
    take("listen", access="manual", after=0).fulfill(json=dict(state="closed", revision=0))
    home("Tablet disconnected")
    advance()
    assert not pending
    page.context.close()

    page = fresh()
    hint().fulfill(json=dict(state="match", ticket=ticket, phrase="Bad <body> Text"))
    page.wait_for_function("parsed===1")
    advance()
    hint().fulfill(json=dict(state="match", ticket="A" * 321, phrase=phrase))
    page.wait_for_function("parsed===2")
    assert page.evaluate("!saved.length")
    home()
    page.context.close()

    # The same idle release checks apply to a 200 Home reply as to a 204.
    page = fresh()
    for index, tag in enumerate("aab"):
        hint(**({"ticket": ticket} if index else {})).fulfill(
            json=dict(state="remembered", ticket=ticket) if index != 1 else dict(state="manual", ticket=ticket),
            headers={"X-AVA-Release": tag * 24})
        home("Looking for your laptop" if index == 1 else "Waiting for your laptop")
        if not index:
            page.wait_for_function("saved.length===1")
        advance()
    with page.expect_navigation(url=url):
        hint(ticket=ticket).fulfill(json=dict(state="remembered", ticket=ticket), headers={"X-AVA-Release": "b" * 24})
    hint(ticket=ticket).fulfill(status=204)
    assert page.evaluate("navigation.activation.navigationType") == "reload"
    page.context.close()

    # If the laptop restarts after a release, Home can see another connection
    # offer within one poll. Notice the new stamp while listening, but never
    # reload an active display or carry a snapshot across the refresh.
    page = fresh()
    old, new = ({"X-AVA-Release": c * 24} for c in "ab")
    hint().fulfill(json=dict(state="connect", ticket=ticket, access=grant), headers=old)
    listen(0).fulfill(json=dict(state="ready", revision=2), headers=old)
    listen(2).fulfill(json=dict(state="show", revision=3, frame=frame), headers=old)
    page.wait_for_function("saved.length===1")
    for _ in range(5):
        held = listen(3)
        page.clock.fast_forward(13000)
        held.fulfill(json=dict(state="idle", revision=3), headers=new)
        expect(page.locator("#screen")).to_contain_text("Approved view")
    listen(3).fulfill(json=dict(state="closed", revision=0), headers=new)
    home()
    blank()
    with page.expect_navigation(url=url):
        hint(ticket=ticket).fulfill(json=dict(state="remembered", ticket=ticket), headers=new)
    assert page.evaluate("navigation.activation.navigationType") == "reload"
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant), headers=new)
    listen(0).fulfill(json=dict(state="ready", revision=2), headers=new)
    listen(2).fulfill(json=dict(state="closed", revision=0), headers=new)
    home()
    blank()
    page.context.close()

    for blocked in (False, True):
        getter = "return {open(){return {}}}" if blocked else "throw Error('unavailable')"
        page = fresh("Object.defineProperty(window,'indexedDB',{get(){" + getter + "}})")
        if blocked:
            page.clock.fast_forward(1500)
        hint(temporary=True).fulfill(json=dict(state="match", ticket=ticket, phrase=phrase))
        expect(page.locator("#heading")).to_have_text(phrase)
        advance()
        hint(temporary=True, ticket=ticket).fulfill(json=dict(state="manual", ticket=ticket))
        home()
        assert page.evaluate("!saved.length && !localStorage.length && !sessionStorage.length")
        page.reload()
        if blocked:
            page.clock.fast_forward(1500)
        hint(temporary=True).fulfill(status=204)
        blank()
        page.context.close()
    assert not pending and not errors, errors
    browser.close()
    print("Tablet Home ticket, blank start, code and QR priority, idle refresh, storage fallback passed")
