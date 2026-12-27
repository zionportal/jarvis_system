"""Offline Chromium checks with synthetic browser offers. Never install an app."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
site = "https://studio.test/"
manifest = json.loads((root / "ava.webmanifest").read_text())
assert manifest["name"] == manifest["short_name"] == "Ava"
assert manifest["id"] == manifest["start_url"] == manifest["scope"] == "/"
assert manifest["display"] == "standalone" and not manifest.get("prefer_related_applications")
assert {item["sizes"] for item in manifest["icons"]} == {"192x192", "512x512"}


def fixture(route):
    # Use the real markup and styles but keep every account and app service out.
    url = route.request.url
    if not url.startswith(site):
        return route.abort()
    name = url[len(site):] or "index.html"
    if name in ("index.html", "ava-install.js", "ava-192.png", "ava-512.png"):
        return route.fulfill(path=root / name)
    if name == "ava.webmanifest":
        return route.fulfill(path=root / name, content_type="application/manifest+json")
    if "/" not in name and name.endswith(".css") and (root / name).is_file():
        return route.fulfill(path=root / name)
    if name.endswith(".js"):
        return route.fulfill(body="", content_type="text/javascript")
    return route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(service_workers="block", reduced_motion="reduce")
    page.set_default_timeout(3000)
    page.route("**/*", fixture)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""
        // Suppress any genuine install event before the app receives it.
        window.addEventListener('beforeinstallprompt', e => {
          if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); }
        }, true);
        window.calls = 0;
        window.offer = outcome => {
          const event = new Event('beforeinstallprompt', {cancelable:true});
          event.prompt = async () => {
            calls++;
            if (outcome === 'error') throw Error('Stale prompt');
            return {outcome};
          };
          return !window.dispatchEvent(event);
        };
    """)

    def settings():
        page.goto(site)
        page.locator("body").evaluate("node => node.classList.remove('overview-mode')")
        page.locator("#account-page").evaluate("node => node.hidden = false")
        page.locator("#overview-page").evaluate("node => node.hidden = true")

    settings()
    assert page.locator("link[rel=manifest]").get_attribute("href") == "/ava.webmanifest"
    assert page.locator("meta[name=theme-color]").get_attribute("content") == manifest["theme_color"]
    for item in manifest["icons"]:
        assert item["type"] == "image/png"
        size = page.evaluate("""async src => {
          const icon = new Image();
          icon.src = src;
          await icon.decode();
          return icon.naturalWidth + 'x' + icon.naturalHeight;
        }""", item["src"])
        assert size == item["sizes"]

    button = page.locator("#ava-install")
    help_text = button.locator("small")
    expect(help_text).to_contain_text("Install page as app")
    button.click()
    expect(help_text).to_contain_text("address bar")
    for count, outcome in enumerate(["dismissed", "error", "accepted"]):
        assert page.evaluate("offer", outcome)
        assert page.evaluate("calls") == count
        button.click()
        assert page.evaluate("calls") == count + 1
        if outcome != "accepted":
            expect(help_text).to_contain_text("Install page as app")
            button.click()
            assert page.evaluate("calls") == count + 1
    expect(button).to_be_hidden()
    settings()
    assert page.evaluate("offer('accepted')")
    page.evaluate("dispatchEvent(new Event('appinstalled'))")
    expect(button).to_be_hidden()
    assert page.evaluate("calls") == 0
    page.add_init_script("""
      const media = window.matchMedia.bind(window);
      window.matchMedia = q => q === '(display-mode: standalone)' ? {matches:true} : media(q);
    """)
    settings()
    expect(button).to_be_hidden()
    assert not page.evaluate("offer('accepted')")
    assert page.evaluate("calls") == 0
    assert not errors, errors
    browser.close()

print("PASS Ava manifest, icons, install guide, one-use prompts and standalone mode")
