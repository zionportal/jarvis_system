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
        return route.fulfill(path=root / path, headers={"Cache-Control": "no-store"})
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


def idle(after, headers, count=1):
    for _ in range(count):
        held = listen(after)
        page.clock.fast_forward(13000)
        held.fulfill(json=dict(state="idle", revision=after), headers=headers)


def watch_reader():
    held, loads = [], []

    def intercept(route):
        req = route.request
        assert req.url in (origin+"screen-view.css", origin+"screen-view.js")
        assert req.method == "GET" and not req.post_data and not req.redirected_from
        assert not {"authorization", "referer"}.intersection(req.all_headers())
        assert not any(value in str(req.all_headers()) for value in (ticket, grant))
        loads.append(req.url.removeprefix(origin))
        held.append(route)

    def asset(name):
        end = time.monotonic()+4
        while not held and time.monotonic() < end:
            page.wait_for_timeout(15)
        assert held and held[0].request.url == origin+name, (loads, errors)
        return held.pop(0)

    page.route("**/screen-view.*", intercept)
    page.on("framenavigated", lambda _: errors.append("connected Home navigated"))
    page.evaluate("""() => {
        window.original = StudioScreenView;
        window.originalCSS = document.querySelector('link[href="/screen-view.css"]');
    }""")
    return asset, loads


def blank():
    expect(page.locator("#screen")).to_be_empty()
    assert all(value not in page.content() for value in (ticket, grant, "Approved view"))


def linked():
    expect(page.locator("#jupiter-link")).to_be_visible()
    expect(page.locator("#jupiter-link")).to_have_text("Connected to Jupiter")
    expect(page.locator("#standby")).to_be_hidden()
    expect(page.locator("#status")).to_have_text("Screen connected.")
    expect(page.locator("#disconnect")).to_have_js_property("hidden", False)
    assert not page.locator(".sidebar, .dock, #desktop-voice, #direction").count()
    blank()


def home(title="Looking for Jupiter"):
    expect(page.locator("#heading")).to_have_text(title)
    expect(page.locator("#jupiter-link")).to_be_hidden()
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
      window.transitions=[];
      window.fetch=(url,init)=>{
        if (init.credentials!=='omit'||init.cache!=='no-store'||init.redirect!=='error') throw Error('privacy');
        const {op}=JSON.parse(init.body);
        if (op==='leave'||op==='join') window.transitions.push(op);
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
    home("Tablet remembered")
    expect(page.locator("#instruction")).to_contain_text("Waiting for Jupiter")
    assert page.evaluate("saved") == [ticket]
    page.reload()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    expect(page.locator("#heading")).to_have_text("Connecting to Jupiter")
    expect(page.locator("#jupiter-link")).to_be_hidden()
    blank()
    listen(0).fulfill(json=dict(state="ready", revision=2))
    linked()
    held = listen(2)
    page.emulate_media(reduced_motion="no-preference")
    for width, height in ((320, 568), (720, 360), (800, 1280), (1280, 800)):
        page.set_viewport_size(dict(width=width, height=height))
        assert page.locator("#jupiter-link").evaluate("""e=>{
          const icon=e.querySelector('svg').getBoundingClientRect();
          const label=e.querySelector('span').getBoundingClientRect();
          return !e.getAnimations({subtree:true}).length && icon.width>0 && icon.width<=150 &&
            Math.abs(icon.left+icon.width/2-innerWidth/2)<1 && icon.bottom<label.top &&
            label.left>=0 && label.right<=innerWidth && label.bottom<=innerHeight;
        }""")
    page.clock.fast_forward(8000)
    linked()
    assert not pending
    # A brief relay interruption while connected and blank can recover
    # without opening another connection or receiving an old view.
    held.fulfill(status=503, json={})
    expect(page.locator("#status")).to_have_text("Reconnecting.")
    expect(page.locator("#jupiter-link")).to_be_hidden()
    blank()
    page.clock.fast_forward(1500)
    listen(0).fulfill(json=dict(state="ready", revision=2))
    linked()
    listen(2).fulfill(json=dict(state="show", revision=3, frame=frame))
    expect(page.locator("#screen")).to_contain_text("Approved view")
    expect(page.locator("#jupiter-link")).to_be_hidden()
    listen(3).fulfill(json=dict(state="clear", revision=4))
    linked()
    listen(4).fulfill(json=dict(state="closed", revision=0))
    home()
    blank()
    advance()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    # A previous frame may never be the first response on a new connection.
    listen(0).fulfill(json=dict(state="show", revision=3, frame=frame))
    take("leave", access=grant).fulfill(status=204)
    expect(page.locator("#jupiter-link")).to_be_hidden()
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
    held = take("listen", access="manual", after=0)
    page.locator("#disconnect").click()
    take("leave", access="manual").fulfill(status=204)
    held.abort()
    advance()
    blank()
    assert not pending
    page.reload()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant))
    listen(0).fulfill(json=dict(state="ready", revision=2))
    linked()
    held = listen(2)
    page.goto(url + "#01234567")
    # Home initiates release before joining. The browser can deliver a
    # keepalive leave after the ordinary POST. Verify initiation order and
    # both exact messages without depending on network dispatch order.
    page.wait_for_function("transitions.length === 2")
    assert page.evaluate("transitions") == ["leave", "join"]
    deadline = time.monotonic() + 4
    while len(pending) < 2 and time.monotonic() < deadline:
        page.wait_for_timeout(15)
    assert len(pending) == 2
    pair = {r.request.post_data_json["op"]: r for r in pending}
    assert set(pair) == {"leave", "join"}
    assert pair["leave"].request.post_data_json == dict(op="leave", access=grant)
    assert pair["join"].request.post_data_json == dict(op="join", zone="tablet", code="01234567")
    pending.clear()
    pair["leave"].fulfill(status=204)
    held.abort()
    pair["join"].fulfill(json=dict(access="manual", verify="0123"))
    expect(page.locator("#verify")).to_have_text("0123")
    expect(page.locator("#jupiter-link")).to_be_hidden()
    assert page.url == url
    take("listen", access="manual", after=0).fulfill(json=dict(state="closed", revision=0))
    home("Tablet disconnected")
    advance()
    assert not pending
    page.context.close()

    for reason in ("Tablet disconnected", "You’re offline"):
        page = fresh()
        hint().fulfill(json=dict(state="connect", ticket=ticket, access=grant))
        listen(0).fulfill(json=dict(state="ready", revision=2))
        linked()
        held = listen(2)
        if reason == "Tablet disconnected":
            page.mouse.click(40, 40)
            page.locator("#disconnect").click()
        else:
            page.evaluate("""() => {
              Object.defineProperty(navigator, 'onLine', {value:false});
              dispatchEvent(new Event('offline'));
            }""")
        take("leave", access=grant).fulfill(status=204)
        held.abort()
        home(reason)
        blank()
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
        home("Looking for Jupiter" if index == 1 else "Tablet remembered")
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

    # A touch just before the laptop reconnects defers the page reload. A
    # blank, acknowledged link can still pick up the new reader without leaving.
    page = fresh()
    asset, loads = watch_reader()
    hint().fulfill(json=dict(state="connect", ticket=ticket, access=grant), headers=old)
    listen(0).fulfill(json=dict(state="ready", revision=2), headers=old)
    listen(2).fulfill(json=dict(state="show", revision=3, frame=frame), headers=old)
    idle(3, new, 5)
    expect(page.locator("#screen")).to_contain_text("Approved view")
    assert not loads
    page.mouse.click(40, 40)
    listen(3).fulfill(json=dict(state="closed", revision=0), headers=new)
    home()
    hint(ticket=ticket).fulfill(json=dict(state="remembered", ticket=ticket), headers=new)
    home("Tablet remembered")
    advance()
    hint(ticket=ticket).fulfill(json=dict(state="connect", ticket=ticket, access=grant), headers=new)
    listen(0).fulfill(json=dict(state="ready", revision=2), headers=new)
    idle(2, new, 4)
    assert not loads
    idle(2, new)
    css = asset("screen-view.css")
    expect(page.locator('link[media="not all"]')).to_have_count(1)
    # The next release can change the layout version. Both files must agree.
    assert page.evaluate("StudioScreenView.layout") == "campaign-7"
    next_css = (root / "screen-view.css").read_text("utf-8").replace("--ava-layout:campaign-7", "--ava-layout:campaign-8")
    css.fulfill(content_type="text/css", body=next_css)
    script = asset("screen-view.js")
    assert page.evaluate("originalCSS.isConnected && original===StudioScreenView")
    next_js = (root / "screen-view.js").read_text("utf-8").replace("layout:'campaign-7'", "layout:'campaign-8'")
    script.fulfill(content_type="application/javascript", body=next_js)
    page.wait_for_function("!originalCSS.isConnected && original!==StudioScreenView")
    page.wait_for_function("""StudioScreenView.layout === 'campaign-8' &&
        getComputedStyle(document.documentElement).getPropertyValue('--ava-layout').trim()===StudioScreenView.layout""")
    linked()
    idle(2, new, 2)
    listen(2).fulfill(json=dict(state="show", revision=3, frame=frame), headers=new)
    expect(page.locator("#screen")).to_contain_text("Approved view")
    expect(page.locator("#jupiter-link")).to_be_hidden()
    assert page.locator("#screen").evaluate("""(screen, frame) => {
        const body=screen.firstChild;
        return StudioScreenView.render(screen, frame, 'tablet') && body===screen.firstChild;
    }""", frame)
    assert loads == ["screen-view.css", "screen-view.js"]
    listen(3).fulfill(json=dict(state="idle", revision=3), headers=new)
    page.context.close()

    # The first valid connection stamp can differ from the very first ready.
    # Pending assets never block receipts or replace a newly active reader.
    for race in ("show", "clear", "touch", "rollback", "mismatch", "legacy", "failure"):
        page = fresh()
        asset, loads = watch_reader()
        hint().fulfill(json=dict(state="connect", ticket=ticket, access=grant), headers=old)
        listen(0).fulfill(json=dict(state="ready", revision=2), headers=new)
        idle(2, new, 5)
        asset("screen-view.css").fulfill(path=root / "screen-view.css")
        script = asset("screen-view.js")
        if race in ("show", "clear", "rollback"):
            kind = "idle" if race == "rollback" else race
            message = dict(state=kind, revision=2 if kind == "idle" else 3)
            if kind == "show":
                message["frame"] = frame
            before = page.evaluate("parsed")
            listen(2).fulfill(json=message, headers=old if kind == "idle" else new)
            page.wait_for_function("n => parsed > n", arg=before)
            if kind == "idle":
                page.clock.fast_forward(1300)
            if kind == "show":
                expect(page.locator("#screen")).to_contain_text("Approved view")
        elif race == "touch":
            page.mouse.click(40, 40)
        if race == "mismatch":
            script.fulfill(content_type="text/javascript",
                body="document.currentScript.avaView={...StudioScreenView,layout:'wrong'}")
        elif race == "legacy":
            script.fulfill(content_type="text/javascript", body="window.StudioScreenView={}")
        elif race == "failure":
            script.abort()
        else:
            script.fulfill(path=root / "screen-view.js")
        expect(page.locator('link[href="/screen-view.css"]')).to_have_count(1)
        assert page.evaluate("originalCSS.isConnected && original===StudioScreenView"), race
        if race == "show":
            expect(page.locator("#screen")).to_contain_text("Approved view")
            listen(3).fulfill(json=dict(state="clear", revision=4), headers=new)
        after = {"show":4, "clear":3}.get(race, 2)
        idle(after, new, 5)
        listen(after).fulfill(json=dict(state="idle", revision=after), headers=new)
        linked()
        assert loads == ["screen-view.css", "screen-view.js"], race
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
    print("Tablet Home ticket, Jupiter beacon, blank start, code and QR priority, idle reader updates, storage fallback passed")
