"""Isolated project selection and board readiness for desktop screen commands."""
from copy import deepcopy
from pathlib import Path

fixture = Path(__file__).with_name("test_campaign_ui.py")
g = {"__file__": str(fixture)}
exec(compile(fixture.read_text(encoding="utf-8").split("\nwith sync_playwright() as pw:", 1)[0],
             str(fixture), "exec"), g)
f, expect = g["f"], g["expect"]
site = f["site"]
assert site == "https://studio.test/"
reports, errors, reads = [], [], []
hold = True


def route(r):
    if r.request.url == site + "api/workspace":
        body = r.request.post_data_json
        action = body["action"]
        if action == "screen-pair":
            assert body["op"] == "presence"
            return r.fulfill(json={"tv": "offline", "tablet": "offline"})
        if action.startswith(("cabinet-", "campaign-")):
            assert action in ("cabinet-list", "cabinet-open", "campaign-list", "campaign-briefing",
                              "campaign-baseline", "cabinet-files")
            reads.append(action)
        if action == "campaign-briefing":
            assert body["folderId"] == "demo" and body["id"] == g["campaign"]["id"]
            if hold:
                return reports.append(r)
            return r.fulfill(json={"baseline": None, "info": None})
    return g["handle"](r)


with g["sync_playwright"]() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900},
                            user_agent="Mozilla/5.0 AI-BOX/1.0.4 Electron/42.0.0")
    page.set_default_timeout(6000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", route)
    page.goto(site, wait_until="networkidle")
    q = page.locator
    f.update(page=page, q=q)
    page.evaluate("""() => {
      window.gathered=[];
      addEventListener('studio-board-gather',e=>gathered.push(e.detail.key));
      const open=studioCabinet.openSpread;
      window.opened=[];
      studioCabinet.openSpread=async (...args)=>{
        const result=await open(...args);
        opened.push({name:args[0],result});
        return result;
      };
    }""")

    def spread(name=""):
        return page.evaluate("name=>studioCabinet.openSpread(name)", name)

    assert not spread()["ok"] and not reads
    q("#mail-restore").evaluate("node=>node.hidden=false")
    assert not spread("Blue Coast Report")["ok"] and not reads
    q("#mail-restore").evaluate("node=>node.hidden=true")
    assert not spread("Missing Folder")["ok"]
    for partial in ("Blue", "Blue Coast", "River Blue Coast Report", "Blue's Coast Report"):
        assert not spread(partial)["ok"] and "cabinet-open" not in reads
    f["ambiguous"] = True
    assert not spread("Blue Coast Report")["ok"] and "cabinet-open" not in reads
    f["ambiguous"] = False
    other = deepcopy(g["campaign"])
    other.update(id="second", title="Another Campaign")
    g["additional"].append(other)
    assert not spread("Blue Coast Report")["ok"] and "campaign-list" in reads
    expect(q("#cabinet-page")).to_be_hidden()
    g["additional"].clear()
    reads.clear()
    page.evaluate("opened.length=0")

    q("#desktop-options").click()
    q("#desktop-question").fill("Ava, expand Blue Coast Report across all of the screens")
    q("#desktop-question").press("Enter")
    expect(q(".cp-board")).to_be_visible()
    assert reports and not page.evaluate("opened")
    reports.pop().fulfill(json={"baseline": None, "info": None})
    hold = False
    page.wait_for_function("opened.length===1")
    assert page.evaluate("opened[0]") == {"name": "Blue Coast Report", "result": {"ok": True}}
    assert sorted(reads) == ["cabinet-list", "cabinet-open", "campaign-briefing", "campaign-list"]
    key = page.evaluate("StudioScreenContent.campaignSpread().key")
    reads.clear()
    assert spread("BLUE Coast report")["ok"]
    page.get_by_role("button", name="All screens", exact=True).click()
    page.wait_for_function("opened.length===3")
    assert page.evaluate("opened[2]") == {"name": "", "result": {"ok": True}}
    assert not reads
    # The shorter text and speech routes select exactly the same saved board.
    for index, submit in enumerate((f["navigate"], f["speak"]), 4):
        submit("Ava, expand Blue Coast Report")
        page.wait_for_function("n=>opened.length===n", arg=index)
        assert page.evaluate("opened.at(-1)") == {"name": "Blue Coast Report", "result": {"ok": True}}
        assert page.evaluate("studioCabinet.displayKey") == key and not reads
    f["speak"]("Gather")
    expect(q(".cp-surface.cb-book")).to_be_visible()
    assert page.evaluate("gathered") == [key]

    # An explicit name also resolves on the open Cabinet desk.
    q(".cb-crumb").click()
    expect(q(".cb-desk .cb-file")).to_be_visible()
    assert spread("Blue Coast Report")["ok"]
    expect(q(".cp-board")).to_be_visible()
    q(".cb-switch").click()
    expect(q(".cp-surface.cb-book")).to_be_visible()

    # A current selection wins over the first record. Never switch an editor.
    g["additional"].append(other)
    q('[aria-label="Refresh Cabinet"]').click()
    expect(q(".cp-surface.cb-book")).to_be_visible()
    f["navigate"]("Show campaigns")
    f["navigate"]("Choose campaign two")
    expect(q(".trackerCard")).to_contain_text(other["title"])
    page.evaluate("opened.length=0")
    f["speak"]("Spread this project across all screens")
    expect(q(".cp-board")).to_be_visible()
    page.wait_for_function("opened.length===1")
    assert page.evaluate("opened[0]") == {"name": "", "result": {"ok": True}}
    expect(q(".cp-choose")).to_have_text(other["title"])
    f["navigate"]("Edit script")
    expect(q("dialog.cp-dialog[open]")).to_be_visible()
    before = list(reads)
    assert not spread("Blue Coast Report")["ok"] and reads == before
    expect(q("dialog.cp-dialog[open]")).to_be_visible()
    assert not f["writes"] and not g["network_attempts"] and not errors, errors
    browser.close()
    print("Desktop spread project selection, report readiness, voice, button, Gather and edit guards passed")
