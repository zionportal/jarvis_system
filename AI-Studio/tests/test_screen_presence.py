"""Desktop lamp lifecycle with the real Jupiter broker and synthetic receivers."""
import json
import os
import secrets
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

test = Path(__file__).with_name("test_radar_ui.py")
g = {"__file__": str(test)}
exec(compile(test.read_text(encoding="utf8").split('\nwith f["sync_playwright"]()', 1)[0],
             str(test), "exec"), g)
f, site, expect = g["f"], g["site"], g["expect"]
if site != "https://studio.test/":
    raise ValueError("Use only the intercepted local fixture.")
sys.path.insert(0, str(test.resolve().parents[1] / "bridge"))
from screen_pair import Invitations

mic = None
if "--local-voice" in sys.argv:
    from display_voice import DisplayVoice
    mic = DisplayVoice(site)

clock = 0
broker = Invitations(clock=lambda: clock, wait=0.02, ack=1)
viewers = {z: secrets.token_hex(32) for z in ("tv", "tablet")}
errors, calls = [], []
offline = False
lose_on_receipt = False
missing_clear = False


def call(**msg):
    return broker.handle(json.dumps(msg), site.rstrip("/"))


def receive(zone, after):
    for _ in range(30):
        message = call(op="listen", viewer=viewers[zone], zone=zone, after=after)
        if message["state"] != "idle":
            call(op="listen", viewer=viewers[zone], zone=zone, after=message["revision"])
            return message["state"]
    raise AssertionError("Missing receipt")


def route(r):
    global offline
    if r.request.url == site + "api/workspace":
        data = r.request.post_data_json
        if data["action"] == "jupiter-dictate" and mic:
            return mic.dictate(r, data)
        if data.pop("action") == "screen-pair":
            op, zone = data["op"], data.get("zone")
            calls.append(op)
            if op == "presence" and offline:
                return r.fulfill(status=503, json={"error": "Unavailable"})
            if op == "start":
                data.update(host=secrets.token_hex(16), code=f"{secrets.randbelow(10**8):08d}")
                assert call(**data)["state"] == "ok"
                return r.fulfill(json=dict(code=data["code"], host=data["host"]))
            if op in ("approve", "show", "clear"):
                if missing_clear and zone == "tv" and op == "clear":
                    return r.fulfill(status=410, json={"error": "Lost"})
                if op == "show" and not data["reviewed"] and broker.rows[zone].get("reset"):
                    assert call(**data)["state"] == "reset"
                    return r.fulfill(json=dict(ok=False, reset=True))
                if op == "show" and lose_on_receipt:
                    # Delay receipt until the desktop observes an interruption.
                    offline = True
                    page.evaluate("window.dispatchEvent(new Event('offline'))")
                    offline = False
                with ThreadPoolExecutor(1) as pool:
                    receipt = pool.submit(receive, zone, broker.rows[zone]["revision"])
                    result = call(**data)
                    assert result["state"] == "ok"
                    assert receipt.result() == {"approve": "ready", "show": "show", "clear": "clear"}[op]
                return r.fulfill(json={"ok": True})
            reply = call(**data)
            if reply.pop("state") != "ok":
                return r.fulfill(status=410, json={"error": "Ended"})
            return r.fulfill(json=reply)
    return g["route"](r)


def shot(name):
    out = os.environ.get("SCREENS_TEST_SHOTS")
    if out:
        assert not q(".sc-number, #screens-details canvas").count()
        page.mouse.move(0, 0)
        page.evaluate("document.fonts.ready")
        page.screenshot(path=str(Path(out) / (name + ".png")), animations="disabled")


def lamp(zone, shade):
    expect(q(f"[data-light={zone}]")).to_have_attribute("data-state", shade)


def connect(zone):
    q(f"[data-light={zone}]").click()
    q("[data-sc=pair]").click()
    expect(q(".sc-number")).to_be_visible()
    result = call(op="join", zone=zone, viewer=viewers[zone], code=broker.rows[zone]["code"])
    expect(q(".sc-number")).to_have_text(result["verify"])
    lamp(zone, "attention")
    assert not any("frame" in row for row in broker.rows.values())
    q("[data-sc=approve]").click()
    lamp(zone, "ready")
    expect(q(f"[data-zone={zone}] .sc-state")).to_have_text("Ready")
    q("[data-sc=close]").click()


with f["sync_playwright"]() as p:
    browser = p.chromium.launch(args=["--use-fake-device-for-media-stream"] if mic else [])
    ctx = browser.new_context(viewport={"width": 1536, "height": 816}, reduced_motion="reduce",
                              user_agent="Mozilla/5.0 AI-BOX/1.0.4 Electron/42.0.0")
    ctx.route("**/*", route)
    page = ctx.new_page()
    page.set_default_timeout(8000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    q, ask = page.locator, f["navigate"]
    f.update(page=page, q=q)
    page.goto(site, wait_until="networkidle")
    expect(q("#screen-lights")).to_be_visible()
    lamp("jupiter", "ready")
    lamp("tv", "offline")
    lamp("tablet", "offline")
    assert calls == ["presence"]
    call(op="available", zone="tv")
    # Only the automatic desktop poll may notice the newly opened receiver.
    expect(q("[data-light=tv]")).to_have_attribute("data-state", "attention", timeout=16000)
    assert set(calls) == {"presence"} and not broker.rows
    shot("detected")
    q("[data-light=tv]").click()
    expect(q("#screens-details")).to_contain_text("waiting")
    shot("pair-view")
    q("[data-sc=close]").click()
    connect("tv")
    call(op="available", zone="tablet")
    page.evaluate("StudioScreenLinks.survey()")
    lamp("tablet", "attention")
    connect("tablet")
    shot("linked")
    q("[data-light=tablet]").click()
    shot("map")
    q("[data-sc=close]").click()
    for width, height in [(1280, 720), (1000, 650), (862, 560), (1536, 816)]:
        page.set_viewport_size(dict(width=width, height=height))
        f["fits"]("[data-light=tv]", "[data-light=tablet]", "[data-light=jupiter]")
    q("[data-radar]").click()
    expect(q(".mr-signal h4")).to_have_text("Winter travel")
    ask("Ava, what's connected?")
    msg = "Jupiter online. TV connected. Tablet connected."
    expect(q("#screens-note")).to_have_text(msg)
    page.evaluate("document.querySelector('#screens-note').hidden=true")
    if mic:
        mic.say(page, "Which displays are online?")
        expect(q("#screens-note")).to_have_text(msg)
        page.evaluate("document.querySelector('#screens-note').hidden=true")
        mic.say(page, "What's connected?")
    else:
        f["speak"]("Which displays are online?")
    expect(q("#screens-note")).to_have_text(msg)
    shot("status")
    assert "show" not in calls
    ask("Move this up")
    expect(q("#screens-prompt")).to_be_visible()
    ask("What's connected?")
    expect(q("#screens-prompt")).to_be_visible()
    assert "show" not in calls
    page.set_viewport_size({"width": 850, "height": 570})
    assert page.evaluate("""() => {
        const box=id=>document.getElementById(id).getBoundingClientRect();
        return box('screens-note').top > box('screens-prompt').bottom;
    }""")
    page.set_viewport_size({"width": 1536, "height": 816})
    ask("Cancel sharing")
    lose_on_receipt = True
    ask("Move this up")
    ask("Confirm sharing")
    lose_on_receipt = False
    expect(q("#screens-note")).to_contain_text("original view stayed")
    expect(q(".mr-board")).to_be_visible()
    expect(q("#screens-park")).to_be_hidden()
    page.evaluate("StudioScreenLinks.survey()")
    # A periodic refresh cannot replay an acknowledged selection after a reset.
    assert call(op="listen", zone="tv", viewer=viewers["tv"], after=0)["state"] == "clear"
    assert page.evaluate("""async () => {
      const l=StudioScreenLinks.get('tv');
      l.allow=true;
      try{await StudioScreenLinks.send(l,'show',l.frame);return false;}
      catch{return !l.frame&&!l.allow&&StudioScreenLinks.usable(l);}
    }""")
    ask("Show Market Radar on the tablet")
    ask("Confirm sharing")
    assert "frame" in broker.rows["tablet"]
    clock = 29
    call(op="listen", zone="tablet", viewer=viewers["tablet"], after=2)
    page.evaluate("StudioScreenLinks.survey()")
    lamp("tv", "attention")
    lamp("tablet", "ready")
    assert not page.evaluate("StudioScreenLinks.usable(StudioScreenLinks.get('tv'))")
    offline = True
    page.evaluate("StudioScreenLinks.survey()")
    lamp("jupiter", "unknown")
    lamp("tablet", "unknown")
    offline = False
    page.evaluate("StudioScreenLinks.survey()")
    missing_clear = True
    ask("Clear both screens")
    expect(q("#screens-note")).to_have_text("Clear not confirmed on TV.")
    assert "frame" not in broker.rows["tablet"]
    lamp("tv", "offline")
    lamp("tablet", "ready")
    assert not page.evaluate("!!StudioScreenLinks.get('tv')")
    assert calls.count("approve") == 2 and calls.count("clear") == 2
    page.evaluate("studioSession.logout()")
    expect(q("#screen-lights")).to_be_hidden()
    expect(q("#screens-status")).to_be_hidden()
    assert not errors and not f["other"] and not g["errors"]
    browser.close()
print("Automatic discovery, independent approvals, command parity, signal loss and logout passed")
