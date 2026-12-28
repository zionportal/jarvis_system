"""Offline round trip between StudioScreenLinks, Ava Display and the real broker."""
import asyncio
import json
import os
import re
import secrets
import sys
import time
from pathlib import Path

from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge"))
from screen_pair import Invitations

ORIGIN = "https://studio.test"
# Exercise the APK's actual enum probe, substituting only the intercepted origin.
java = (ROOT / "android/src/app/aibox/display/MainActivity.java").read_text(encoding="utf-8")
probe = java.split("String VIEWER_STATE = ", 1)[1].split('";', 1)[0] + '"'
assert probe.count(" + VIEWER + ") == 1
probe = probe.replace('" + VIEWER + "', ORIGIN + "/screen.html")
VIEWER_STATE = "".join(json.loads(part) for part in re.findall(r'"(?:\\.|[^"\\])*"', probe))
ASSETS = {"screen.html", "screen-receiver.js", "screen-view.js", "screen-links.js",
          "screen-receiver.css", "screen-view.css", "screen-icon.svg", "screen.webmanifest"}
LAPTOP = """<!doctype html><script src="/screen-links.js"></script><script>
window.studioSession = {signedIn:true, async request(action, body) {
  const response = await fetch('/api/workspace', {method:'POST',
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({action,...body})});
  if (!response.ok) throw Error('Display request failed');
  return response.json();
}};
const links = StudioScreenLinks, link = () => links.get('tablet');
</script>"""


async def exercise(browser, direct=False):
    broker = Invitations(wait=3, ack=4)
    host, viewer, grant = secrets.token_hex(16), secrets.token_hex(32), secrets.token_hex(24)
    identity = dict(owner=secrets.token_hex(32), device=secrets.token_hex(32), until=int(time.time())+600)
    if direct:
        broker.saved['tablet'] = identity
    errors, left = [], asyncio.Event()
    transient = asyncio.Event()
    resume = asyncio.Event()

    async def intercept(route):
        req = route.request
        path = req.url.removeprefix(ORIGIN + "/")
        if req.method == "GET" and path == "laptop":
            return await route.fulfill(content_type="text/html", body=LAPTOP)
        if req.method == "GET" and path in ASSETS:
            return await route.fulfill(path=ROOT / path)
        if req.method != "POST" or path not in {"api/workspace", "api/display"}:
            errors.append("unexpected request")
            return await route.abort()

        msg = req.post_data_json
        op = msg["op"]
        owner = path == "api/workspace"
        if owner:
            assert msg.pop("action") == "screen-pair"
            if direct and op in ("presence", "resume"):
                msg["owner"] = identity["owner"]
                if op == "resume":
                    msg["host"] = host
                row = broker.handle(json.dumps(msg), ORIGIN)
                assert row.pop("state") == "ok"
                return await route.fulfill(json={"host":host} if op == "resume" else row)
            assert msg["zone"] == "tablet"
            if op == "start":
                msg.update(host=host, code=f"{secrets.randbelow(10**8):08d}")
        else:
            assert not {"cookie", "authorization", "referer"}.intersection(await req.all_headers())
            if op == "available":
                assert msg == {"op": "available", "zone": "tablet"}
                if direct:
                    # Simulate the service verifying a previously saved Home ticket.
                    assert req.headers.get("x-ava-home") == "1"
                    hello = dict(op="hello", zone="tablet", device=identity["device"], viewer=viewer,
                                 until=identity["until"], temporary=False)
                    assert broker.handle(json.dumps(hello), ORIGIN) == {"state":"connect"}
                    return await route.fulfill(json=dict(state="connect", ticket="saved", access=grant))
                return await route.fulfill(status=204)
            assert op in {"join", "listen", "leave"}
            if op != "join":
                assert msg.pop("access") == grant
                msg["zone"] = "tablet"
            msg["viewer"] = viewer
        row = await asyncio.to_thread(broker.handle, json.dumps(msg), ORIGIN)
        if owner or op == "join":
            if row["state"] != "ok":
                return await route.fulfill(status=409, json={"error": "pairing rejected"})
            if op == "start":
                row = dict(host=host, code=msg["code"], qr=row["qr"])
            elif op == "join":
                row = dict(access=grant, verify=row["verify"])
            elif op == "check":
                row = dict(connected=bool(row.get("connected")), verify=row.get("verify"))
            else:
                row = {"ok": True}
        if op == "leave":
            left.set()
        # The broker has already recorded the clear receipt. Simulate a single
        # lost reply, then hold recovery until the tablet shows reconnecting.
        if not direct and op == "listen" and msg["after"] == 4 and not transient.is_set():
            transient.set()
            return await route.fulfill(status=503, json={})
        if op == "listen" and transient.is_set() and msg["after"] == 0:
            await asyncio.wait_for(resume.wait(), 5)
        await route.fulfill(json=row)

    async def open_page(path):
        agent = {"user_agent":"AI-BOX/1.0 Electron/42.0.0"} if direct and path == "laptop" else {}
        context = await browser.new_context(service_workers="block", reduced_motion="reduce", **agent,
                                            viewport=dict(width=1280, height=800),
                                            has_touch=path == "screen.html", is_mobile=path == "screen.html")
        await context.route("**/*", intercept)
        page = await context.new_page()
        page.set_default_timeout(6500)
        page.on("pageerror", lambda _: errors.append("page error"))
        await page.goto(ORIGIN + "/" + path)
        return page

    tablet = await open_page("screen.html")
    async def state(value):
        await tablet.wait_for_function(f"() => ({VIEWER_STATE}) === {value}")

    if direct:
        async def shot(name):
            if directory := os.environ.get("SCREENS_TEST_SHOTS"):
                await tablet.screenshot(path=Path(directory)/(name+".png"))

        def acknowledged():
            with broker.changed:
                return broker.changed.wait_for(lambda: broker.project({"op":"status"})["state"] == "ready", 5)

        # No laptop exists. Only the Samsung has loaded a page.
        await state(2)
        assert await asyncio.to_thread(acknowledged)
        assert broker.project({"op":"status"}) == dict(state="ready", controller="jupiter")
        await expect(tablet.locator("#jupiter-link")).to_be_visible()
        await shot("jupiter-connected")
        assert (await asyncio.to_thread(broker.project, {"op":"identify"}))["state"] == "ok"
        await state(1)
        await expect(tablet.locator("#screen")).to_contain_text("Sent directly from Jupiter.")
        await expect(tablet.locator("#jupiter-link")).to_be_hidden()
        await shot("jupiter-identify")
        assert (await asyncio.to_thread(broker.project, {"op":"clear"}))["state"] == "ok"
        await state(2)
        await expect(tablet.locator("#screen")).to_be_empty()
        await expect(tablet.locator("#jupiter-link")).to_be_visible()
        laptop = await open_page("laptop")
        await laptop.evaluate("links.survey()")
        await laptop.wait_for_function("links.usable(link())")
        assert broker.project({"op":"status"}) == dict(state="ready", controller="desktop")
        frame = dict(kind="day", title="From the laptop", subtitle="",
                     sections=[dict(title="Schedule", lines=["Planning"])])
        await laptop.evaluate("frame => links.send(link(), 'show', frame, true)", frame)
        await expect(tablet.locator("#screen")).to_contain_text("From the laptop")
        assert broker.project({"op":"identify"})["state"] == "busy"
        assert not errors
        await laptop.evaluate("links.send(link(), 'clear')")
        await state(2)
        await tablet.evaluate("document.getElementById('disconnect').click()")
        await asyncio.wait_for(left.wait(), 3)
        assert broker.project({"op":"status"}) == dict(state="offline", controller="none")
        await laptop.context.close()
        await tablet.context.close()
        return

    laptop = await open_page("laptop")
    await state(1)
    screen = tablet.locator("#screen")
    await laptop.evaluate("links.pair('tablet')")
    await expect(tablet.locator("#code")).to_be_hidden()
    await tablet.get_by_role("button", name="Use a code instead").tap()
    await tablet.locator("#code").fill(await laptop.evaluate("link().code"))
    await tablet.locator("#pair button").tap()
    await tablet.locator("#verify").wait_for()
    await laptop.wait_for_function("link()?.phase === 'verify'")
    match = await tablet.locator("#verify").text_content()
    assert len(match) == 4 and match == await laptop.evaluate("link().verify")
    assert await laptop.evaluate("""async () => {
      try { await links.send(link(), 'clear'); return false; } catch { return !link().ready; }
    }""")
    await expect(screen).to_be_empty()
    await laptop.evaluate("links.approve(link())")
    assert await laptop.evaluate("link().ready && link().verify === null")

    def receipt(revision):
        with broker.changed:
            row = broker.rows["tablet"]
            assert row["receipt"] == row["revision"] == revision

    receipt(2)
    await state(2)
    for revision, text in [(3, "First dispatch"), (5, "Second dispatch")]:
        frame = dict(kind="day", title="Fixture", subtitle="Test only",
                     sections=[dict(title="Schedule", lines=[text])])
        await laptop.evaluate("frame => links.send(link(), 'show', frame)", frame)
        receipt(revision)
        await state(1)
        for width, height in [(800, 1280), (1280, 800)]:
            await tablet.set_viewport_size(dict(width=width, height=height))
            await expect(screen.get_by_text(text, exact=True)).to_be_visible()
            await tablet.wait_for_function("""() => {
              const box = document.querySelector('.sv-screen[data-zone="tablet"]')?.getBoundingClientRect();
              return box?.width === innerWidth && box.height === innerHeight;
            }""")
        if revision == 3:
            await laptop.evaluate("links.send(link(), 'clear')")
            receipt(4)
            await expect(screen).to_be_empty()
            await state(3)
            resume.set()
            await state(2)
    await tablet.touchscreen.tap(16, 16)
    await tablet.locator("#disconnect").tap()
    await asyncio.wait_for(left.wait(), 3)
    await expect(screen).to_be_empty()
    await expect(tablet.locator("#code")).to_be_hidden()
    await expect(tablet.get_by_role("button", name="Use a code instead")).to_be_visible()
    assert not broker.rows and not errors


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        try:
            await asyncio.wait_for(exercise(browser), 30)
            await asyncio.wait_for(exercise(browser, direct=True), 30)
        finally:
            await browser.close()
    print("PASS: manual tablet, Jupiter projection without a desktop, late desktop handoff and receipts")


if __name__ == "__main__":
    asyncio.run(main())
