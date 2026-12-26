"""Cabinet UI integration. Fixture data only, no external writes or real microphones."""
import io
import os
from pathlib import Path
import wave

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
site = os.environ.get("STUDIO_TEST_SITE", "https://studio.test/").rstrip("/") + "/"
folder = dict(id="demo", cabinet="River Studio", title="Blue Coast Report", summary="Research")
signed = True
ambiguous = False
offline = False
speech = ""
writes, other, errors = [], [], []
reads, delayed = [], []
hold_open = False
items = [
    dict(id="ref", kind="link", title="Public site", body="", url="https://example.org/"),
    dict(id="bad", kind="link", title="Unsafe", body="", url="javascript:alert(1)"),
    dict(id="notes", kind="note", title="Brief <strong>one</strong>", body="Draft", revision=1),
    dict(id="task", kind="task", title="Check dates", body="Verify the inventory.", done=False, revision=1),
]
sample = io.BytesIO()
with wave.open(sample, "wb") as wav:
    wav.setparams((1, 2, 16000, 0, "NONE", ""))
    wav.writeframes(bytes(32000))


def handle(route):
    request = route.request
    if not request.url.startswith(site):
        return route.abort()
    path = request.url[len(site):].split("?")[0]
    if path == "api/workspace":
        body = request.post_data_json
        action = body.pop("action")
        if action == "restore":
            return route.fulfill(json={"signedIn": signed})
        if action == "logout":
            return route.fulfill(json={"signedIn": False})
        if not signed:
            return route.fulfill(status=401, json={"error": "Please sign in."})
        if action in ("history", "session", "account"):
            return route.fulfill(json={"ok": True, "messages": [], "role": "super_admin", "email": "demo@example.test"})
        if action == "audio-library":
            return route.fulfill(json={"material": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="})
        if action == "jupiter-dictate":
            return route.fulfill(json={"text": speech})
        if action == "cabinet-list":
            reads.append(action)
            if offline:
                return route.fulfill(status=503, json={"error": "Offline"})
            choices = [folder]
            if ambiguous:
                choices.append({**folder, "id": "alt", "cabinet": "Other"})
            return route.fulfill(json={"folders": choices})
        if action == "cabinet-open":
            reads.append(action)
            assert body == {"folderId": "demo"}
            if hold_open:
                delayed.append(route)
                return
            return route.fulfill(json={"items": items})
        if action in ("cabinet-add", "cabinet-update"):
            assert body.pop("folderId") == "demo"
            writes.append(action)
            if action == "cabinet-add":
                row = {**body, "revision": 1, "done": False}
                items.append(row)
            else:
                row = next(x for x in items if x["id"] == body["id"])
                if row["revision"] != body["revision"]:
                    return route.fulfill(status=409, json={"error": "This Cabinet item changed."})
                row.update(body)
                row["revision"] += 1
            return route.fulfill(json={"item": row})
        other.append(action)
        return route.abort()
    if request.method != "GET" or path.startswith("api/"):
        other.append(path)
        return route.abort()
    if site != "https://studio.test/":
        return route.continue_()
    asset = root / (path or "index.html")
    return route.fulfill(path=str(asset)) if asset.is_file() else route.abort()


def ready_for_command():
    # Use the same ready signal visible to the owner on the hosted site.
    expect(q("#desktop-voice")).to_have_attribute("aria-pressed", "false")


def navigate(text):
    ready_for_command()
    if q("#direction").is_visible():
        field = q("#direction")
    else:
        q("#desktop-options").click()
        field = q("#desktop-question")
    field.fill(text)
    field.press("Enter")
    ready_for_command()


def speak(text):
    global speech
    ready_for_command()
    speech = text
    q("#desktop-options").click()
    q("#desktop-recording").set_input_files(
        {"name": "example.wav", "mimeType": "audio/wav", "buffer": sample.getvalue()})


def fits(*selectors):
    for selector in selectors:
        element = q(selector).first
        expect(element).to_be_visible()
        assert element.evaluate("""el=>{
            const r=el.getBoundingClientRect();
            return r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&
              el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }"""), (selector, element.bounding_box(), page.viewport_size)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    page.set_default_timeout(5000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", handle)
    page.goto(site, wait_until="networkidle")
    q = page.locator
    expect(q("#cabinet-page")).to_be_hidden()
    expect(q(".sidebar .nav").nth(1)).to_have_attribute("data-page", "cabinet")
    q('[data-page="cabinet"]').click()
    page.mouse.move(800, 80)
    # Cabinet starts with the closed project on the desk; its compact control
    # restores the original picker without changing the global navigation.
    expect(q(".cb-desk .cb-file")).to_contain_text("Blue Coast Report")
    expect(q(".cb-desk .cb-file .cb-folio")).to_be_visible()
    expect(q(".cb-desk .cb-file .cb-filetab")).to_contain_text("Blue Coast Report")
    expect(q(".cb-mini-cabinet")).to_have_attribute("aria-label", "Restore Cabinet")
    assert not q("#cabinet-page").evaluate("el => el.getAnimations({subtree:true}).length")
    for width, height in ((1440, 900), (390, 844), (320, 640)):
        page.set_viewport_size({"width": width, "height": height})
        fits(".cb-desk .cb-file", ".cb-mini-cabinet", "#desktop-voice", "#direction")
        corner = q(".cb-mini-cabinet").bounding_box()
        assert corner["x"] > width * .7 and corner["y"] > height * .7
        for element in (".cb-desk .cb-file", ".cb-mini-cabinet"):
            for control in ("#desktop-voice", "#direction"):
                assert q(element).first.evaluate("""(el, selector) => {
                    const a = el.getBoundingClientRect(), b = document.querySelector(selector).getBoundingClientRect();
                    return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
                }""", control)
            if width <= 760:
                assert q(element).first.evaluate("""el => el.getBoundingClientRect().bottom <=
                    document.querySelector('.sidebar').getBoundingClientRect().top + 1""")
    page.set_viewport_size({"width": 1440, "height": 900})
    q(".cb-mini-cabinet").focus()
    q(".cb-mini-cabinet").press("Enter")
    expect(q(".cb-drawers .cb-file")).to_contain_text("Blue Coast Report")
    expect(q(".cb-mini-cabinet")).to_be_hidden()
    q(".cb-to-desk").click()
    expect(q(".cb-desk .cb-file")).to_be_visible()
    assert reads == ["cabinet-list"]  # No prefetch of private contents or duplicate list reads.
    hold_open = True
    q(".cb-open-cue").click()
    expect(q(".cb-content")).to_have_attribute("aria-busy", "true")
    expect(q(".cb-desk .cb-folio")).to_be_visible()
    q(".cb-mini-cabinet").click()
    expect(q(".cb-drawers")).to_be_visible()
    hold_open = False
    delayed.pop().fulfill(json={"items": items})
    expect(q(".cb-spread")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(q(".cb-desk .cb-file")).to_be_visible()
    navigate("Open the folder")
    expect(q(".cb-spread")).to_be_visible()
    expect(q(".cb-mini-cabinet")).to_be_visible()
    page.keyboard.press("Escape")
    expect(q(".cb-desk .cb-file")).to_be_visible()
    q(".cb-desk .cb-file").focus()
    q(".cb-desk .cb-file").press("Enter")
    expect(q(".cb-spread")).to_be_visible()
    expect(q(".cb-spread.cb-book .cb-left .cb-lip")).to_be_visible()
    expect(q(".cb-spread.cb-book .cb-right .cb-pad .cb-jot")).to_be_visible()
    expect(q(".cb-jot")).to_contain_text("Brief <strong>one</strong>")
    expect(q(".cb-jot")).to_contain_text("Draft")
    expect(q(".cb-jot")).to_have_attribute("aria-describedby", "cb-page-text")
    q(".cb-jot").click()
    expect(q(".cb-right .cb-pad .cb-write")).to_be_visible()
    expect(q(".cb-left")).to_have_attribute("inert", "")
    expect(q(".cb-editor input")).to_have_value("Brief <strong>one</strong>")
    q(".cb-editor textarea").fill("Unsaved draft")
    q('.cb-editor-actions button').first.click()
    expect(q(".cb-jot")).to_contain_text("Draft")
    assert writes == []
    navigate("Open the notepad")
    expect(q(".cb-editor input")).to_have_value("Brief <strong>one</strong>")
    navigate("Cancel")
    speak("New note")
    expect(q(".cb-editor")).to_be_visible()
    navigate("Cancel")
    assert writes == []
    expect(q(".cb-source")).to_have_count(1)
    expect(q(".cb-source")).to_have_attribute("rel", "noopener noreferrer")
    expect(q(".cb-note")).to_contain_text("Brief <strong>one</strong>")
    expect(q(".cb-note strong strong")).to_have_count(0)
    fits(".cb-note", ".cb-task", ".cb-switch", "#direction", "#desktop-voice", "#desktop-options")
    navigate("Explode")
    expect(q(".cb-board")).to_be_visible()
    expect(q(".cb-jot")).to_have_count(0)
    speak("Gather")
    expect(q(".cb-board")).to_have_count(0)
    expect(q(".cb-jot")).to_contain_text("Brief <strong>one</strong>")
    navigate("Show the evidence board")
    expect(q(".cb-board")).to_be_visible()
    speak("Together.")
    expect(q(".cb-board")).to_have_count(0)
    q(".cb-task").click()
    expect(q(".cb-save")).to_have_text("Complete task")
    expect(q(".cb-mini-cabinet")).to_be_hidden()
    q('.cb-editor-actions button').first.click()
    assert writes == []
    navigate("Open task one")
    expect(q(".cb-editor")).to_be_visible()
    navigate("Complete task")
    expect(q(".cb-done")).to_be_visible()
    q(".cb-note").click()
    q(".cb-editor textarea").fill("Edited on the desk")
    q(".cb-save").click()
    expect(q(".cb-note")).to_contain_text("Edited on the desk")
    navigate("Add a note Keep this in the folder")
    expect(q(".cb-editor input")).to_have_value("Keep this in the folder")
    navigate("Set the note text to Verify the dates")
    expect(q(".cb-editor textarea")).to_have_value("Verify the dates")
    navigate("Save note")
    expect(q(".cb-note")).to_have_count(2)
    expect(q(".cb-jot")).to_contain_text("Keep this in the folder")
    expect(q(".cb-jot")).to_contain_text("Verify the dates")
    q(".cb-note-prev").click()
    expect(q(".cb-jot")).to_contain_text("Brief <strong>one</strong>")
    navigate("Next note")
    expect(q(".cb-jot")).to_contain_text("Keep this in the folder")
    speak("Previous note")
    expect(q(".cb-jot")).to_contain_text("Brief <strong>one</strong>")
    q(".cb-note-next").click()
    expect(q(".cb-jot")).to_contain_text("Keep this in the folder")
    navigate("Explode")
    expect(q(".cb-board")).to_be_visible()
    expect(q(".cb-jot")).to_have_count(0)
    speak("Gather")
    expect(q(".cb-jot")).to_contain_text("Keep this in the folder")
    speak("Open the notepad")
    expect(q(".cb-editor input")).to_have_value("Keep this in the folder")
    expect(q(".cb-editor textarea")).to_have_value("Verify the dates")
    navigate("Cancel")
    assert writes == ["cabinet-update", "cabinet-update", "cabinet-add"]
    q(".cb-pad .cb-add").click()
    q(".cb-editor input").fill("Verify the date")
    q(".cb-save").click()
    expect(q(".cb-task")).to_have_count(2)
    assert writes == ["cabinet-update", "cabinet-update", "cabinet-add", "cabinet-add"]
    q(".cb-note").first.click()
    items[2]["revision"] += 1
    q(".cb-save").click()
    expect(q(".cb-report")).to_contain_text("changed")
    q(".cb-editor-actions button").first.click()
    q(".cb-switch").click()
    navigate("Open audio studio")
    expect(q("#library-page")).to_be_visible()
    q("#audio-close").click()
    expect(q(".cb-board")).to_be_visible()
    q(".cb-switch").click()
    page.reload(wait_until="networkidle")
    expect(q("#cabinet-page")).to_be_hidden()
    speak("Open River's Coast Report folder")
    expect(q(".cb-note")).to_have_count(2)
    expect(q(".cb-done")).to_have_count(1)
    navigate("Close cabinet")
    expect(q("#cabinet-page")).to_be_hidden()
    navigate("Show my cabinet")
    expect(q(".cb-file")).to_be_visible()
    navigate("Restore cabinet")
    expect(q(".cb-drawers .cb-file")).to_be_visible()
    speak("Back to desk")
    expect(q(".cb-desk .cb-file")).to_be_visible()
    ambiguous = True
    q('[aria-label="Refresh Cabinet"]').click()
    expect(q(".cb-desk .cb-file")).to_have_count(2)
    navigate("Open the folder")
    expect(q(".cb-desk .cb-file")).to_have_count(2)
    expect(q(".cb-spread")).to_have_count(0)
    navigate("Open Coast Report")
    expect(q(".cb-file")).to_have_count(2)
    expect(q(".cb-status")).to_contain_text("Choose")
    ambiguous = False
    offline = True
    q('[aria-label="Refresh Cabinet"]').click()
    expect(q(".cb-blank")).to_contain_text("could not load")
    offline = False
    q(".cb-blank button").click()
    q(".cb-file").click()
    expect(q(".cb-source")).to_be_visible()
    for width, height in ((1440, 900), (1280, 720), (1024, 768), (820, 1180), (390, 844), (320, 640)):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(290)
        fits(".cb-source", ".cb-switch", "#desktop-voice", "#direction", "[data-page=cabinet]")
        assert q("html").evaluate("el => el.scrollWidth <= innerWidth+1")
        if width <= 760:
            q(".cb-task").first.click()
            fits(".cb-save")
            q(".cb-editor-actions button").first.click()
            q(".cb-source").first.scroll_into_view_if_needed()
    # A reviewed Drive root changes the source presentation without navigating
    # to any external service. All addresses and names here are synthetic.
    items.insert(0, dict(id="contact", kind="note", title="River Studio", body="river@example.test", revision=1))
    items.extend([
        dict(id="drive", kind="link", title="Project folder", body="", url="https://drive.google.com/drive/folders/root123"),
        *[dict(id=name.lower(), kind="link", title=name, body="", url="https://drive.google.com/drive/folders/" + name.lower() + "123")
          for name in ("Articles", "Slides", "Photos", "PDFs")],
        dict(id="sheet", kind="link", title="Project sheet", body="", url="https://docs.google.com/spreadsheets/d/sheet123/edit"),
        dict(id="lookalike", kind="link", title="Lookalike", body="", url="https://drive.google.com.example.org/drive/folders/fake123"),
        dict(id="other-contact", kind="note", title="Other Person", body="other@example.test", revision=1),
    ])
    page.set_viewport_size({"width": 1280, "height": 720})
    q('[aria-label="Refresh Cabinet"]').click()
    expect(q('.cb-drive-open')).to_have_attribute('href', 'https://drive.google.com/drive/folders/root123')
    expect(q('.cb-tray .cb-tab')).to_have_count(4)
    for name in ('Articles', 'Slides', 'Photos', 'PDFs'):
        expect(q('.cb-tray .cb-tab').get_by_text(name, exact=True)).to_be_visible()
    expect(q('.cb-refs').get_by_text('Project sheet')).to_be_visible()
    expect(q('.cb-refs').get_by_text('Public site')).to_be_visible()
    expect(q('.cb-refs').get_by_text('Lookalike')).to_be_visible()
    expect(q('.cb-tray').get_by_text('Lookalike')).to_have_count(0)
    for link in q('.cb-sources a').all():
        expect(link).to_have_attribute('target', '_blank')
        expect(link).to_have_attribute('rel', 'noopener noreferrer')
        expect(link).to_have_attribute('referrerpolicy', 'no-referrer')
    expect(q('.cb-contact')).to_have_count(1)
    expect(q('.cb-contact')).to_contain_text('river@example.test')
    expect(q('.cb-jot')).not_to_contain_text('river@example.test')
    before = list(writes)
    # A contact stored before the first note must not shift the page numbers.
    navigate("Open note one")
    expect(q(".cb-write input")).to_have_value("Brief <strong>one</strong>")
    navigate("Cancel")
    speak("Open note two")
    expect(q(".cb-write input")).to_have_value("Keep this in the folder")
    navigate("Cancel")
    fits('.cb-photo', '.cb-drive-open', '.cb-slip .cb-tab', '.cb-contact', '.cb-open-pocket')
    expect(q('.cb-photo')).to_have_attribute('href', 'https://drive.google.com/drive/folders/photos123')
    expect(q('.cb-pocket .cb-note:visible')).to_have_count(1)
    q('.cb-open-pocket').click()
    expect(q('.cb-open-pocket')).to_have_attribute('aria-expanded', 'true')
    expect(q('.cb-pocket .cb-note:visible')).to_have_count(4)
    page.keyboard.press('Escape')
    expect(q('.cb-packed .cb-open-pocket')).to_have_attribute('aria-expanded', 'false')
    speak('Open the pocket')
    expect(q('.cb-open-pocket')).to_have_attribute('aria-expanded', 'true')
    navigate('Close the pocket')
    expect(q('.cb-open-pocket')).to_have_attribute('aria-expanded', 'false')
    for width, height in ((320, 640), (390, 844), (1280, 720)):
        page.set_viewport_size({'width': width, 'height': height})
        q('.cb-jot').click()
        fits('.cb-write textarea', '.cb-save')
        q('.cb-editor-actions button').first.click()
        expect(q('.cb-left')).to_be_visible()
    assert before == writes
    navigate('Open the contact note')
    expect(q('.cb-editor input')).to_have_value('River Studio')
    expect(q('.cb-editor textarea')).to_have_value('river@example.test')
    navigate('Cancel')
    expect(q('.cb-editor')).to_have_count(0)
    speak('What is River’s email address?')
    expect(q('.cb-editor input')).to_have_value('River Studio')
    expect(q('.cb-editor textarea')).to_have_value('river@example.test')
    navigate('Cancel')
    expect(q('.cb-editor')).to_have_count(0)
    navigate('What is Other Person’s email address?')
    expect(q('.cb-status')).to_contain_text('No unique contact note')
    expect(q('.cb-editor')).to_have_count(0)
    q('#desktop-options').click()
    q('#desktop-history').click()
    q('#vibe-text').fill("Show River's email")
    q('#vibe-text').press('Enter')
    expect(q('#vibe-page')).to_be_hidden()
    expect(q('.cb-editor textarea')).to_have_value('river@example.test')
    assert 'river@example.test' not in q('#vibe-messages').text_content()
    navigate('Cancel')
    expect(q('.cb-editor')).to_have_count(0)
    navigate('Show project files')
    expect(q('.cb-drive-open')).to_be_focused()
    page.evaluate('''() => {
      window.testDriveClicks = [];
      document.querySelector('.cb-drive').addEventListener('click', event => {
        const link = event.target.closest('a');
        if (link) {
          event.preventDefault();
          window.testDriveClicks.push(link.href);
          event.currentTarget.dataset.clickCount = window.testDriveClicks.length;
        }
      });
    }''')
    navigate('Open Articles in Drive')
    expect(q('.cb-drive')).to_have_attribute('data-click-count', '1')
    assert page.evaluate('window.testDriveClicks') == ['https://drive.google.com/drive/folders/articles123']
    navigate('Open unmatched in Drive')
    expect(q('.cb-status')).to_contain_text('Choose a Drive link')
    assert len(page.evaluate('window.testDriveClicks')) == 1
    speak('Open the slides folder.')
    expect(q('.cb-drive')).to_have_attribute('data-click-count', '2')
    assert page.evaluate('window.testDriveClicks[1]') == 'https://drive.google.com/drive/folders/slides123'
    navigate('Open the project folder in Google Drive')
    expect(q('.cb-drive')).to_have_attribute('data-click-count', '3')
    assert page.evaluate('window.testDriveClicks[2]') == 'https://drive.google.com/drive/folders/root123'
    navigate('Open the project sheet')
    expect(q('.cb-drive')).to_have_attribute('data-click-count', '4')
    assert page.evaluate('window.testDriveClicks[3]') == 'https://docs.google.com/spreadsheets/d/sheet123/edit'
    navigate('Open Lookalike in Drive')
    expect(q('.cb-status')).to_contain_text('Choose a Drive link')
    assert len(page.evaluate('window.testDriveClicks')) == 4
    assert writes == before
    for width, height in ((1280, 720), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        q('.cb-contact').scroll_into_view_if_needed()
        fits('.cb-contact')
        assert q('html').evaluate('el => el.scrollWidth <= innerWidth+1')
        q('.cb-switch').click()
        q('.cb-contact').scroll_into_view_if_needed()
        fits('.cb-contact')
        q('.cb-switch').click()
    assert not page.evaluate("""()=>[localStorage, sessionStorage].some(s=>
      Object.values(s).some(value=>/river@example[.]test|other@example[.]test|root123/.test(value)))""")
    # Empty notebook state does not invent a note or write anything.
    saved_items = items[:]
    items[:] = [item for item in items if item["kind"] != "note"]
    q('[aria-label="Refresh Cabinet"]').click()
    expect(q('.cb-note')).to_have_count(0)
    expect(q('.cb-jot')).to_have_count(0)
    expect(q('.cb-task').first).to_be_visible()
    assert writes == before
    items[:] = saved_items
    q('[aria-label="Refresh Cabinet"]').click()
    expect(q('.cb-note').first).to_be_visible()
    signed = False
    page.evaluate("window.studioSession.logout()")
    expect(q(".cb-blank")).to_contain_text("Sign in")
    expect(q('.cb-contact,.cb-drive')).to_have_count(0)
    assert 'river@example.test' not in q('#cabinet-page').inner_text()
    assert not q("#cabinet-page").get_by_text("Coast Report", exact=False).count()
    assert not page.evaluate("""()=>[localStorage, sessionStorage].some(s=>
      Object.values(s).some(value=>/Coast Report|Edited on the desk/.test(value)))""")
    assert not errors, errors
    assert not other, other
    browser.close()
    print("PASS Cabinet desk and drawers, deferred reads, layout, access, links, voice and text, changes, conflict, reload, Audio return and logout")
