"""Isolated tablet and extended-desktop display. No service, owner data or microphone."""
import json
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
site = "https://studio.test/"
url = site + "screen.html"
assets = {"screen.html", "screen-icon.svg", "screen.webmanifest", "screen-receiver.css",
          "screen-receiver.js", "screen-view.js", "screen-view.css"}
frame = dict(kind="email", title="Fixture inbox", subtitle="Only this message",
             sections=[dict(title="One message", subtitle="Example sender",
                            lines=["Visible only while connected", "<img src=x>"] + ["x" * 520] * 9)])
pending, calls, errors = [], [], []
hint_status = 404  # An older endpoint must not prevent normal pairing.
hint_release = ""


def serve(route):
    req = route.request
    path = req.url.removeprefix(site)
    if path in assets and req.method == "GET":
        return route.fulfill(path=str(root / path))
    if path == "laptop":
        return route.fulfill(content_type="text/html", body="""<!doctype html><button>Open TV</button>
        <script>
          window.messages=[];
          document.querySelector('button').onclick=()=> {
            window.tv=open('/screen.html#tv','_blank','popup,width=1280,height=720');
          };
          addEventListener('message',e=>{
            if (e.origin===location.origin && e.source===tv) messages.push(e.data);
          });
          window.connect=()=>{
            const channel=new MessageChannel();
            window.port=channel.port1;
            port.onmessage=e=>messages.push(e.data);
            tv.postMessage({type:'ava-screen-link'},location.origin,[channel.port2]);
          };
        </script>""")
    if path != "api/display":
        errors.append("Unexpected request " + path)
        return route.abort()
    assert req.method == "POST" and req.headers["content-type"] == "application/json"
    assert not {"cookie", "authorization", "referer"}.intersection(req.all_headers())
    body = req.post_data_json
    calls.append(body["op"])
    if body["op"] == "available":
        assert body == {"op": "available", "zone": "tablet"}
        headers = {"X-AVA-Release": hint_release} if hint_release else {}
        return route.fulfill(status=hint_status, headers=headers)
    if body["op"] == "join":
        assert body == {"op": "join", "zone": "tablet", "code": "01234567"}
        return route.fulfill(json={"access": "fake-grant", "verify": "0012"})
    if body["op"] == "leave":
        assert body == {"op": "leave", "access": "fake-grant"}
        return route.fulfill(json={"state": "closed", "revision": 0})
    assert body == {"op": "listen", "access": "fake-grant", "after": body["after"]}
    pending.append((route, body["after"]))


def until(test):
    deadline = time.monotonic() + 3
    while not test() and time.monotonic() < deadline:
        tablet.wait_for_timeout(20)
    assert test(), (calls, errors)


def reply(after, state, revision, status=200, **extra):
    until(lambda: len(pending) == 1)
    route, index = pending.pop()
    assert index == after, (index, after)
    route.fulfill(status=status, json=dict(state=state, revision=revision, **extra))


def blank(page):
    expect(page.locator("#screen")).to_be_empty()
    expect(page.locator("#jupiter-link")).to_be_hidden()
    assert "Visible only while connected" not in page.content()
    assert not page.locator(".sidebar, .dock, #desktop-voice, audio, iframe").count()


def connected(page, zone):
    expect(page.locator(".sv-screen")).to_have_attribute("data-zone", zone)
    expect(page.locator("#jupiter-link")).to_be_hidden()
    expect(page.locator("#screen")).to_contain_text("Visible only while connected")
    assert not page.locator("#screen img, #screen a, #screen button").count()
    assert page.evaluate("""() => {
      const rect=document.querySelector('.sv-screen').getBoundingClientRect();
      return rect.width===innerWidth && rect.height===innerHeight;
    }""")


def open_tv():
    laptop.evaluate("messages=[]")
    with laptop.expect_popup() as opened:
        laptop.locator("button").click()
    result = opened.value
    expect(result.locator("#heading")).to_have_text("TV above")
    laptop.wait_for_function("messages.some(m=>m.type==='ava-screen-ready')")
    return result


def send(state, revision, **extra):
    laptop.evaluate("data=>port.postMessage(data)", dict(state=state, revision=revision, **extra))
    if state in ("ready", "show", "clear"):
        laptop.wait_for_function("n=>messages.some(m=>m.type==='ack' && m.revision===n)", arg=revision)


manifest = json.loads((root / "screen.webmanifest").read_text(encoding="utf-8"))
assert manifest["start_url"] == "/screen.html" and manifest["display"] == "standalone"
assert all((root / icon["src"].lstrip("/")).is_file() for icon in manifest["icons"])
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": 800, "height": 1120}, has_touch=True, reduced_motion="reduce")
    ctx.add_cookies([{"name": "syntheticOwner", "value": "private", "url": site}])
    ctx.route("**/*", serve)
    ctx.on("page", lambda p: p.on("pageerror", lambda e: errors.append(str(e))))
    tablet = ctx.new_page()
    tablet.set_default_timeout(5000)
    tablet.goto(url)
    expect(tablet.locator("#heading")).to_have_text("Looking for Jupiter")
    expect(tablet.locator("#instruction")).to_contain_text("Jupiter")
    expect(tablet.locator("#code")).to_be_hidden()
    tablet.get_by_role("button", name="Use a code instead").tap()
    expect(tablet.locator("#pair")).to_be_visible()
    for w, h in ((320, 568), (720, 360), (1280, 800), (800, 1120)):
        tablet.set_viewport_size({"width": w, "height": h})
        assert tablet.locator(".entry").evaluate("""e=>{
          const rect=e.getBoundingClientRect();
          return rect.right<=innerWidth && rect.bottom<=innerHeight && rect.left>=0;
        }""")
    field = tablet.locator("#code")
    field.fill("bad-code")
    field.press("Enter")
    expect(tablet.locator("#error")).to_contain_text("eight digits")
    assert calls == ["available"]
    field.fill("01 23-4567")
    field.press("Enter")
    expect(tablet.locator("#verify")).to_have_text("0012")
    assert field.input_value() == "" and "fake-grant" not in tablet.content()
    blank(tablet)
    reply(0, "waiting", 1)
    reply(1, "ready", 2)
    until(lambda: len(pending) == 1)
    blank(tablet)
    expect(tablet.locator("#verify")).to_be_empty()
    reply(2, "show", 3, frame=frame, page=0)
    connected(tablet, "tablet")
    reply(3, "show", 4, frame=frame, page=1)
    tablet.wait_for_function("document.querySelector('.sv-scroll').scrollTop>0")
    reply(4, "idle", 4)
    reply(4, "show", 5, frame=frame, page=0)
    tablet.wait_for_function("document.querySelector('.sv-scroll').scrollTop===0")
    reply(5, "clear", 6)
    until(lambda: len(pending) == 1)
    blank(tablet)
    reply(6, "show", 7, frame=frame, page=0)
    connected(tablet, "tablet")
    reply(7, "failure", 0, status=503)
    blank(tablet)
    reply(0, "show", 7, frame=frame, page=0)
    connected(tablet, "tablet")
    reply(7, "expired", 0, status=410)
    expect(tablet.locator("#pair")).to_be_visible()
    blank(tablet)
    until(lambda: calls.count("leave") == 1)
    tablet.goto(url + "#01234567")
    expect(tablet.locator("#verify")).to_have_text("0012")
    assert tablet.url == url
    assert tablet.evaluate("!localStorage.length && !sessionStorage.length")
    reply(0, "show", 2, frame=frame, page=0)
    connected(tablet, "tablet")
    tablet.touchscreen.tap(110, 120)
    expect(tablet.locator("#tools")).to_have_css("opacity", "1")
    tablet.locator("#disconnect").tap()
    blank(tablet)
    until(lambda: calls.count("leave") == 2)
    pending.clear()  # the browser aborted the request on disconnect
    tablet.goto("about:blank")
    hints = calls.count("available")
    tablet.goto(url + "#01234567")
    expect(tablet.locator("#verify")).to_have_text("0012")
    assert tablet.url == url
    reply(0, "show", 2, frame=frame)
    connected(tablet, "tablet")
    reply(2, "closed", 0)
    expect(tablet.locator("#heading")).to_have_text("Tablet disconnected")
    expect(tablet.locator("#code")).to_be_hidden()
    blank(tablet)
    assert calls.count("leave") == 2
    tablet.goto(url + "#01234567")
    reply(0, "show", 2, frame=frame)
    connected(tablet, "tablet")
    tablet.evaluate("""() => {
      Object.defineProperty(document,'hidden',{value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    blank(tablet)
    until(lambda: calls.count("leave") == 3)
    assert calls.count("available") == hints  # QR auto-join skips availability.
    tablet.close()
    pending.clear()  # The hidden viewer aborted its last listen.

    # Exercise the real availability timer, with no wall-clock 20s waits.
    hint_status = 204
    ctx.clock.install()
    tablet = ctx.new_page()
    tablet.add_init_script("""
      window.hints = [];
      window.sentAt = [];
      const send = window.fetch;
      window.fetch = (url, options) => {
        if (JSON.parse(options.body).op === 'available') {
          sentAt.push(performance.now());
          hints.push([options.credentials, options.cache, options.redirect]);
          if (window.stallHint) return new Promise((_, reject) => {
            options.signal.addEventListener('abort', () => {
              window.hintAborted = true;
              reject(new DOMException('Hint cancelled', 'AbortError'));
            });
          });
        }
        return send(url, options);
      };
    """)
    tablet.goto(url)
    until(lambda: calls.count("available") == hints + 1)
    assert tablet.evaluate("hints") == [["omit", "no-store", "error"]]

    def hidden(value):
        tablet.evaluate("""value => {
          Object.defineProperty(document,'hidden',{value,configurable:true});
          document.dispatchEvent(new Event('visibilitychange'));
        }""", value)

    def online(value):
        tablet.evaluate("""value => {
          Object.defineProperty(navigator,'onLine',{value,configurable:true});
          dispatchEvent(new Event(value ? 'online' : 'offline'));
        }""", value)

    def advance(ms, expected):
        ctx.clock.fast_forward(ms)
        assert tablet.evaluate("hints.length") == expected

    hidden(True)
    hidden(False)
    online(False)
    expect(tablet.locator("#heading")).to_have_text("You’re offline")
    expect(tablet.locator("#instruction")).to_contain_text("Jupiter")
    expect(tablet.locator("#code")).to_be_hidden()
    expect(tablet.get_by_role("button", name="Use a code instead")).to_be_visible()
    online(True)
    expect(tablet.locator("#heading")).to_have_text("Looking for Jupiter")
    advance(15000, 1)
    advance(5500, 2)
    hidden(True)
    advance(60000, 2)
    hidden(False)
    advance(100, 3)
    online(False)
    advance(60000, 3)
    tablet.evaluate("window.stallHint = true")
    online(True)
    advance(100, 4)
    assert tablet.evaluate("sentAt.every((t, i) => !i || t - sentAt[i-1] >= 20000)")
    tablet.get_by_role("button", name="Use a code instead").tap()
    tablet.locator("#code").fill("01234567")
    tablet.locator("#code").press("Enter")
    expect(tablet.locator("#verify")).to_have_text("0012")
    assert tablet.evaluate("window.hintAborted")
    reply(0, "ready", 2)
    until(lambda: len(pending) == 1)
    advance(20100, 4)
    tablet.touchscreen.tap(110, 120)
    tablet.locator("#disconnect").tap()
    until(lambda: calls.count("leave") == 4)
    pending.clear()
    hidden(True)
    hidden(False)
    advance(60000, 4)
    tablet.reload()
    until(lambda: tablet.evaluate("hints.length") == 1)
    tablet.evaluate("dispatchEvent(new Event('pagehide'))")
    advance(60000, 1)
    tablet.close()

    # Home refresh uses only the existing 20s hints. Wait for each response
    # before advancing simulated time, so slow or cancelled polls don't count.
    tablet = ctx.new_page()
    tablet.set_default_timeout(5000)
    tablet.add_init_script("""
      const send = window.fetch;
      window.replies = 0;
      window.fetch = async (url, options) => {
        const reply = await send(url, options);
        if (JSON.parse(options.body).op === 'available') window.replies++;
        return reply;
      };
    """)
    navigations = []
    tablet.on("framenavigated", lambda f: navigations.append(f.url))
    tablet.goto(url)
    until(lambda: tablet.evaluate("replies") == 1)

    def poll(tag, status=204):
        global hint_release, hint_status
        hint_release, hint_status = tag, status
        count = tablet.evaluate("replies")
        before = len(navigations)
        ctx.clock.fast_forward(20100)
        until(lambda: tablet.evaluate("replies") == count + 1)
        assert len(navigations) == before

    a, b, c = ("a" * 24, "b" * 24, "c" * 24)
    for tag in (a, a, a, a, b, c, a, b, "", b, b, "A" * 24, b, b, "a" * 23, b, b):
        poll(tag)
    poll(b, 503)
    poll(b)
    poll(b)
    tablet.touchscreen.tap(20, 20)
    poll(b)
    poll(b)
    tablet.get_by_role("button", name="Use a code instead").tap()
    field = tablet.locator("#code")
    field.fill("012")
    field.blur()
    for _ in range(4):
        poll(b)
    assert field.input_value() == "012"
    field.fill("")
    for _ in range(4):
        poll(b)
    field.blur()
    poll(b)
    poll(b)
    tablet.get_by_role("button", name="Back to Home").tap()
    expect(field).to_be_hidden()
    hidden(True)
    hidden(False)
    poll(b)
    poll(b)
    online(False)
    online(True)
    poll(b)
    poll(b)
    poll(c)  # Idle for a minute, but only one sample of this release.
    with tablet.expect_navigation(url=url):
        ctx.clock.fast_forward(20100)
    until(lambda: tablet.evaluate("replies") == 1)
    assert navigations == [url, url]
    assert tablet.evaluate("navigation.activation.navigationType") == "reload"
    assert tablet.evaluate("!localStorage.length && !sessionStorage.length")

    # A platform veto must not cause repeated attempts, even on newer releases.
    tablet.evaluate("""() => {
      window.vetoes = 0;
      navigation.addEventListener('navigate', e => {
        if (e.navigationType === 'reload') { e.preventDefault(); window.vetoes++; }
      }, {once:true});
    }""")
    for tag in (b, b, b, b, a, a, a):
        poll(tag)
    assert tablet.evaluate("vetoes") == 1 and navigations == [url, url]

    # A validation error stays readable even after the empty field loses focus.
    tablet.reload()
    until(lambda: tablet.evaluate("replies") == 1)
    tablet.get_by_role("button", name="Use a code instead").tap()
    field.press("Enter")
    field.blur()
    for _ in range(4):
        poll(b)
    expect(tablet.locator("#error")).to_contain_text("eight digits")

    # Pair while a confirmed change is deferred. No refresh may interrupt a
    # session, and disconnect leaves the tablet parked until explicitly reopened.
    tablet.reload()
    until(lambda: tablet.evaluate("replies") == 1)
    poll(c)
    poll(c)
    tablet.get_by_role("button", name="Use a code instead").tap()
    field.fill("01234567")
    field.press("Enter")
    expect(tablet.locator("#verify")).to_have_text("0012")
    reply(0, "ready", 2)
    until(lambda: len(pending) == 1)
    ctx.clock.fast_forward(20100)
    tablet.touchscreen.tap(110, 120)
    tablet.locator("#disconnect").tap()
    until(lambda: calls.count("leave") == 5)
    pending.clear()
    ctx.clock.fast_forward(80000)
    assert tablet.evaluate("replies") == 3 and navigations == [url] * 4
    tablet.close()

    # The local popup uses the exact opener and a transferred port, never HTTP pairing.
    prior = list(calls)
    laptop = ctx.new_page()
    laptop.set_default_timeout(4500)
    laptop.goto(site + "laptop")
    tv = open_tv()
    tv.evaluate("""() => {
      const channel=new MessageChannel();
      channel.port1.onmessage=()=>window.badLink=true;
      postMessage({type:'ava-screen-link'},location.origin,[channel.port2]);
    }""")
    laptop.evaluate("connect()")
    laptop.wait_for_function("messages.some(m=>m.type==='linked')")
    assert not tv.evaluate("!!window.badLink")
    blank(tv)
    send("ready", 1)
    blank(tv)
    send("show", 2, frame=frame, page=0)
    connected(tv, "tv")
    send("show", 3, frame=frame, page=1)
    assert tv.locator(".sv-scroll").evaluate("node=>node.scrollTop>0")
    send("clear", 4)
    blank(tv)
    send("show", 5, frame=frame)
    ctx.clock.fast_forward(15000)
    laptop.evaluate("port.postMessage({state:'idle'})")
    tv.wait_for_timeout(80)
    ctx.clock.fast_forward(15000)
    connected(tv, "tv")
    ctx.clock.fast_forward(8000)
    blank(tv)
    laptop.wait_for_function("messages.some(m=>m.type==='leave')")
    tv.close()
    tv = open_tv()
    laptop.evaluate("connect()")
    laptop.wait_for_function("messages.some(m=>m.type==='linked')")
    # A port alone is insufficient. The laptop has to verify the TV's position.
    laptop.evaluate("frame=>port.postMessage({state:'show',revision:1,frame})", frame)
    laptop.wait_for_function("messages.some(m=>m.type==='leave')")
    blank(tv)
    tv.close()
    tv = open_tv()
    laptop.evaluate("connect()")
    laptop.wait_for_function("messages.some(m=>m.type==='linked')")
    send("ready", 1)
    send("show", 2, frame=frame)
    connected(tv, "tv")
    laptop.close()
    ctx.clock.fast_forward(2000)
    blank(tv)
    assert prior == calls and not errors, (calls, errors)
    browser.close()
    print("Tablet availability, idle refresh, pairing, paging, privacy, recovery and local TV acknowledgements passed")
