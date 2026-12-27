"""Run Studio's actual desktop update timers against an intercepted, synthetic site."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
site = "https://studio.test/"
stamp = "a" * 24
loads, probes, pending, errors = [], [], [], []


def fixture(route):
    request = route.request
    name = request.url.removeprefix(site)
    if request.method == "GET" and "/" not in name:
        path = root / (name or "index.html")
        if path.is_file():
            if not name:
                assert request.is_navigation_request()
                loads.append(stamp)
            return route.fulfill(path=path)
    if name == "api/display" and request.method == "HEAD":
        assert not request.post_data and not {"authorization", "cookie"}.intersection(request.all_headers())
        probes.append(route)  # The test chooses when the release check completes.
        return
    if name == "api/workspace" and request.method == "POST":
        data = request.post_data_json
        headers = {"X-AVA-Release": stamp}
        if data["action"] == "restore":
            return route.fulfill(json={"signedIn": True}, headers=headers)
        if data["action"] == "screen-pair" and data["op"] == "presence":
            return route.fulfill(json={"tv": "offline", "tablet": "offline"}, headers=headers)
        if data["action"] == "session":
            pending.append(route)
            return
    errors.append((request.method, name))
    route.abort()


def ready():
    assert page.evaluate("studioSession.ready()")
    page.evaluate("StudioScreenLinks.survey()")
    assert page.evaluate("StudioScreenLinks.desktop && studioSession.canRefresh && studioWorkIsIdle()")


def tick(check=False):
    # Let the desktop's ordinary presence read finish before the 30s update tick.
    page.clock.fast_forward(24000)
    page.evaluate("StudioScreenLinks.survey()")
    count = page.evaluate("headCount")
    page.clock.fast_forward(6000)
    assert page.evaluate("headCount") == count + int(check), (count, check, errors)
    if check:
        for _ in range(100):
            if probes:
                break
            page.wait_for_timeout(10)
        assert len(probes) == 1


def no_refresh(status, release):
    probes.pop().fulfill(status=status, headers={"X-AVA-Release": release})
    page.evaluate("lastHead")
    assert len(loads) == 1 and not page.evaluate("sessionStorage.getItem('ava:last-idle-refresh')")


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    context = browser.new_context(user_agent="Mozilla/5.0 AI-BOX/1.0.4 Electron/45.8.2",
                                  service_workers="block", reduced_motion="reduce")
    context.add_cookies([{"name": "synthetic", "value": "fixture", "url": site}])
    context.route("**/*", fixture)
    page = context.new_page()
    page.set_default_timeout(6000)
    page.set_default_navigation_timeout(20000)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script("""
      window.headCount = 0;
      const send = window.fetch;
      window.fetch = (url, options) => {
        const response = send(url, options);
        if (options?.method === 'HEAD') {
          if (url !== '/api/display' || options.cache !== 'no-store' ||
              options.credentials !== 'omit' || options.redirect !== 'error') {
            throw Error('Unexpected release probe');
          }
          headCount++;
          window.lastHead = response.then(() => true, () => false);
        }
        return response;
      };
    """)
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    page.clock.install(time=start)
    page.clock.pause_at(start + timedelta(minutes=1))
    page.goto(site)
    ready()
    history_size = page.evaluate("history.length")
    stamp = "b" * 24
    tick()
    tick()
    # No interaction events here. Each guard must independently prevent reload.
    for setup, cleanup in [
        ("document.querySelector('#vibe-text').value='unsent'", "document.querySelector('#vibe-text').value=''"),
        ("window.savedLive=vibeIsActive; window.vibeIsActive=()=>true", "window.vibeIsActive=savedLive"),
        ("window.savedGet=StudioScreenLinks.get; StudioScreenLinks.get=z=>z==='tv'?{phase:'code'}:null",
         "StudioScreenLinks.get=savedGet"),
        ("window.savedGet=StudioScreenLinks.get; StudioScreenLinks.get=z=>z==='tablet'?{ready:true,quiet:true}:null",
         "StudioScreenLinks.get=savedGet"),
        ("document.querySelector('#screens-prompt').hidden=false", "document.querySelector('#screens-prompt').hidden=true")
    ]:
        page.evaluate("() => {" + setup + "}")
        assert not page.evaluate("studioWorkIsIdle()")
        tick()
        page.evaluate("() => {" + cleanup + "}")
        assert page.evaluate("studioWorkIsIdle()")

    page.evaluate("() => {window.inFlight=studioSession.request('session')}")
    assert not page.evaluate("studioSession.canRefresh")
    tick()
    pending.pop().fulfill(json={"ok": True}, headers={"X-AVA-Release": stamp})
    page.evaluate("inFlight")
    tick(check=True)
    page.keyboard.press("Shift")
    no_refresh(204, stamp)
    tick()
    tick()
    tick(check=True)
    # A draft can arrive without a keyboard event, after the idle check.
    page.evaluate("document.getElementById('draft').value='Generated audio draft'")
    no_refresh(204, stamp)
    page.evaluate("document.getElementById('draft').value=''")
    tick(check=True)
    no_refresh(503, stamp)
    tick(check=True)
    no_refresh(204, "malformed")
    tick(check=True)
    with page.expect_event("load", timeout=20000):
        probes.pop().fulfill(status=204, headers={"X-AVA-Release": stamp})
    ready()
    assert loads == ["a" * 24, stamp]
    assert page.url == site and page.evaluate("history.length") == history_size
    assert page.evaluate("Number(sessionStorage.getItem('ava:last-idle-refresh')) > 0")
    stamp = "c" * 24
    for _ in range(4):
        tick()
    assert len(loads) == 2 and not probes and not errors, (loads, errors)
    context.close()

    # External uses the browser, so it has no periodic signed presence reads.
    # Two matching, anonymous HEAD checks cover an idle long-lived tab.
    loads.clear()
    context = browser.new_context(has_touch=True, is_mobile=True, viewport={"width": 1280, "height": 800})
    context.route("**/*", fixture)
    page = context.new_page()
    page.clock.install(time=start)
    page.clock.pause_at(start + timedelta(minutes=1))
    page.goto(site)
    assert page.evaluate("studioSession.ready()")
    assert page.evaluate("!StudioScreenLinks.desktop && studioWorkIsIdle()")
    stamp = "d" * 24
    page.clock.fast_forward(14*60000)
    assert not probes
    for n in (1, 2):
        with page.expect_request(lambda req: req.method == "HEAD", timeout=5000):
            page.clock.fast_forward(60000 if n == 1 else 30000)
        for _ in range(100):
            if probes:
                break
            page.wait_for_timeout(10)
        assert len(probes) == 1
        if n == 1:
            with page.expect_response(lambda res: res.request.method == "HEAD"):
                probes.pop().fulfill(status=204, headers={"X-AVA-Release": stamp})
            assert loads == ["c" * 24]
        else:
            with page.expect_event("load", timeout=20000):
                probes.pop().fulfill(status=204, headers={"X-AVA-Release": stamp})
    assert loads == ["c" * 24, stamp] and not probes and not errors, (loads, errors)
    browser.close()

print("PASS desktop idle reload, active work, late input, failed probes and reload throttling")
