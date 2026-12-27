"""Use the real Studio shell with synthetic owner data and a simulated recording."""
from pathlib import Path
import os

fixture = Path(__file__).with_name("test_cabinet_ui.py")
f = {"__file__": str(fixture)}
exec(compile(fixture.read_text(encoding="utf-8").split("\nwith sync_playwright() as pw:", 1)[0],
             str(fixture), "exec"), f)
expect, site = f["expect"], f["site"]
ops, errors = [], []
sources = [dict(id=k, hours=24, enabled=True, revision=1, watchlist=[], pending=False, failed=False, matches=0,
                lastCheck="2026-12-26T16:10:00Z" if k != "x" else None, nextCheck="2026-12-27T16:10:00Z",
                signals=[]) for k in ("trends", "pinterest", "google", "bing", "youtube", "instagram", "x", "amazon")]
sources[0]["signals"] = [dict(title=title, detail="US trending searches", url="https://trends.google.com/trends/explore?q="+str(i),
                         publishedAt="2026-12-26T12:00:00Z", match=False)
                         for i, title in enumerate(["Winter travel", "Family recipe book", "The perfect design"])]
offline = False


def route(request):
    if request.request.url.split("?")[0] == site+"api/workspace":
        body = request.request.post_data_json
        action = body["action"]
        if action == "market-radar":
            if offline:
                return request.fulfill(status=503, json=dict(error="Unavailable"))
            r = body["request"]
            ops.append(r)
            op = r["op"]
            if op != "read":
                row, = [s for s in sources if s["id"] == r["id"]]
                if op != "refresh":
                    assert r["revision"] == row["revision"]
                    row["revision"] += 1
                if op == "configure":
                    row.update(watchlist=r["watchlist"], hours=r["hours"], enabled=r["enabled"])
                if op == "capture":
                    row["signals"].insert(0, dict(title=r["title"], detail=r["detail"], url=r["url"], match=False,
                                                 manual=True, publishedAt="2026-12-26T20:00:00Z"))
            return request.fulfill(json={"notice": "" if op == "read" else "saved", "sources": sources})
        if action == "cabinet-list":
            return request.fulfill(json=dict(folders=[dict(cabinet="Research", title="Research Desk", id="research", summary="Read")]))
        if action == "cabinet-open" and body["folderId"] == "research":
            return request.fulfill(json={"items": []})
        if action in ("cabinet-add", "cabinet-update", "generate", "write"):
            errors.append(action)
            return request.abort()
    return f["handle"](request)


with f["sync_playwright"]() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1536, "height": 730}, reduced_motion="reduce")
    page.set_default_timeout(5000)
    q = page.locator
    f.update(page=page, q=q)
    page.route("**/*", route)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(site, wait_until="networkidle")
    ask, say = f["navigate"], f["speak"]
    q("[data-radar]").click()
    page.mouse.move(650, 55)
    expect(q(".mr-list button")).to_have_count(8)
    expect(q("[data-radar]")).to_have_attribute("aria-current", "page")
    expect(q(".mr-signal h4")).to_have_text("Winter travel")
    expect(q(".mr-list [aria-pressed=true]")).to_have_count(1)
    expect(q(".mr-heading h1")).to_be_focused()
    for width, height in [(1920, 900), (1280, 720), (1024, 720), (390, 844), (360, 640)]:
        page.set_viewport_size(dict(width=width, height=height))
        expect(q(".mr-heading")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        if os.getenv("RADAR_FIXTURE_SCREENSHOTS"):
            page.screenshot(path=str(Path(os.environ["RADAR_FIXTURE_SCREENSHOTS"])/f"radar-{width}.png"))
    page.set_viewport_size(dict(width=1440, height=900))
    say("Next signal")
    expect(q(".mr-signal h4")).to_have_text("Family recipe book")
    ask("Investigate signal one")
    expect(q(".cb-study-edit")).to_be_visible()
    expect(q(".cb-study-edit [data-study-field=url]")).to_have_value(sources[0]["signals"][0]["url"])
    expect(q(".cb-study-edit [data-study-field=verified]")).not_to_be_checked()
    ask("Cancel")
    ask("Back to Market Radar")
    expect(q(".mr-signal h4")).to_have_text("Winter travel")
    ask("Show Pinterest trends")
    expect(q(".mr-focus h2")).to_have_text("Pinterest")
    say("Edit watchlist")
    expect(q(".radar-editor")).to_be_visible()
    ask("Set topics to art and travel")
    expect(q("[name=topics]")).to_have_value("art, travel")
    ask("Set frequency to every two days")
    expect(q("[name=rate]")).to_have_value("48")
    ask("Set next check to tomorrow at 10 AM")
    assert q("[name=next]").input_value().endswith("T10:00")
    q("[data-study]").click()
    expect(q(".radar-editor")).to_be_visible()
    ask("Save watchlist")
    expect(q(".mr-terms li")).to_have_count(2)
    expect(q(".mr-terms button").first).to_have_attribute("aria-label", "Look up topic 1 on Pinterest · art")
    assert ops[-1]["next"] and ops[-1]["hours"] == 48
    ask("Show X")
    expect(q("[data-mr=review]")).to_be_visible()
    ask("Mark reviewed")
    expect(q(".radar-editor h2")).to_have_text("Confirm review")
    page.keyboard.press("Escape")
    assert not any(r["op"] == "review" for r in ops)
    ask("Add signal")
    ask("Set title to A new product")
    ask("Set observation to Check demand")
    ask("Save signal")
    expect(q(".mr-signal h4")).to_have_text("A new product")
    assert ops[-1]["op"] == "capture"
    ask("Show Amazon best sellers")
    expect(q(".mr-site")).to_have_attribute("href", "https://www.amazon.com/Best-Sellers/zgbs")
    expect(q("[data-mr=review]")).to_be_hidden()
    q("[data-mr=close]").click()
    expect(q("#market-radar")).to_have_count(0)
    say("Open marketing scanner")
    expect(q(".mr-signal h4")).to_have_text("Winter travel")
    offline = True
    ask("Refresh source")
    expect(q(".mr-notice")).to_contain_text("unavailable")
    expect(q(".mr-signal h4")).to_have_text("Winter travel")
    offline = False
    ask("Refresh radar")
    expect(q(".mr-notice")).to_be_hidden()
    page.keyboard.press("Escape")
    expect(q("#market-radar")).to_have_count(0)
    assert not errors, errors
    assert not f["writes"]
    browser.close()
    print("PASS: radar dock, source selection, typed and spoken controls, forms, capture, outage, private research handoff")
