"""Project Studio's rendered fields in Chromium. All remote reads use local fixtures."""
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
site = "https://studio.test/"
errors = []


def fixture(name):
    # Reuse Studio's existing synthetic providers, never a configured remote site.
    path = root / "tests" / ("test_" + name + ".py")
    source = path.read_text(encoding="utf-8").rsplit("\nwith ", 1)[0]
    provider = {"__file__": str(path)}
    exec(compile(source, str(path), "exec"), provider)
    app = provider.get("f", provider)
    provider["site"] = app["site"] = site
    return provider, app


def open_studio(name):
    global page, q, ask
    provider, app = fixture(name)
    page = browser.new_page(viewport={"width": 1536, "height": 850}, reduced_motion="reduce")
    page.set_default_timeout(6000)
    q = page.locator
    app.update(page=page, q=q)
    ask = app.get("navigate", app.get("ask"))

    def route(request):
        if not request.request.url.startswith(site):
            return request.abort()
        return (provider.get("route") or provider["handle"])(request)

    page.route("**/*", route)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(site, wait_until="networkidle")
    if not page.evaluate("!!window.StudioScreenContent"):
        page.add_script_tag(path=str(root / "screen-content.js"))
    assert capture() is None
    return provider


def capture(kind="current"):
    return page.evaluate("key => StudioScreenContent.capture(key)", kind)


def context():
    return page.evaluate("StudioScreenContent.context()")


def check(kind, *expected, absent=(), requested="current"):
    frame = capture(requested)
    assert frame and frame["kind"] == kind, frame
    assert set(frame) == {"kind", "title", "subtitle", "sections"}
    assert 1 <= len(frame["sections"]) <= 10
    for section in frame["sections"]:
        assert set(section) <= {"title", "subtitle", "lines"}
        assert 0 < len(section["title"]) <= 120 and len(section.get("subtitle", "")) <= 180
        assert 1 <= len(section["lines"]) <= 12
        assert all(isinstance(line, str) and 0 < len(line) <= 600 for line in section["lines"])
    assert page.evaluate("""frame => {
      const json=JSON.stringify(frame);
      return json.length <= 20000 && new TextEncoder().encode(json).length <= 40000;
    }""", frame)
    text = json.dumps(frame, ensure_ascii=False)
    for phrase in expected:
        assert phrase in text, (phrase, text)
    for phrase in (*absent, "https:", "javascript:", "<", ">", "Copy to clipboard", "Draft reply"):
        assert phrase not in text, (phrase, text)
    return frame


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    mail = open_studio("mail_center")
    ask("Check my emails")
    expect(q(".current .mail-body")).to_contain_text("Body 0")
    expect(q("#contacts-list details")).to_have_count(len(mail["contacts"]))
    count = len(mail["requests"])
    inbox = check("mail", "Maya Chen", "Review 1", "Review 3", absent=("Body 0", "Alex Morgan", "Review 4"))
    assert len(inbox["sections"]) == 4
    assert capture("day") is None
    single = check("email", "Maya Chen", "Body 0", absent=("Eli Brooks", "Review 1"), requested="email")
    assert len(single["sections"]) == 1
    assert len(single["sections"][0]["lines"]) == 12
    assert "shortened" in single["sections"][0]["lines"][-1]
    check("contacts", "Alex Morgan", "alex@example.test", absent=("Body 0", "work@example.test"), requested="contacts")
    assert len(mail["requests"]) == count
    q("#contacts-expand").click()
    q("#contacts-list details").first.locator("summary").click()
    check("contacts", "work@example.test", "North Studio", absent=("Unread mail", "Maya Chen"))
    assert capture("email") is None
    page.keyboard.press("Escape")
    q(".current .mail-calendar").click()
    expect(q(".mail-times p")).to_have_count(1)
    check("calendar", "Design review", absent=("Maya Chen",))
    page.keyboard.press("Escape")
    q(".current .mail-draft").click()
    expect(q("#mail-tool")).to_be_visible()
    assert capture() is None and capture("mail") is None
    page.keyboard.press("Escape")
    q("#mail-split").click()
    expect(q(".mail-reader")).to_have_count(2)
    q(".mail-reader.pinned .mail-expand").click()
    check("email", "Body 0", absent=("Body 1", "Review 1"))
    page.evaluate("""() => {
      const body=document.querySelector('.mail-reader:not([hidden]) .mail-body');
      body.innerHTML='<p>Visible <a href="https://example.org">linked</a><button>control</button>'+
        '<span hidden>hidden 1</span><span aria-hidden="true">hidden 2</span><span style="opacity:0">hidden 3</span>'+
        '<span style="display:none">hidden 4</span><span style="visibility:hidden">hidden 5</span></p>'+
        '<p>Sign-in code 123456</p><p>Bearer test123</p><p>password: sample</p><p>api_key=bad</p>'+
        '<p>Verification code</p><p>AB12-CD34</p><p>987 654</p>'+
        '<p>client_secret=reject</p><p>Do not include example.photography/articles or 192.0.2.1/abc</p>'+
        '<p>Read https://example.org/?t=abc or www.example.net/path or example.test/within</p>'+
        '<p>&lt;img src=x&gt;ok</p><p>'+'x'.repeat(800)+'</p>';
    }""")
    safe = check("email", "Visible", "ok", absent=("linked", "hidden", "control", "test123", "123456", "sample", "bad",
                 "example.", "src=x", "reject", "192.0.2.1", "AB12-CD34", "987 654"))
    assert [len(line) for line in safe["sections"][0]["lines"][-2:]] == [600, 200]
    q("#mail-gather").click()
    assert capture() is None and context() == ""
    ask("Check my calendar today")
    expect(q(".result-card.calendar")).to_be_visible()
    check("calendar", "Design review", absent=("Review 0", "Body 0"))
    ask("Check my calendar and my last three emails")
    expect(q("#mail-agenda p")).to_have_count(1)
    check("calendar", "Design review", absent=("Review 0", "Body 0"), requested="calendar")
    check("mail", "Review 0", absent=("Design review", "Body 0"))
    page.close()

    radar = open_studio("radar_ui")
    q("[data-radar]").click()
    expect(q(".mr-signal h4")).to_have_text("Winter travel")
    key = context()
    check("radar", "Winter travel", "Google Trends", "Pinterest", absent=("Family recipe book", "Open signal", "Investigate"))
    ask("Next signal")
    check("radar", "Family recipe book", absent=("Winter travel",))
    assert context() == key and key.startswith("radar-")
    page.evaluate("""() => {
      const dialog=document.createElement('dialog');
      dialog.innerHTML='<form><p>hidden editor</p></form>';
      dialog.id='fixture-editor';
      document.body.append(dialog);
      dialog.show();
    }""")
    assert capture("radar") is None
    page.evaluate("document.querySelector('#fixture-editor').remove()")
    ask("Edit watchlist")
    expect(q(".radar-editor")).to_be_visible()
    assert capture() is None and context() == ""
    ask("Cancel")
    q("[data-page=cabinet]").click()
    expect(q(".cb-desk")).to_be_visible()
    q("[data-radar]").click()
    expect(q(".mr-signal h4")).to_be_visible()
    assert context() != key
    assert all(op["op"] == "read" for op in radar["ops"])
    page.close()

    rooms = open_studio("cabinet_rooms")
    ask("Show me my day")
    expect(q(".day-project")).to_have_count(8)
    check("day", "Harbor Office", "Check the local page", absent=("Private text", "Open briefing"))
    ask("Open income ideas")
    expect(q(".day-avenues")).to_be_visible()
    check("income", "Etsy", "A starter kit")
    ask("Open Etsy")
    expect(q(".inc-card")).to_be_visible()
    check("income", "Check interest first", "Compare needs", "Gross received")
    ask("Edit idea")
    expect(q(".inc-edit")).to_be_visible()
    assert capture() is None
    ask("Cancel")
    ask("Open Bible Study")
    expect(q(".study-board")).to_be_visible()
    check("study", "Kings", absent=("Two cities",))
    ask("Open Kings")
    expect(q(".sb-focus h2")).to_have_text("Kings")
    check("study", "Two cities", "A study question")
    ask("Show River projects")
    expect(q(".cb-desk .cb-file")).to_have_count(5)
    check("cabinet", "Morning Garden", absent=("Open folder", "Research Desk"))
    page.evaluate("""() => {
      const stress=document.createElement('div');
      stress.id='fixture-large';
      stress.innerHTML=('<section class="cb-drawer"><h2>Large drawer</h2>'+
        ('<button class="cb-file"><span class="cb-filetab">'+'x'.repeat(900)+'</span></button>').repeat(14)+
        '</section>').repeat(14);
      document.querySelector('.cb-content').append(stress);
    }""")
    oversized = check("cabinet", "Large drawer")
    assert len(oversized["sections"]) == 3
    assert len(oversized["sections"][0]["lines"]) == 12
    page.evaluate("""() => {
      for (const item of document.querySelectorAll('#fixture-large .cb-filetab')) item.textContent='学'.repeat(700);
    }""")
    multilingual = check("cabinet", "Large drawer", "学")
    assert len(multilingual["sections"]) == 2
    page.evaluate("document.querySelector('#fixture-large').remove()")
    previous = context()
    ask("Open folder two")
    expect(q(".cb-book")).to_be_visible()
    assert context() and context() != previous
    check("cabinet", "Orchard Clinic", "Check the local page 1", absent=("Private text",))
    ask("Explode")
    expect(q(".cb-board")).to_be_visible()
    check("cabinet", "Board", "Private text")
    ask("Open research board")
    expect(q(".study-board")).to_be_visible()
    check("research", "Orchard Clinic")
    assert not rooms["writes"]
    page.close()

    campaign = open_studio("campaign_ui")
    record = campaign["campaign"]
    record["title"] = "C" * 120
    keywords = record["data"]["keywords"]
    terms = ["K" * 89 + suffix for suffix in ("A", "B")]
    keywords.extend(dict(keywords[0], term=term) for term in terms)
    q("[data-page=cabinet]").click()
    q(".cb-desk .cb-file").click()
    expect(q(".cp-surface.cb-book")).to_be_visible()
    check("campaign", "lighthouse guide", "What makes a good coastal guide?")
    ask("Explode")
    expect(q(".cp-board")).to_be_visible()
    check("campaign", "lighthouse guide", "River City", absent=("Edit script", "Download"))
    # Preserve short labels and distinguish long keywords even when their
    # plan, saved status and first 89 characters are identical.
    snapshot = "StudioScreenContent.campaignSpread()"
    assert page.evaluate(snapshot)["right"]["subtitle"] == record["title"] + " · lighthouse guide"
    for i, term in enumerate(terms, 1):
        q(".tracking .key").nth(i).click()
        board = page.evaluate(snapshot)
        assert board["right"]["subtitle"] == "C" * 86 + "… · " + term
        assert board["top"]["subtitle"] == record["title"]
        assert board["top"]["sections"][0]["title"] == term
        assert set(board["right"]) == {"kind", "title", "subtitle", "sections"}
    q(".tracking .key").first.click()
    ask("Show rankings")
    expect(q(".kr-name")).to_be_visible()
    check("research", "lighthouse guide")
    page.keyboard.press("Escape")
    ask("Edit script")
    expect(q("dialog.cp-dialog[open]")).to_be_visible()
    assert capture() is None and capture("campaign") is None
    assert all(item["action"] == "campaign-list" for item in campaign["campaign_calls"])
    page.close()

    open_studio("cabinet_ui")
    page.click("[data-page=studio]")
    expect(q("#library-title")).to_have_text("The city that powers itself")
    check("audio", "The city that powers itself", absent=("Use example", "Open script"))
    q("#library-open").click()
    expect(q("#audio-workbench")).to_be_visible()
    assert capture() is None
    browser.close()
    assert not errors, errors
    print("Read-only screen content passed for all 12 Studio views")
