"""Owner-facing UI with fake mail and sign-in responses. Safe for preview runs."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
site = os.environ.get("STUDIO_TEST_SITE", "https://studio.test/")
state = {"signed": True, "version": 1, "offline": False, "expires": False}
actions = []
polls = []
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
            state["signed"]=True
            return route.fulfill(json={"signedIn":True})
        if action=="logout":
            state["signed"]=False
            return route.fulfill(json={"signedIn":False})
        if not state["signed"] or state["expires"]:
            return route.fulfill(status=401,json={"error":"Please sign in."})
        if action=="account":
            return route.fulfill(json={"email":"owner@example.test","role":"super_admin"})
        if action=="history":
            return route.fulfill(json={"messages":[]})
        if action=="session":
            return route.fulfill(json={"ok":True})
        if action=="jupiter-remote":
            if data["service"]=="mail-bubbles":
                assert data["account"]=="workspace"
                version=str(state["version"])*64
                polls.append(data["query"])
                if data["query"]==version:
                    return route.fulfill(json={"unchanged":True,"version":version})
                return route.fulfill(json={"items":rows,"version":version})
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


def fits():
    assert page.evaluate("""()=>{
      const box=id=>document.getElementById(id).getBoundingClientRect();
      const p=box('mail-pill'),b=box('mail-icons'),v=box('desktop-voice');
      return p.left>=0 && p.top>=0 && p.right<=innerWidth && b.left>=0 && b.right<=innerWidth
        && p.bottom<v.top && (p.right<=b.left || p.top>=b.bottom) && p.width>225;
    }""")


with sync_playwright() as playwright:
    browser=playwright.chromium.launch()
    context=browser.new_context(viewport={"width":1280,"height":780})
    context.route("**/*",handle)
    page=context.new_page()
    page.clock.install()
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.goto(site)
    icons=page.locator("#mail-icons button")
    pill=page.locator("#mail-pill")
    expect(icons).to_have_count(5)
    expect(pill).to_be_hidden()
    assert page.locator(".sidebar #jupiter-open").count()==0
    assert not page.locator("#mail-bubbles").inner_text().strip()
    capture("mail-desktop")
    icons.first.click()
    expect(pill).to_be_visible()
    assert pill.locator("dd").all_text_contents()==["Maya Chen","maya@example.test","A few notes for the winter issue"]
    assert len(polls)==1
    fits()
    capture("mail-open")
    icons.nth(2).click()
    expect(page.locator("#mail-name")).to_have_text("Nina Shah")
    expect(page.locator("#mail-icons [aria-expanded=true]")).to_have_count(1)
    page.clock.fast_forward(61000)
    page.wait_for_function("document.querySelector('#mail-name').textContent==='Nina Shah'")
    assert polls==["","1"*64]
    rows.insert(0,{"id":"new","name":"A. Harper","email":"harper@example.test","subject":"Notes for Monday"})
    rows.pop()
    state["version"]=2
    page.clock.fast_forward(61000)
    expect(icons.first).to_have_attribute("data-id","new")
    expect(page.locator("#mail-name")).to_have_text("Nina Shah")
    page.keyboard.press("Escape")
    expect(pill).to_be_hidden()
    expect(page.locator("#mail-name")).to_be_empty()
    icons.first.click()
    expect(page.locator("#mail-name")).to_have_text("A. Harper")
    for width,height in [(1024,620),(820,600),(390,844),(320,568)]:
        page.set_viewport_size({"width":width,"height":height})
        fits()
        if width==390:
            capture("mail-mobile")
    icons.first.click()
    expect(pill).to_be_hidden()
    page.click("[data-page=account]")
    expect(icons).to_have_count(0)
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
    page.select_option("#j-profile","stacks")
    page.keyboard.press("Escape")
    page.click("[data-page=overview]")
    page.clock.fast_forward(61000)
    assert len(polls)==count
    page.click("[data-page=account]")
    page.uncheck("#mail-bubbles-enabled")
    page.reload()
    page.clock.fast_forward(61000)
    expect(icons).to_have_count(0)
    assert len(polls)==count
    page.click("[data-page=account]")
    page.check("#mail-bubbles-enabled")
    page.click("[data-page=overview]")
    expect(icons).to_have_count(5)
    page.click("#desktop-options")
    page.fill("#desktop-question","Show me my top five emails")
    page.press("#desktop-question","Enter")
    expect(page.locator("#desktop-results")).to_be_visible()
    expect(page.locator(".result-envelope")).to_have_count(1)
    page.click(".result-envelope")
    expect(page.locator("#result-pill dd")).to_have_text(["Maya","m@example.test","Hi"])
    expect(page.locator("#mail-bubbles")).to_be_hidden()
    page.click("#cards-close")
    expect(page.locator("#mail-bubbles")).to_be_visible()
    rows[:]=[{"id":"one","name":"<img src=x>","email":"a@example.test","subject":"<script>bad()</script>"+"x"*240}]
    state["version"]=3
    page.clock.fast_forward(61000)
    expect(icons).to_have_count(1)
    icons.first.click()
    assert pill.locator("script,img").count()==0
    assert "<script>" in pill.inner_text()
    assert page.evaluate("document.querySelector('#mail-pill').scrollWidth<=document.querySelector('#mail-pill').clientWidth")
    assert page.evaluate("!JSON.stringify([localStorage,sessionStorage]).includes('example.test')")
    rows.clear()
    state["version"]=4
    page.clock.fast_forward(61000)
    expect(page.locator("#mail-bubbles")).to_be_hidden()
    expect(page.locator("#mail-subject")).to_be_empty()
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
    page.click("#password-login-button")
    expect(page.locator("#vibe-workspace")).to_be_visible()
    page.reload()
    page.click("[data-page=account]")
    expect(page.locator("#account-email")).to_have_text("owner@example.test")
    assert page.evaluate("!sessionStorage.getItem('aiStudioSession')")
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
    print("PASS settings, mail arrival, deduplication, header privacy, responsive view, session recovery and cross-tab logout")
