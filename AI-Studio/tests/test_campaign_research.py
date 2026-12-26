"""Synthetic keyword research and project editing through both AVA inputs."""
from pathlib import Path

base = Path(__file__).with_name("test_campaign_ui.py")
g = {"__file__": str(base)}
exec(compile(base.read_text(encoding="utf-8").split("\nwith sync_playwright() as pw:", 1)[0], str(base), "exec"), g)
f, expect = g["f"], g["expect"]
terms = ["lighthouse guide", "coastal walks", "harbor walks", "coastal photography",
         *[f"Harbor view walking tour with a camera near the coast {i}" for i in range(5, 21)]]
keywords = [dict(term=t, ranks=[dict(day="2026-12-10", position=11)],
                 angles=[dict(question="Which landmarks are easy to reach?", note="", assets={})]) for t in terms]
g["campaign"]["data"]["keywords"] = keywords
rows = []
for i, t in enumerate(terms):
    top = ["atlas.org", "tours.org", "routes.org", "walks.org", "hiking.org"]
    pos = (i+3) % 5 + 1
    top[pos-1] = "example.com"
    rows.append(dict(term=t, position=pos, second=8, depth=20, top=top,
                     title="Coastal walk guide <img src=x> & prices", history=[]))
rows[1]["crossCheck"] = dict(position=None, depth=8, source="serpapi", day="2026-12-26",
                            top=["a.org", "b.org", "c.org", "d.org", "e.org"])
url = "https://example.com/walks/"
info = dict(site="https://example.com/", checkedAt="2026-12-23", start="2026-11-01", end="2026-11-28",
            status="access-required", matches=[dict(term=t, url=url) for t in terms],
            pages=[dict(url=url, title="Tour guide", h1="Walking tours", marketMentioned=True)])
organic = dict(source="serpclean", market="River City,Georgia,United States", device="desktop",
               day="2026-12-26", site=info["site"], rows=rows, update={"state":"current","due":"2099-01-02"})
checks = []
offline = False


def handle(route):
    req = route.request
    if req.url.split("?")[0] == f["site"]+"api/workspace":
        body = req.post_data_json
        if body.get("action") == "campaign-baseline":
            assert body == {"action":"campaign-baseline","folderId":"demo","id":"campaign-fixture"}
            checks.append(body)
            if offline:
                return route.fulfill(status=503, json={"error":"Jupiter offline"})
            return route.fulfill(json={"baseline": None, "info": info, "organic": organic})
    return g["handle"](route)


with g["sync_playwright"]() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1366, "height": 768}, reduced_motion="reduce")
    q = page.locator
    page.set_default_timeout(12000)
    f["page"], f["q"] = page, q
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", handle)
    say, type_it = f["speak"], f["navigate"]
    page.goto(f["site"], wait_until="networkidle")
    q('[data-page="cabinet"]').click()
    q(".cb-desk .cb-file").click()
    expect(q(".rankBlock b")).to_have_text("#4")
    q(".pocketLinks [data-act=researchKeywords]").click()
    dialog = q(".cp-research[open]")
    expect(dialog.locator(".kr-term")).to_have_count(20)
    expect(dialog.locator(".kr-summary")).to_contain_text("20 checked")
    expect(dialog.locator(".kr-position")).to_contain_text("Manual #11")
    assert not q(".kr-detail img").count()
    assert q(".kr-page a").get_attribute("href") == url
    assert q(".kr-page a").get_attribute("referrerpolicy") == "no-referrer"
    for width, height in [(1536, 694), (1280, 720), (1280, 503), (912, 600), (800, 440),
                          (390, 844), (320, 660), (640, 330)]:
        page.set_viewport_size({"width":width,"height":height})
        for el in [dialog, q(".kr-list"), q(".kr-detail"), q(".kr-bottom")]:
            assert el.evaluate("e=>e.scrollWidth <= e.clientWidth+1"), (width, height, el)
        assert q(".kr-term").evaluate_all("""rows=>rows.every((row,i)=>{
            const a=row.getBoundingClientRect(), c=row.querySelector('span').getBoundingClientRect();
            return a.height>=40 && c.top>=a.top && c.bottom<=a.bottom && (!i||rows[i-1].getBoundingClientRect().bottom<=a.top);
        })"""), (width,height)
        assert dialog.evaluate("""e=>e.getBoundingClientRect().bottom <=
            document.getElementById('voice-control').getBoundingClientRect().top"""), (width,height)
        assert q(".kr-list").evaluate("e=>e.clientHeight>=70")
        assert q(".kr-detail").evaluate("e=>e.clientHeight>=80")
        if width>=761 and height>=440:
            assert dialog.evaluate("""e=>{
                const r=s=>e.querySelector(s).getBoundingClientRect();
                return r('.kr-list').right<r('.kr-detail').left &&
                    r('.kr-position').bottom<=r('.kr-detail').bottom &&
                    r('.kr-bottom').bottom<=e.getBoundingClientRect().bottom;
            }"""),(width,height)
    page.set_viewport_size({"width":1366,"height":768})
    # Age the Drive index without waiting. Hidden research must not use a lookup.
    def resume_after(minutes, hidden=False):
        page.evaluate("""([m,hidden])=>{
            window.startClock??=Date.now;
            Date.now=()=>window.startClock()+m*60000;
            Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
            document.dispatchEvent(new Event('visibilitychange'));
        }""",[minutes,hidden])

    assert f["reads"].count("cabinet-files")==1
    f["index_fixture"]["files"].append(["fixture_new_10","Lighthouse guide.pdf",0,1761234999,1])
    q("[name=findTerm]").fill("lighthouse")
    resume_after(29)
    resume_after(31,True)
    assert f["reads"].count("cabinet-files")==1
    resume_after(31)
    expect(q(".kr-file-count")).to_have_text("1 Drive match")
    expect(q("[name=findTerm]")).to_have_value("lighthouse")
    assert f["reads"].count("cabinet-files")==2 and len(checks)==1
    q("[name=findTerm]").fill("nonexistent")
    expect(q(".kr-name")).to_have_text("No matching keywords")
    expect(q(".kr-bottom button")).to_have_count(0)
    type_it("Work on this keyword")
    expect(q(".cp-warning")).to_contain_text("Select a matching keyword")
    type_it("Show all keywords")
    expect(q(".kr-name")).to_have_text(terms[0])
    say("Show opportunities")
    expect(q(".kr-term")).to_have_count(8)
    type_it("Show conflicts")
    expect(q(".kr-term")).to_have_count(1)
    expect(q(".kr-verify")).to_contain_text("8 results without your site")
    say("Compare site one")
    expect(q(".kr-pivot")).to_contain_text("atlas.org")
    expect(q(".kr-term")).to_have_count(16)
    assert q(".kr-pivot a").get_attribute("href") == "https://atlas.org/"
    type_it("Go back")
    expect(q(".kr-term")).to_have_count(1)
    type_it("Show all keywords")
    say("Inspect keyword two")
    expect(q(".kr-name")).to_have_text(terms[1])
    type_it("Open related keyword one")
    expect(q(".kr-name")).not_to_have_text(terms[1])
    type_it("Go back")
    expect(q(".kr-name")).to_have_text(terms[1])
    type_it("Research coastal walks")
    expect(q(".kr-term")).to_have_count(1)
    assert len(checks) == 1
    say("Show sources")
    expect(q(".sourceList")).to_be_visible()
    type_it("Cancel")
    expect(q(".kr-name")).to_have_text(terms[1])
    say("Add a note")
    expect(q(".cp-dialog textarea")).to_be_visible()
    type_it("Set note to Compare the route maps")
    assert not [a for a in g["campaign_calls"] if a["action"]=="campaign-save"]
    type_it("Save changes")
    expect(q(".kr-term")).to_have_count(1)
    assert g["campaign"]["data"]["keywords"][1]["angles"][0]["note"]=="Compare the route maps"
    type_it("Add an angle")
    type_it("Set angle to Which route has shade?")
    say("Save changes")
    expect(q(".kr-name")).to_have_text(terms[1])
    assert len(g["campaign"]["data"]["keywords"][1]["angles"])==2
    type_it("Work on this keyword")
    expect(q(".cp-board .key.sel")).to_contain_text(terms[1])
    expect(q(".cp-board .rankScore strong")).to_have_text("#5")
    expect(q(".cp-explore")).to_contain_text("Sources differ")
    say("Show rankings")
    expect(dialog).to_be_visible()
    type_it("Show Search Console")
    expect(q(".seo-source")).to_have_text("Access needed")
    q(".kr-open").click()
    expect(dialog).to_be_visible()
    offline = True
    type_it("Refresh rankings")
    expect(q(".kr-summary")).to_contain_text("Refresh failed")
    expect(q(".kr-term")).to_have_count(20)
    offline = False
    organic["source"] = "serpapi"
    organic["day"] = "2027-01-02"
    rows[1].pop("crossCheck")
    rows[1].update(position=None, second=None, depth=8, title="", top=rows[1]["top"][:4]+["other.org"])
    rows[1]["history"] = [dict(day="2026-12-26",position=5,source="serpclean",depth=20)]
    rows[0]["history"] = [dict(day="2026-12-26",position=1,source="serpclean",depth=20)]
    rows[2]["history"] = [dict(day="2026-12-26",position=2,source="serpapi",depth=10)]
    say("Refresh rankings")
    expect(q(".kr-position")).to_contain_text("Outside first 8")
    expect(q(".kr-log")).to_contain_text("SerpClean")
    type_it("Inspect keyword one")
    expect(q(".kr-position")).not_to_contain_text("Down")
    type_it("Inspect keyword three")
    expect(q(".kr-position")).to_contain_text("Up 1")
    type_it("Show Drive ideas")
    expect(q(".cp-dialog [name=keyword]")).to_be_visible()
    q(".cp-dialog [name=keyword]").fill("Unfinished phrase")
    resume_after(65)
    type_it("Show rankings")
    expect(q(".cp-dialog [name=keyword]")).to_have_value("Unfinished phrase")
    assert f["reads"].count("cabinet-files")==2
    q(".cp-dialog [name=keyword]").fill("")
    f["index_fixture"]["files"].append(["fixture_new_11","Lighthouse guide.pdf",0,1761234999,1])
    resume_after(66)
    expect(q(".options .option").filter(has_text="Lighthouse guide")).to_contain_text("2 project files")
    assert f["reads"].count("cabinet-files")==3
    type_it("Cancel")
    expect(q(".kr-name")).to_have_text(terms[2])
    # A slow response from an earlier panel must not replace the current file list.
    f["hold_files"]=True
    with page.expect_request(lambda req: 'cabinet-files' in (req.post_data or '')):
        resume_after(98)
    type_it("Show Drive ideas")
    f["hold_files"]=False
    f["delayed"].pop().fulfill(json={**f["index_fixture"],"files":[]})
    expect(q(".options .option").filter(has_text="Lighthouse guide")).to_contain_text("2 project files")
    type_it("Cancel")
    expect(q(".kr-name")).to_have_text(terms[2])
    # An in-progress batch gets a follow-up only while visible. No real clock waits.
    organic["update"] = {"state":"checking","due":"2026-01-01"}
    type_it("Refresh rankings")
    expect(q(".kr-summary")).to_contain_text("Updating on Jupiter")
    page.evaluate("""() => {
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    assert len(checks)==4
    organic["update"] = {"state":"current","due":"2099-01-09"}
    page.evaluate("""() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    expect(q(".kr-summary")).to_contain_text("2099-01-09")
    expect(q(".kr-name")).to_have_text(terms[2])
    type_it("Cancel")
    expect(dialog).to_have_count(0)
    assert g["campaign"]["data"]["keywords"][1]["ranks"]==keywords[1]["ranks"]
    assert len(checks)==5 and len([a for a in g["campaign_calls"] if a["action"]=="campaign-save"])==2
    assert not errors and not f["other"] and not g["network_attempts"], (errors,f["other"])
    browser.close()
print("PASS private research, rankings, discrepancies, responsive layout, drill-down, voice/text and deliberate saves")
