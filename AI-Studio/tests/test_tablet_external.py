"""Offline tablet smoke test for the full Studio opened by External."""
from pathlib import Path

# Share the existing Studio fixture and its synthetic account and Radar responses.
fixture = Path(__file__).with_name("test_radar_ui.py")
studio = {"__file__": str(fixture)}
exec(compile(fixture.read_text(encoding="utf-8").split('\nwith f["sync_playwright"]()', 1)[0],
             str(fixture), "exec"), studio)
f, expect = studio["f"], studio["expect"]


def check(browser, width, height):
    context = browser.new_context(has_touch=True, is_mobile=True,
                                  viewport={"width": width, "height": height},
                                  reduced_motion="reduce", service_workers="block")
    try:
        context.route("**/*", studio["route"])
        page = context.new_page()
        page.set_default_timeout(8000)
        page.on("pageerror", lambda _: studio["errors"].append("page error"))
        q = page.locator
        f.update(page=page, q=q)
        page.goto(studio["site"], wait_until="networkidle")
        q("[data-radar]").tap()
        expect(q(".mr-heading")).to_be_visible()
        expect(q(".mr-list button")).to_have_count(8)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        q("[data-page=account]").tap()
        q("#screens-open").tap()
        expect(q("#studio-screens")).to_be_visible()
        assert q("#studio-screens").evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        assert not studio["errors"]
        print("PASS: full Studio touch navigation with synthetic sign-in", width, height)
    finally:
        context.close()


if __name__ == "__main__":
    with f["sync_playwright"]() as pw:
        browser = pw.chromium.launch()
        try:
            check(browser, 1280, 800)
            check(browser, 800, 1280)
        finally:
            browser.close()
