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
            if data["service"]=="unread-header":
                assert data["account"]=="workspace"
                opens.append(data["query"])
                return route.fulfill(json={"header":next((row for row in rows if row["id"]==data["query"]),None)})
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


def settled(pill):
    # The pills start outside the group at the selected envelope.
    pill.evaluate("el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})))")
    assert pill.evaluate("""el=>{
      const parts=[...el.querySelectorAll('dd')];
      const boxes=parts.map(e=>e.getBoundingClientRect());
      return getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)' && parts.length===3
        && parts.every(e=>getComputedStyle(e).backgroundImage!=='none' && parseFloat(getComputedStyle(e).borderRadius)>=20)
        && boxes.every((a,i)=>a.left>=0 && a.right<=innerWidth+1 && a.height>30
          && boxes.every((b,j)=>i===j||a.bottom+5<=b.top||b.bottom+5<=a.top||a.right+5<=b.left||b.right+5<=a.left));
    }""")


def fits():
    settled(pill)
    assert page.evaluate("""()=>{
      const box=id=>document.getElementById(id).getBoundingClientRect();
      const p=box('mail-pill'),b=document.querySelector('#mail-icons [aria-expanded=true]').getBoundingClientRect(),v=box('desktop-voice');
      return p.left>=0 && p.top>=0 && p.right<=innerWidth && b.left>=0 && b.right<=innerWidth
        && p.bottom<v.top && (p.right<=b.left || p.left>=b.right || p.top>=b.bottom || p.bottom<=b.top) && p.width>225;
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
    def call_inbox():
        page.click("#desktop-options")
        page.fill("#desktop-question","Show all unread emails")
        page.press("#desktop-question","Enter")
        expect(icons).to_have_count(5)
    page.clock.fast_forward(125000)
    expect(page.locator("#mail-bubbles")).to_be_hidden()
    assert not polls and not opens
    call_inbox()
    expect(pill).to_be_hidden()
    assert page.locator(".sidebar #jupiter-open").count()==0
    assert not opens and "Maya" not in page.locator("#mail-bubbles").inner_text()
    expect(page.locator("#field-count")).to_have_text("5")
    capture("mail-desktop")
    icons.first.click()
    expect(pill).to_be_visible()
    assert pill.locator("dd").all_text_contents()==["Maya Chen","maya@example.test","A few notes for the winter issue"]
    assert len(polls)==1
    fits()
    capture("mail-open")
    icons.last.click()
    fits()
    assert pill.evaluate("""el=>{
      const [name,email,subject]=[...el.querySelectorAll('dd')].map(e=>e.getBoundingClientRect());
      const button=document.querySelector('#mail-icons [aria-expanded=true]').getBoundingClientRect();
      return name.top>button.bottom && name.bottom<email.top && email.bottom<subject.top
        && Math.abs(email.left+email.width/2-button.left-button.width/2)<2;
    }""")
    capture("mail-bottom")
    icons.nth(2).click()
    fits()
    capture("mail-middle")
    expect(page.locator("#mail-name")).to_have_text("Nina Shah")
    expect(page.locator("#mail-icons [aria-expanded=true]")).to_have_count(1)
    page.clock.fast_forward(61000)
    page.wait_for_function("document.querySelector('#mail-name').textContent==='Nina Shah'")
    assert polls==[{"filters":{},"page":""}]*2 and opens==["0","4","2"]
    rows.insert(0,{"id":"new","name":"A. Harper","email":"harper@example.test","subject":"Notes for Monday"})
    rows.pop()
    state["version"]=2
    page.clock.fast_forward(61000)
    expect(icons.nth(3)).to_have_attribute("aria-expanded","true")
    assert len(opens)==3
    expect(page.locator("#mail-name")).to_have_text("Nina Shah")
    page.keyboard.press("Escape")
    expect(pill).to_be_hidden()
    expect(page.locator("#mail-name")).to_be_empty()
    icons.first.click()
    expect(page.locator("#mail-name")).to_have_text("A. Harper")
    for width,height in [(1024,620),(820,600),(390,844),(320,568)]:
        page.set_viewport_size({"width":width,"height":height})
        page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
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
    page.clock.fast_forward(125000)
    expect(icons).to_have_count(0)
    assert len(polls)==count
    call_inbox()
    page.click("#desktop-options")
    page.fill("#desktop-question","Show me my top five emails")
    page.press("#desktop-question","Enter")
    expect(page.locator("#desktop-results")).to_be_visible()
    expect(page.locator(".result-envelope")).to_have_count(1)
    page.click(".result-envelope")
    expect(page.locator("#result-pill dd")).to_have_text(["Maya","m@example.test","Hi"])
    settled(page.locator("#result-pill"))
    expect(page.locator("#mail-bubbles")).to_be_hidden()
    page.click("#cards-close")
    expect(page.locator("#mail-bubbles")).to_be_visible()
    rows[:]=[{"id":"one","name":"<img src=x>","email":"a@example.test","subject":"<script>bad()</script>"+"x"*240}]
    state["version"]=3
    page.clock.fast_forward(61000)
    expect(icons).to_have_count(1)
    icons.first.click()
    expect(pill).to_be_visible()
    assert pill.locator("script,img").count()==0
    assert "<script>" in pill.inner_text()
    settled(pill)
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
    expect(page.locator("#field-count")).to_have_text("0")
    expect(page.locator("#mail-field")).to_be_visible()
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
    print("PASS settings, mail arrival, deduplication, header privacy, responsive view, session recovery and cross-tab logout")
