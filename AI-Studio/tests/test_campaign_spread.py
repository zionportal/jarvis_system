"""Visible Explode snapshots. Local fixture providers and test-only project records."""
from copy import deepcopy
import json
from pathlib import Path

fixture = Path(__file__).with_name("test_campaign_inquiry.py")
env = {"__file__": str(fixture)}
exec(compile(fixture.read_text(encoding="utf-8").split('\nwith g["sync_playwright"]() as pw:', 1)[0],
             str(fixture), "exec"), env)
g, f, expect = (env[key] for key in ("g", "f", "expect"))
f["site"] = "https://studio.test/"
first = g["campaign"]
word = first["data"]["keywords"][0]
word["angles"][0]["note"] = "Private campaign note"
assets = word["angles"][0]["assets"]
for kind, day, state in (("video", "2027-01-07", "planned"), ("thumb", "2027-01-01", "ready"),
                         ("article", "2027-01-05", "draft"), ("audio", "", "planned")):
    assets[kind] = dict(title="Hidden headline", body="Private copy", day=day, status=state, refs=[], style=0)
second = deepcopy(first)
second["id"] = "other-campaign"
second["data"]["keywords"] = [dict(term="island map", ranks=[dict(day="2026-10-11", position=8),
    dict(day="2026-11-09", position=6)], angles=[dict(question="Which route?", note="", assets={})])]
reads = []


def route(r):
    if not r.request.url.startswith(f["site"]):
        return r.abort()
    if r.request.method == "POST":
        body = r.request.post_data_json
        reads.append(body.get("action"))
        if body.get("action") == "campaign-briefing":
            return r.fulfill(json={"info": env["info"], "organic": env["report"]})
    return env["handle"](r)


with g["sync_playwright"]() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 720}, reduced_motion="reduce")
    page.set_default_timeout(6500)
    q = page.locator
    f["page"], f["q"] = page, q
    page.route("**/*", route)
    page.on("pageerror", lambda e: env["errors"].append(str(e)))
    ask = f["navigate"]

    def spread():
        return page.evaluate("StudioScreenContent.campaignSpread()")

    def text(value):
        return json.dumps(value, ensure_ascii=False)

    page.goto(f["site"], wait_until="networkidle")
    assert spread() is None
    title = f["folder"]["title"]
    # Named opens use the saved report. Gathering restores normal project reads.
    assert page.evaluate("name => studioCabinet.openSpread(name)", title)["ok"]
    assert spread()["title"] == title
    assert reads.count("campaign-briefing") == 1
    assert not {"campaign-baseline", "cabinet-files"}.intersection(reads)
    ask("Gather")
    expect(q(".rankBlock b")).to_have_text("#5")
    assert "campaign-baseline" in reads and "cabinet-files" in reads
    g["additional"].append(second)
    page.reload(wait_until="networkidle")
    q('[data-page="cabinet"]').click()
    q(".cb-desk .cb-file").click()
    expect(q(".rankBlock b")).to_have_text("#5")
    assert spread() is None
    ask("Explode")
    expect(q(".cp-board")).to_be_visible()
    before = list(reads)
    board = spread()
    assert board and set(board) == {"title", "key", "top", "right"}
    assert board == spread() and reads == before
    assert board["title"] == board["right"]["title"] == board["top"]["title"] == title
    for side in ("top", "right"):
        frame = board[side]
        assert frame["kind"] == "campaign" and 1 <= len(frame["sections"]) <= 3
        assert first["title"] in frame["subtitle"]
        assert all(0 < len(s["lines"]) <= 6 for s in frame["sections"])
    top, right = text(board["top"]), text(board["right"])
    assert all(v in top for v in ("River City", word["term"], "SerpClean", "2025-01-02", "Sources disagree"))
    assert all(v in right for v in ("1 of 4 saved items ready", "Unscheduled", "Voice-over", "Thumbnail"))
    assert board["right"]["sections"][0]["lines"] == ["Blog article", "Draft · 2027-01-05"]
    assert "SerpClean" not in right and "Blog article" not in top
    for forbidden in ("Private copy", "Hidden headline", "Private campaign note", "Lighthouse.pdf",
                      "https:", "campaign-fixture", "other-campaign", "Check dates", "Pinterest pin"):
        assert forbidden not in text(board)

    q(".tracking .key").nth(1).evaluate("el => el.hidden = true")
    assert env["terms"][1] not in text(spread())
    for selector in (".tracking", ".tracking .key.sel", ".plan", ".cp-surface"):
        el = q(selector)
        el.evaluate("el => el.hidden = true")
        assert spread() is None
        el.evaluate("el => el.hidden = false")
    ask("Gather")
    assert spread() is None
    ask("Explode")
    assert spread()["key"] == board["key"]
    ask("Edit script")
    expect(q("dialog.cp-dialog[open]")).to_be_visible()
    assert spread() is None
    ask("Cancel")
    q(".cp-choose").click()
    q('[data-act="chooseCampaign-1"]').click()
    assert spread() is None
    ask("Explode")
    expect(q(".key.sel")).to_contain_text("island map")
    other = spread()
    assert other["key"] != board["key"] and other["title"] == title
    assert all(v in text(other["top"]) for v in ("Manual", "2026-11-09", "#6", "↑ 2"))
    assert "No saved deliverables" in text(other["right"]) and word["term"] not in text(other)
    q(".cp-choose").click()
    q('[data-act="chooseCampaign-0"]').click()
    ask("Explode")
    expect(q(".rankScore strong")).to_have_text("#5")
    assert spread()["key"] == board["key"]
    ask("Select keyword four")
    ask("Build a top three plan")
    expect(q(".rp-focus .studioStat")).to_have_text("Private draft")
    assert spread() is None
    ask("Save plan")
    expect(q(".rp-focus .studioStat")).to_have_text("Saved")
    steps = first["data"]["keywords"][3]["rankPlan"]["steps"]
    plan = spread()
    assert plan["key"] == board["key"] and "Top 3 plan" in text(plan["right"])
    assert steps[0]["title"] in text(plan["right"]["sections"][0])
    assert steps[0]["detail"] not in text(plan)
    ask("Complete step one")
    assert spread() is None
    browser.close()
    assert not env["errors"] and not g["network_attempts"]
    print("Explode snapshots passed for visible campaigns, saved actions and display isolation")
