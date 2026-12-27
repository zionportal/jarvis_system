"""Multi-drawer workspaces, with synthetic data and no provider or mailbox writes."""
from pathlib import Path
import json
import re
import subprocess

fixture = Path(__file__).with_name("test_cabinet_ui.py")
f = {"__file__": str(fixture)}
exec(compile(fixture.read_text(encoding="utf-8").split("\nwith sync_playwright() as pw:", 1)[0],
             str(fixture), "exec"), f)
expect = f["expect"]
root = f["root"]
site = f["site"]
folders, records, writes, errors = [], {}, [], []


def folder(key, title, drawer, items):
    folders.append(dict(id=key, title=title, cabinet=drawer, summary="Study the underlying evidence."))
    records[key] = items


def seed(module, body):
    source = "const api=require('./" + module + "');console.log(JSON.stringify(" + body + "));"
    return json.loads(subprocess.check_output(["node", "-e", source], cwd=root))


for n in range(5):
    folder("p"+str(n), ["Harbor Office", "Orchard Clinic", "Longwood and Pine Partners",
                        "East Bay Studio", "Morning Garden"][n], "River Studio",
           [dict(kind="task", id="t"+str(n), title="Check the local page " + str(n),
                 done=False, revision=1, body="Private text")])
ideas = seed("opportunity-desk", """['A starter kit','Better menus','Color samples','Delivery cards']
  .map((title,i)=>({...api.encode({title,offer:'Check interest first',next:'Compare needs'}),id:'idea'+i,revision:1}))""")
folder("income", "Etsy", "Opportunities", ideas)
folder("research", "Research Desk", "Research", [])
subjects = seed("study-board", """['Kings','Two cities','A passage'].map((title,i)=>({
  id:'node'+i,kind:'note',revision:1,title,body:api.encode({type:i===2?'source':'subject',
    parent:i?'node'+(i-1):'',text:'A study question'})}))""")
folder("book", "Bible Study", "Research", subjects)


def handle(route):
    req = route.request
    if req.url.split('?')[0] == site + 'api/workspace':
        b = req.post_data_json
        a, fid = b["action"], b.get("folderId")
        if a == "cabinet-list":
            return route.fulfill(json={"folders": folders, "portfolio": True})
        if a == "opportunity-leads":
            assert set(b) == {"action"}
            lead = dict(title="Research brief", url="https://www.upwork.com/freelance-jobs/apply/Demo_~123456789012/",
                        at=1798344000)
            return route.fulfill(json={"rows": [lead], "checked": 1798344000})
        if a == "day-context":
            report = {"title": "Current report", "detail": "Check the forecast.",
                      "at": "2026-12-26T18:00:00Z", "url": "https://example.org/news"}
            return route.fulfill(json={"local": [report], "world": [], "weather": report})
        if a == "cabinet-day":
            assert set(b) == {"action"}
            rows = [dict(folderId=k, items=[dict(kind=i["kind"], title=i["title"],
                         revision=i["revision"]) for i in v], campaigns=[], reports=[]) for k, v in records.items()]
            rows[5]["income"] = dict(count=4, due=0, active=4, firstSale=0, repeat=0, totalConfirmed=None,
                                     top=dict(title="A starter kit", stage="Research", next="Compare needs",
                                              review="", due=False, id="idea0"))
            return route.fulfill(json={"records": rows})
        if a == "cabinet-open":
            return route.fulfill(json={"items": records[fid]})
        if a in ("cabinet-add", "cabinet-update"):
            assert fid in ("book", "income", "jobs", "research")
            items = records[fid]
            if a == "cabinet-add":
                assert "revision" not in b and b["kind"] == "note"
                row = dict(id=b["id"], revision=1, kind="note")
                items.append(row)
            else:
                row, = [i for i in items if i["id"] == b["id"]]
                assert b["revision"] == row["revision"] and "kind" not in b
                row["revision"] += 1
            row.update(title=b["title"], body=b["body"])
            writes.append((fid, a))
            return route.fulfill(json={"item": row})
    return f["handle"](route)


with f["sync_playwright"]() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1536, "height": 730}, reduced_motion="reduce")
    page.set_default_timeout(5800)
    q = page.locator
    f.update(page=page, q=q)
    page.route("**/*", handle)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(site, wait_until="networkidle")
    ask, say = f["navigate"], f["speak"]
    ask("What's going on today?")
    expect(q(".day-project")).to_have_count(8)
    expect(q(".day-tile")).to_have_count(4)
    expect(q(".day-strip")).to_contain_text("Current report")
    expect(q(".day-strip")).to_contain_text("No receipts recorded")
    assert "Private text" not in q(".day-overview").inner_text()
    say("Show local news")
    expect(q(".day-story")).to_have_count(2)
    expect(q(".day-panels")).to_contain_text("No current report")
    ask("Open income ideas")
    expect(q(".day-avenues")).to_contain_text("Etsy")
    say("Let's do number one")
    expect(q(".inc-choice")).to_have_count(4)
    ask("How much did we make last night?")
    expect(q(".day-income")).to_contain_text("No overnight breakdown recorded")
    ask("Open Etsy")
    expect(q(".inc-choice")).to_have_count(4)
    say("Open ETSE. Open ETSE.")
    expect(q(".inc-choice")).to_have_count(4)
    say("Let's do number three")
    expect(q("#cabinet-page h3")).to_have_text("Color samples")
    say("Explode")
    expect(q(".study-board h2")).to_have_text("Color samples")
    expect(q(".study-board")).to_contain_text("Check interest first")
    expect(q(".sb-edit")).to_have_count(0)
    ask("Gather")
    expect(q("#cabinet-page h3")).to_have_text("Color samples")
    ask("Edit idea")
    ask("Set gross to 12.80")
    say("Set overnight receipts to 9")
    expect(q("[name=nights]")).to_have_value(re.compile(r"\d{4}-\d\d-\d\d 9"))
    q("[data-study]").click()
    expect(q(".inc-edit")).to_be_visible()
    ask("Save idea")
    expect(q(".inc-metrics")).to_contain_text("$12.80")
    q("[data-study]").click()
    expect(q(".study-board h2")).to_have_text("Bible Study")
    expect(q("[data-study]")).to_have_attribute("aria-current", "page")
    say("Open Kings")
    expect(q(".study-board h2")).to_have_text("Kings")
    ask("Open subject one")
    expect(q(".study-board h2")).to_have_text("Two cities")
    ask("Add a note What I noticed")
    expect(q(".cb-study-edit")).to_be_visible()
    ask("Set note text to Compare the accounts")
    ask("Save note")
    expect(q(".sb-text")).to_contain_text("Compare the accounts")
    ask("Go back")
    expect(q(".study-board h2")).to_have_text("Two cities")
    ask("Open A passage")
    ask("Edit source")
    ask("Set citation to Section 1")
    ask("Set relation to supports")
    ask("Mark source checked")
    ask("Save source")
    expect(q(".sb-verdict")).to_contain_text("Checked by you")
    ask("Show River projects")
    expect(q(".cb-desk .cb-file")).to_have_count(5)
    for width, height in [(1280, 540), (390, 770), (823, 405), (1536, 730)]:
        page.set_viewport_size({"width": width, "height": height})
        assert q(".cb-desk").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    say("Open folder two")
    expect(q("#cabinet-page h1")).to_have_text("Orchard Clinic")
    ask("Open research board")
    expect(q(".study-board h2")).to_have_text("Orchard Clinic")
    ask("Show me my day")
    expect(q(".day-overview")).to_be_visible()
    for width, height in [(1280, 530), (390, 770), (823, 405), (1536, 730)]:
        page.set_viewport_size({"width": width, "height": height})
        assert q(".day-overview").evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1")
        assert q(".day-projects").evaluate("e=>e.clientHeight>60")
    ask("Open Bible Study")
    expect(q(".study-board h2")).to_have_text("Bible Study")
    ask("Open Two cities")
    expect(q(".study-board")).to_contain_text("What I noticed")
    assert writes == [("income", "cabinet-update"), ("book", "cabinet-add"), ("book", "cabinet-update")]
    folder("jobs", "Upwork", "Opportunities", [])
    ask("Show me my day")
    expect(q(".day-strip")).to_contain_text("1 lead")
    say("Show up work leads.")
    expect(q(".inc-lead")).to_have_count(1)
    say("Review lead one")
    expect(q(".inc-edit [name=title]")).to_have_value("Research brief")
    expect(q(".inc-edit [name=gross]")).to_have_value("")
    expect(q(".inc-original")).to_have_attribute("rel", "noopener noreferrer")
    ask("Cancel")
    assert len(writes) == 3
    q(".inc-lead").click()
    ask("Save idea")
    expect(q(".inc-card h3")).to_have_text("Research brief")
    say("Open listing one")
    expect(q(".inc-edit")).to_have_count(0)
    assert len(writes) == 4 and writes[-1] == ("jobs", "cabinet-add")
    ask("Show local news")
    expect(q(".day-investigate")).to_have_count(1)
    say("Investigate local story one")
    expect(q(".cb-study-edit [data-study-field=url]")).to_have_value("https://example.org/news")
    expect(q(".cb-study-edit [data-study-field=verified]")).not_to_be_checked()
    assert len(writes) == 4
    ask("Save source")
    expect(q(".study-board h2")).to_have_text("Current report")
    ask("Show local news")
    q(".day-investigate").click()
    expect(q(".study-board h2")).to_have_text("Current report")
    expect(q(".cb-study-edit")).to_have_count(0)
    say("What should we play?")
    expect(q(".day-play")).to_be_visible()
    ask("I feel like exploring")
    expect(q(".day-hero h3")).to_have_text("The Elder Scrolls Online")
    say("Quick match")
    expect(q(".day-hero h3")).to_have_text("Halo")
    ask("Open Upwork")
    expect(q(".inc-lead")).to_have_count(1)
    assert len(writes) == 5 and writes[-1] == ("research", "cabinet-add")
    assert not errors and not f["other"], (errors, f["other"])
    browser.close()
