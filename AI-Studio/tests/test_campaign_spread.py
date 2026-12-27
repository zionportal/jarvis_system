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
rows = env["report"]["rows"]
rows[3]["history"] = [dict(day="2024-12-29", position=14, source="serpapi", depth=20),
                      dict(day="2024-12-30", position=7, source="serpclean", depth=20),
                      dict(day="2025-01-01", position=6, source="serpclean", depth=20)]
briefing = deepcopy(env["report"])
briefing["source"] = "serpapi"
briefing["rows"][0].pop("crossCheck")
briefing["rows"][0].update(position=None, title="", top=["guide.org", "trail.org", "lighthouse.org", "river.org", "city.org"])
env["reviews"].append(dict(env["reviews"][0], terms=[env["terms"][3]],
                           otherUrl="https://lighthouse.org/", otherName="Links https://lighthouse.org/"))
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
            return r.fulfill(json={"info": env["info"], "organic": briefing, "reviews": env["reviews"]})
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
    outside = spread()["top"]["sections"]
    assert outside[0]["lines"][:3] == ["Outside first 20", "No comparison", "SerpApi · 2025-01-02"]
    assert outside[1]["lines"][0] == "— · " + env["terms"][0]
    assert outside[3]["lines"] == ["#1 · Blue Ocean", "#2 · Smith & Smith"]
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
        assert frame["kind"] == "campaign"
        assert len(frame["sections"]) in ((6,) if side == "top" else (1, 2))
        assert first["title"] in frame["subtitle"]
        assert all(0 < len(s["lines"]) <= 12 for s in frame["sections"])
    top, right = text(board["top"]), text(board["right"])
    sections = board["top"]["sections"]
    assert [s["title"] for s in sections] == [word["term"], "Keyword watch", "Rank history", "Who’s ahead",
                                             "Next move", "Media status"]
    assert sections[0]["lines"] == ["#5", "Sources disagree", "SerpClean · 2025-01-02", "Older readings. Verify before acting."]
    assert sections[1]["lines"] == [f'{score} · {term}' for score, term in
                                     zip(["Conflict", "#1", "#3", "#4"], env["terms"])]
    assert sections[2]["lines"] == ["No comparable history"]
    assert sections[3]["lines"] == ["No verified comparisons"]
    assert sections[4]["subtitle"] == "Content plan"
    assert sections[4]["lines"] == ["Blog article", "Draft · 2027-01-05"]
    assert sections[5]["lines"] == ["Article · Draft", "Voice-over · Planned", "Short video · Planned"]
    assert all(v in top for v in ("River City", word["term"], "SerpClean", "2025-01-02", "Sources disagree"))
    assert all(v in right for v in ("1 of 4 saved items ready", "Unscheduled", "Voice-over", "Thumbnail"))
    assert board["right"]["sections"][0]["lines"] == ["Blog article", "Draft · 2027-01-05"]
    assert "SerpClean" not in right and "Thumbnail" not in top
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
    manual = other["top"]["sections"]
    assert manual[0]["lines"][:3] == ["#6", "Up 2", "Manual · 2026-11-09"]
    assert manual[1]["lines"] == ["#6 · island map"]
    assert manual[2]["lines"] == ["2026-10-11 · #8", "2026-11-09 · #6"]
    assert manual[3]["lines"] == ["No verified comparisons"]
    assert manual[4]["lines"] == ["No saved deliverables for this angle."]
    assert manual[5]["lines"] == ["Article · Not set", "Voice-over · Not set", "Short video · Not set"]
    assert "No saved deliverables" in text(other["right"]) and word["term"] not in text(other)
    q(".cp-choose").click()
    q('[data-act="chooseCampaign-0"]').click()
    ask("Explode")
    expect(q(".rankScore strong")).to_have_text("#5")
    assert spread()["key"] == board["key"]
    ask("Select keyword five")
    assert spread()["top"]["sections"][3]["lines"] == ["No verified comparisons"]  # Reviews for other terms.
    ask("Select keyword four")
    selected = spread()["top"]["sections"]
    assert selected[0]["lines"][:3] == ["#4", "Up 2", "SerpClean · 2025-01-02"]
    assert selected[1]["lines"][0] == "#4 · " + env["terms"][3]
    assert selected[2]["lines"] == ["2024-12-30 · #7", "2025-01-01 · #6", "2025-01-02 · #4"]
    assert selected[3]["lines"] == ["#1 · Blue Ocean", "#2 · Smith & Smith"]
    assert all(value not in text(selected) for value in ("Links", "https:", ".org", "Private", "Both pages"))
    ask("Build a top three plan")
    expect(q(".rp-focus .studioStat")).to_have_text("Private draft")
    assert spread() is None
    ask("Save plan")
    expect(q(".rp-focus .studioStat")).to_have_text("Saved")
    steps = first["data"]["keywords"][3]["rankPlan"]["steps"]
    plan = spread()
    assert plan["key"] == board["key"] and "Top 3 plan" in text(plan["right"])
    assert steps[0]["title"] in text(plan["right"]["sections"][0])
    assert plan["top"]["sections"][4]["subtitle"] == "Top 3 plan"
    assert plan["top"]["sections"][4]["lines"] == plan["right"]["sections"][0]["lines"]
    assert steps[0]["detail"] not in text(plan)
    ask("Complete step one")
    assert spread() is None
    browser.close()
    assert not env["errors"] and not g["network_attempts"]
    print("Explode snapshots passed for visible campaigns, saved actions and display isolation")
