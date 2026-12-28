"""Jupiter-only Events proof viewer. No listener, desktop capture or third-party APIs."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import sys
import time

HERE = Path(__file__).resolve().parent
SITE = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import roku_package
import roku_updates as roku
import screen_pair as pair
import tablet

DEVICES = ("tv", "tablet", "laptop")
NAMES = ("Focus", "Agenda", "Wide", "Columns")


def check_tv(home, host, fingerprint):
    """Only the enrolled, foreground AVA developer app showing our fixed sample."""
    if tablet.screen_context()["views"]["tv"] != "events-sample":
        raise ValueError()
    status = json.loads(roku._read(home / roku.STATUS, 2048))
    package = roku._read(home / roku.PACKAGE, roku.MAX_BYTES)
    version = roku_package.release_version(package)
    if (status.get("state") != "installed" or version < (1, 0, 11) or
            status.get("release") != hashlib.sha256(package).hexdigest() or
            status.get("version") != ".".join(map(str, version))):
        raise ValueError()
    roku._verify(host, fingerprint)
    if roku._slot(host) != version:
        raise ValueError()
    active = roku._query(host, "active-app")
    apps = active.findall("app")
    if (active.findall("screensaver") or len(apps) != 1 or
            apps[0].get("id") != "dev" or apps[0].text != "AVA Display"):
        raise ValueError()


def capture_tv():
    # A separate, explicit flag is required for each capture session. No
    # integration with the keyboard, input selector, camera or general screen.
    if tablet.screen_context()["views"]["tv"] != "events-sample":
        raise ValueError()
    home = Path(os.environ["LOCALAPPDATA"]) / "AI-Studio"
    sys.path.insert(0, str(Path.home() / "OneDrive/Desktop/DOT/OS"))
    try:
        import account_store
    finally:
        sys.path.pop(0)
    sealed = roku._read(home / roku.PROFILE, 8192)
    host, fingerprint, password = json.loads(account_store.protect(sealed, decrypt=True))
    check_tv(home, host, fingerprint)
    reply = roku._developer(host, password, "/plugin_inspect", action="Screenshot")
    if b"Screenshot ok" not in reply or b"pkgs/dev.jpg" not in reply:
        raise ValueError()
    jpeg = roku._developer(host, password, "/pkgs/dev.jpg")
    check_tv(home, host, fingerprint)
    if not jpeg.startswith(b"\xff\xd8\xff") or not jpeg.endswith(b"\xff\xd9"):
        raise ValueError()
    return jpeg


def display_labels(only_tablet=False):
    """Consult only the authenticated local broker, no general device access."""
    try:
        views = tablet.screen_context()["views"]
    except Exception:
        return {}, {}
    try:
        samples = tablet.review_context()["samples"]
    except Exception:
        samples = {}
    zones = ("tablet",) if only_tablet else DEVICES
    visible = {z: views[z] for z in zones}
    recent = {}
    for z, r in samples.items():
        if z in visible and visible[z] == (pair.DESK_VIEWS[r[1]] if z == "laptop" else "events-sample"):
            recent[z] = r
    return visible, recent


def data_url(blob, mime="png"):
    return "data:image/" + mime + ";base64," + base64.b64encode(blob).decode("ascii")


def render(ctx, zone, index, run, width, height):
    """Replay only the three public sample appointments with the shipping renderer."""
    if (zone not in ("laptop", "tablet") or index not in range(4) or
            width * height > 8500000 or not (300 <= width <= 4900 and 270 <= height <= 3900)):
        raise ValueError()
    page = ctx.new_page()
    try:
        page.set_viewport_size(dict(width=width, height=height))
        page.set_default_timeout(4500)
        if zone == "tablet":
            page.set_content('<!doctype html><body data-zone="tablet"><main id="screen"></main></body>')
            for asset in ("screen-view.css", "screen-receiver.css"):
                page.add_style_tag(path=SITE / asset)
        else:
            page.set_content('<!doctype html><body class="overview-mode resting-mode"><main id="overview-page">'
                             '<section class="sv-screen rd-review"></section></main></body>')
            page.add_style_tag(content='*{box-sizing:border-box} body{background:#040d18;color:#effcff;margin:0}'
                                       'body,button{font-family:"Segoe UI",system-ui,sans-serif}')
            for asset in ("screen-view.css", "resting.css"):
                page.add_style_tag(path=SITE / asset)
        page.add_script_tag(path=SITE / "screen-view.js")
        page.evaluate("""({zone, frame, index, run}) => {
            if (zone === 'tablet') {
                if (!StudioScreenView.render(document.querySelector('#screen'),frame,'tablet')) throw Error();
            } else {
                const close = document.createElement('button');
                close.textContent='×';
                close.className='rd-review-close';
                document.querySelector('.rd-review').append(StudioScreenView.eventsPreview().panel,close);
            }
            document.querySelectorAll('.sv-ag-tab')[index].click();
            if (run) document.querySelector('.sv-ag-head .sv-ag-play').click();
        }""", dict(zone=zone, frame=pair.events_sample_v1(), index=index, run=run))
        page.wait_for_function("document.querySelector('.sv-ag-stage')?.dataset.painted === 'yes'")
        page.evaluate("document.fonts.ready")
        rects = page.evaluate("StudioScreenView.reviewGeometry(document.body)")
        if not rects or rects[0] != index:
            raise ValueError()
        return page.screenshot(animations="disabled"), rects[5:]
    finally:
        page.close()


def snapshot(ctx, index=None, capture=False, tablet_only=False):
    """A snapshot is point-in-time evidence, never an indefinitely live feed."""
    demo = index is not None
    rows = {}
    jpeg = None
    if demo:
        views, samples = {}, {}
    else:
        views, samples = display_labels(tablet_only)
        if capture and not tablet_only and views.get("tv") == "events-sample":
            try:
                jpeg = capture_tv()
                views, samples = display_labels(tablet_only)
                if views.get("tv") != "events-sample":
                    jpeg = None
            except Exception:
                jpeg = None
    taken = time.time()
    for zone in (("tablet",) if tablet_only else DEVICES):
        row = rows[zone] = {"source": "No image", "note": "No recent sample report"}
        record = samples.get(zone)
        if zone == "tv" and jpeg:
            row.update(image=data_url(jpeg, "jpeg"), source="Roku app capture",
                       note="AVA Display on the enrolled TV")
        if not demo and not record:
            if zone in views and not row.get("image"):
                row["note"] = ("Sample acknowledged · awaiting layout" if views[zone].startswith("events-")
                               else "No Events sample · " + views[zone])
            continue
        if demo:
            if zone == "tv":
                row.update(source="TV excluded", note="Offline comparison · no device access")
                continue
            w, h = (1280, 800) if zone == "tablet" else (1376, 770)
            n, run, age = index, 1, None
        else:
            age, n, run = record[:3]
            row.update(age=age)
            if zone != "tv":
                w, h = record[3:5]
        row.update(letter="ABCD"[n], variant=NAMES[n], playing=bool(run))
        if zone == "tv":
            if not jpeg:
                row.update(source="Receiver report", note="App capture unavailable" if capture else "Capture off")
            continue
        row.update(size=[w, h])
        try:
            image, coords = render(ctx, zone, n, run, w, h)
            if demo:
                row.update(source="Offline preview", note="Example viewport")
            else:
                if len(coords) != len(record[6:]):
                    raise ValueError()
                delta = max(abs(a-b) for a, b in zip(coords, record[6:]))
                row.update(source="Measured replay", delta=delta,
                           note="Boxes match within 2 px" if delta <= 2 else "Layout differs by up to %d px" % delta)
            row["image"] = data_url(image)
        except Exception:
            row.update(source="Preview unavailable", note="Viewport could not be reproduced")
    return dict(taken=time.strftime("%X", time.localtime(taken)), demo=demo, rows=rows)


def present(page, state):
    page.evaluate("state=>draw(state)", state)
    page.evaluate("Promise.all([...document.querySelectorAll('main img')].map(img=>img.decode()))")
    for device, entry in state["rows"].items():
        print(device, *[entry.get(k, "") for k in ("letter", "source", "size", "note")], flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", type=Path, help="Save one new PNG outside the source tree")
    parser.add_argument("--tablet-only", action="store_true", help="Limit the review to Samsung")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--demo", choices="ABCD", help="Offline browser sample. No device access.")
    mode.add_argument("--capture-tv", action="store_true", help="Allow the Roku AVA Events frame only")
    args = parser.parse_args()
    if args.tablet_only and args.capture_tv:
        parser.error("TV capture conflicts with tablet-only mode")
    if args.snapshot:
        path = args.snapshot.absolute()
        if (path.suffix.lower() != ".png" or path.exists() or path.is_symlink() or
                path.resolve() != path or not path.parent.is_dir() or SITE.parent in path.parents):
            parser.error("Choose a new PNG outside the checkout")
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=bool(args.snapshot))
        sizing = {"viewport": {"width": 1580, "height": 944}} if args.snapshot else {"no_viewport": True}
        ctx = browser.new_context(offline=True, **sizing)
        ctx.set_default_timeout(9000)
        ctx.route("**/*", lambda route: route.abort())
        page = ctx.new_page()
        page.set_content((HERE / "viewer.html").read_text("utf-8"))
        if args.demo:
            page.evaluate("document.querySelector('#read').hidden=true")
        choice = args.demo or "read"
        while not page.is_closed():
            state = snapshot(ctx, None if choice == "read" else "ABCD".index(choice),
                             args.capture_tv, args.tablet_only)
            if page.is_closed():
                break
            present(page, state)
            if args.snapshot:
                raw = page.screenshot(full_page=True, animations="disabled")
                with path.open("xb") as output:
                    output.write(raw)
                break
            # No timer or monitor. Only a deliberate click rechecks the broker.
            try:
                choice = page.evaluate("offline=>selectView(offline)", bool(args.demo))
            except Exception:
                if page.is_closed() or not browser.is_connected():
                    break
                raise
            if choice not in ("A", "B", "C", "D", "read") or (args.demo and choice == "read"):
                break
        browser.close()


if __name__ == "__main__":
    main()
