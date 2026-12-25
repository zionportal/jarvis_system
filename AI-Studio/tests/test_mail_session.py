"""Owner-facing UI with fake mail and sign-in responses. Safe for preview runs."""
import os
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
site = os.environ.get("STUDIO_TEST_SITE", "https://studio.test/")
state = {"signed": True, "version": 1, "offline": False, "expires": False, "block": False, "history_down": False}
actions = []
polls = []
opens = []
rows = [
    {"id":str(i), "name":name, "email":address, "subject":subject}
    for i,(name,address,subject) in enumerate([
        ("Maya Chen","maya@example.test","A few notes for the winter issue"),
        ("Luis Reyes","luis@example.test","Recording schedule for Friday"),
        ("Nina Shah","nina@example.test","Updated cover illustration"),
        ("Sam Lee","sam@example.test","New article in the reading room"),
        ("Jordan Green","jordan@example.test","Your gallery is ready"),
    ])
]


def handle(route):
    req = route.request
    if req.url == site+"api/workspace":
        data=req.post_data_json
        action=data["action"]
        actions.append(action)
        if action=="restore":
            if state["offline"]:
                return route.fulfill(status=503,json={"error":"Unavailable"})
            state["expires"]=False
            return route.fulfill(json={"signedIn":state["signed"]})
        if action in ("password-login","link-session"):
            state["signed"]=not state["block"]
            return route.fulfill(json={"signedIn":True})
        if action=="logout":
            state["signed"]=False
            return route.fulfill(json={"signedIn":False})
        if not state["signed"] or state["expires"]:
            return route.fulfill(status=401,json={"error":"Please sign in."})
        if action=="account":
            return route.fulfill(json={"email":"owner@example.test","role":"super_admin"})
        if action=="history":
            if state["history_down"]:
                return route.fulfill(status=503,json={"error":"History unavailable"})
            return route.fulfill(json={"messages":[]})
        if action=="session":
            return route.fulfill(json={"ok":True})
        if action=="jupiter-remote":
            if data["service"]=="unread-list":
                assert data["account"]=="workspace"
                polls.append(json.loads(data["query"]))
                return route.fulfill(json={"ids":[row["id"] for row in rows],"next":""})
            if data["service"]=="mail-focus":
                assert data["account"]=="workspace"
                params=json.loads(data["query"])
                opens.append(params["id"])
                return route.fulfill(json={
                    "message":next(({**r,"text":"Notes <img src=x>"} for r in rows if r["id"]==params["id"]),None),
                    "ahead":[r for r in rows if r["id"] in params["ahead"]]
                })
            if data["service"]=="inbox":
                return route.fulfill(json={"items":["Maya <m@example.test> — Hi"],"source":"Test"})
            if data["service"]=="profiles":
                return route.fulfill(json={"items":{"workspace":"Test workspace","stacks":"Another profile"}})
            if data["service"]=="verify":
                return route.fulfill(json={"items":{"inbox":"connected","calendar":"connected"}})
        return route.fulfill(status=400,json={"error":"Unexpected action"})
    if req.method!="GET" or not req.url.startswith(site):
        return route.abort()
    if site!="https://studio.test/":
        return route.continue_()
    source=root/(req.url[len(site):] or "index.html")
    return route.fulfill(path=str(source)) if source.is_file() else route.fulfill(status=404)


def capture(name):
    if os.environ.get("STUDIO_LAYOUT_DIR"):
        page.screenshot(path=str(Path(os.environ["STUDIO_LAYOUT_DIR"])/(name+".png")),animations="disabled")


with sync_playwright() as playwright:
    browser=playwright.chromium.launch()
    context=browser.new_context(viewport={"width":1280,"height":780})
    context.route("**/*",handle)
    page=context.new_page()
    page.clock.install()
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.goto(site)
    pane=page.locator("#mail-center")
    count_text=page.locator("#mail-count")
    reader=page.locator("#mail-panes .current")
    def call_inbox():
        page.click("#desktop-options")
        page.fill("#desktop-question","Show all unread emails")
        page.press("#desktop-question","Enter")
        expect(count_text).to_have_text("5 unread")
    page.clock.fast_forward(125000)
    expect(pane).to_be_hidden()
    assert not polls and not opens
    def check_voice_copy():
        # Include inactive views and accessible names without rewriting user content.
        assert page.evaluate("""()=>!(/gemini/i.test(document.body.textContent) ||
          [...document.querySelectorAll('[title],[aria-label],[aria-description],[placeholder]')]
            .some(e=>['title','aria-label','aria-description','placeholder'].some(k=>/gemini/i.test(e.getAttribute(k)||''))))""")
    page.click("#desktop-options")
    expect(page.locator("#desktop-live")).to_contain_text("Start live voice")
    expect(page.locator("#desktop-live")).to_contain_text("May use credits")
    check_voice_copy()
    page.keyboard.press("Escape")
    call_inbox()
    assert page.locator(".sidebar #jupiter-open").count()==0
    expect(reader.locator("strong")).to_have_text("Maya Chen")
    expect(reader.locator(".mail-from span")).to_have_text("maya@example.test")
    expect(reader.locator("h3")).to_have_text("A few notes for the winter issue")
    assert opens==["0"] and len(polls)==1
    capture("mail-desktop")
    page.click("#mail-next")
    expect(reader.locator("strong")).to_have_text("Luis Reyes")
    page.clock.fast_forward(61000)
    expect(pane).not_to_have_attribute("aria-busy","true")
    assert polls==[{"filters":{},"page":""}]*2 and opens==["0","1"]
    rows.insert(0,{"id":"new","name":"A. Harper","email":"harper@example.test","subject":"Notes for Monday"})
    rows.append(rows[0])
    page.clock.fast_forward(61000)
    expect(count_text).to_have_text("6 unread")
    expect(reader.locator("strong")).to_have_text("Luis Reyes")
    assert opens==["0","1"]
    page.click("#mail-gather")
    expect(pane).to_be_hidden()
    page.clock.fast_forward(125000)
    assert len(polls)==3
    page.click("#mail-restore")
    expect(reader.locator("strong")).to_have_text("Luis Reyes")
    page.keyboard.press("Escape")
    expect(pane).to_be_hidden()
    expect(page.locator("#mail-panes")).to_be_empty()
    rows.pop()
    rows.pop()
    call_inbox()
    expect(reader.locator("strong")).to_have_text("A. Harper")
    page.set_viewport_size({"width":390,"height":844})
    capture("mail-mobile")
    page.click("[data-page=account]")
    expect(page.locator("#mail-panes")).to_be_empty()
    expect(page.locator("#account-email")).to_have_text("owner@example.test")
    count=len(polls)
    page.clock.fast_forward(125000)
    assert count==len(polls)
    expect(page.locator("#desktop-voice")).to_be_hidden()
    page.locator("#account-logout").scroll_into_view_if_needed()
    assert page.evaluate("""()=>{
        const rect=document.querySelector('#account-logout').getBoundingClientRect();
        return rect.bottom<document.querySelector('.sidebar').getBoundingClientRect().top;
    }""")
    capture("settings-mobile")
    page.set_viewport_size({"width":1280,"height":780})
    page.mouse.move(750,710)
    capture("settings")
    page.click("#jupiter-open")
    expect(page.locator("#j-access")).to_have_text("Connected")
    expect(page.locator("#j-voice-note")).to_contain_text("Google receives the results you request")
    expect(page.locator("#j-voice-note")).to_contain_text("saved history")
    check_voice_copy()
    page.select_option("#j-profile","stacks")
    page.keyboard.press("Escape")
    page.click("[data-page=overview]")
    page.clock.fast_forward(61000)
    assert len(polls)==count
    page.click("[data-page=account]")
    page.uncheck("#mail-refresh")
    page.reload()
    page.clock.fast_forward(61000)
    expect(page.locator("#mail-panes")).to_be_empty()
    assert len(polls)==count
    page.click("[data-page=account]")
    page.check("#mail-refresh")
    page.click("[data-page=overview]")
    page.clock.fast_forward(125000)
    expect(page.locator("#mail-panes")).to_be_empty()
    assert len(polls)==count
    call_inbox()
    rows[:]=[{"id":"one","name":"<img src=x>","email":"a@example.test","subject":"<script>bad()</script>"+"x"*240}]
    page.clock.fast_forward(61000)
    expect(count_text).to_have_text("1 unread")
    assert reader.locator("script,img").count()==0
    assert "<script>" in reader.inner_text()
    assert reader.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    assert page.evaluate("!JSON.stringify([localStorage,sessionStorage]).includes('example.test')")
    rows.clear()
    page.clock.fast_forward(61000)
    expect(count_text).to_have_text("0 unread")
    expect(reader).to_have_count(0)
    expect(page.locator(".mail-empty")).to_be_visible()
    state["expires"]=True
    page.click("[data-page=account]")
    expect(page.locator("#account-email")).to_have_text("owner@example.test")
    assert actions[-3:]==["account","restore","account"]
    second=context.new_page()
    second.goto(site)
    second.click("[data-page=account]")
    expect(second.locator("#account-email")).to_have_text("owner@example.test")
    page.click("#account-logout")
    for tab in [page,second]:
        expect(tab.locator("#account-signed-out")).to_be_visible()
        expect(tab.locator("#account-email")).to_be_empty()
    second.close()
    page.reload()
    page.click("[data-page=account]")
    expect(page.locator("#account-signed-out")).to_be_visible()
    page.click("#account-signed-out [data-go=vibe]")
    page.fill("#signin-email","owner@example.test")
    page.fill("#signin-password","test-password")
    # A successful login response alone cannot prove persistence.
    state["block"]=True
    page.click("#password-login-button")
    expect(page.locator("#vibe-login-status")).to_contain_text("Allow site data")
    expect(page.locator("#vibe-workspace")).to_be_hidden()
    state["block"]=False
    state["history_down"]=True
    page.click("#password-login-button")
    expect(page.locator("#vibe-recovery")).to_be_visible()
    expect(page.locator("#vibe-signin")).to_be_hidden()
    state["history_down"]=False
    page.click("#vibe-retry")
    expect(page.locator("#vibe-workspace")).to_be_visible()
    page.reload()
    page.click("[data-page=account]")
    expect(page.locator("#account-email")).to_have_text("owner@example.test")
    assert page.evaluate("!sessionStorage.getItem('aiStudioSession')")
    page.click("#account-logout")
    expect(page.locator("#account-signed-out")).to_be_visible()
    # Simulate another tab saving a session while this tab misses its broadcast.
    state["signed"]=True
    page.click("[data-page=overview]")
    page.click("#desktop-options")
    page.fill("#desktop-question","Check my email")
    page.press("#desktop-question","Enter")
    expect(count_text).to_have_text("0 unread")
    expect(page.locator("#mail-center")).to_be_visible()
    expect(page.locator("#vibe-signin")).to_be_hidden()
    page.click("[data-page=account]")
    page.click("#account-logout")
    expect(page.locator("#account-signed-out")).to_be_visible()
    # A magic link can be opened in an existing tab, triggering only hashchange.
    page.goto(site+"#refresh_token=fixture-only&type=magiclink")
    expect(page.locator("#account-email")).to_have_text("owner@example.test")
    assert page.url==site and actions.count("link-session")==1
    assert "fixture-only" not in page.evaluate("JSON.stringify([localStorage,sessionStorage])")
    assert not {"chat","save","live-token","jupiter-oauth","jupiter-dictate"} & set(actions)
    assert not errors,errors
    browser.close()
    print("PASS settings, mail arrival, deduplication, mail privacy, on-demand refresh, session recovery and cross-tab logout")
