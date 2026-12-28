"""Render the two text-free Events backdrops from the shared Samsung SVG and CSS.
Uses an existing Playwright test environment. No runtime network or personal data.
"""
from pathlib import Path

from playwright.sync_api import sync_playwright

STUDIO = Path(__file__).resolve().parents[1]


def build():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(offline=True, reduced_motion="reduce", device_scale_factor=1)
        page.set_content('<!doctype html><html><body><main class="sv-screen"></main></body></html>')
        page.add_style_tag(path=str(STUDIO / "screen-view.css"))
        page.add_script_tag(path=str(STUDIO / "screen-view.js"))
        page.add_style_tag(content="""
            html,body {margin:0}
            .sv-screen::before,.sv-screen::after {display:none}
            .sv-ag-stage .sv-ag-feature {
                position:fixed!important; inset:0!important; margin:0!important;
                width:100vw!important; height:100vh!important;
                border:0!important; border-radius:0!important; padding:0!important
            }
            .sv-ag-feature > :not(.sv-coast) {display:none!important}
        """)
        for name, variant, width, height in (
                ("events.jpg", "focus", 1116, 716), ("events-wide.jpg", "stack", 1708, 528)):
            page.set_viewport_size(dict(width=width, height=height))
            page.evaluate("""variant => {
                const scene = document.createElement('div');
                scene.className='sv-ag-stage';
                scene.dataset.variant=variant;
                const view=StudioScreenView.eventsPreview();
                const hero=view.panel.querySelector('.sv-ag-feature');
                view.stop();
                scene.append(hero);
                document.querySelector('main').replaceChildren(scene);
            }""", variant)
            target = page.locator('.sv-ag-feature')
            assert target.locator('svg.sv-coast').count() == 1 and not target.inner_text().strip()
            assert target.bounding_box() == dict(x=0, y=0, width=width, height=height)
            dest = STUDIO / "roku" / "images" / name
            target.screenshot(path=str(dest), quality=94, type='jpeg', animations='disabled')
            print(dest.name, width, height, dest.stat().st_size)
        browser.close()


if __name__ == '__main__':
    build()
