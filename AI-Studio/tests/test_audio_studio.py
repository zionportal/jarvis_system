"""Exercise the real Audio UI with fabricated projects. Never let service calls through."""
import base64
import io
import json
import os
from pathlib import Path
import re
import sys
import wave

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
site = os.environ.get("STUDIO_TEST_SITE", "https://studio.test/").rstrip("/") + "/"
if os.environ.get("STUDIO_TEST_SPEECH") == "windows":
    sys.path.insert(0, str(root / "bridge"))
    import local_speech
else:
    local_speech = None

wav = io.BytesIO()
with wave.open(wav, "wb") as f:
    f.setparams((1, 2, 24000, 0, "NONE", ""))
    f.writeframes(bytes(48000))
sample = base64.b64encode(wav.getvalue()).decode()
calls, paid, spoken, errors = [], [], [], []
signed = True
offline = False
catalog = True
utterance = ""
fail_at = None


def fixture(route):
    request = route.request
    path = request.url.removeprefix(site)
    if path == "voices.json" and not catalog:
        return route.fulfill(status=503,body="Unavailable")
    if path == "api/workspace":
        body = request.post_data_json
        action = body["action"]
        calls.append(action)
        if action == "restore":
            return route.fulfill(json={"signedIn": signed})
        if action == "audio-library" and signed:
            return route.fulfill(json={"material": base64.b64encode(bytes(range(32))).decode()})
        if action == "jupiter-dictate":
            return route.fulfill(json={"text": utterance})
        if action == "jupiter-speech":
            assert body["service"] == "speech" and body["account"] == "local"
            spoken.append(body["query"])
            if offline:
                return route.fulfill(status=503, json={"error": "Jupiter is offline."})
            reply = local_speech.speak(body["query"]) if local_speech else {"audio": sample}
            return route.fulfill(json=reply)
        if action == "jupiter-remote" and body["service"] == "calendar":
            return route.fulfill(json={"source": "Fixture", "items": ["9:00 AM · Studio check"]})
        if action == "session" and signed:
            return route.fulfill(json={"ok": True})
        if action == "account" and signed:
            return route.fulfill(json={"email": "owner@example.test", "role": "super_admin"})
        if action == "logout":
            return route.fulfill(json={"signedIn": False})
        return route.fulfill(status=401, json={"error": "Please sign in."})
    if path in ("api/generate", "api/write", "api/transcribe"):
        paid.append((path, request.post_data_json))
        if fail_at == len(paid):
            return route.fulfill(status=502, json={"error": "Test interruption."})
        if path == "api/write" and request.post_data_json["format"] == "story":
            return route.fulfill(json={"text": "# North\nNarrator: Moonrise.\nCharacter 1: I see it."})
        if path == "api/write":
            return route.fulfill(json={"text": "Host: Shall we begin?\nGuest: Yes, let's go."})
        if path == "api/transcribe":
            return route.fulfill(json={"words": [{"text": "Listen", "start": .1}]})
        return route.fulfill(json={"audio": sample})
    if request.method != "GET" or not request.url.startswith(site) or path.startswith("api/"):
        return route.abort()
    if site != "https://studio.test/":
        return route.continue_()
    target = root / (path or "index.html")
    return route.fulfill(path=str(target)) if target.is_file() else route.abort()


def setup():
    p = browser.new_page(viewport={"width": 1672, "height": 941}, reduced_motion="reduce")
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.route("**/*", fixture)
    p.set_default_timeout(6000)
    if site != "https://studio.test/":
        p.set_default_navigation_timeout(30000)
    p.goto(site)
    return p


def typed(text):
    if page.locator("#studio-page").is_visible():
        field = page.locator("#direction")
    else:
        page.click("#desktop-options")
        field = page.locator("#desktop-question")
    field.fill(text)
    field.press("Enter")
    expect(page.locator("#desktop-voice")).to_have_attribute("aria-pressed", "false")


def say(text):
    global utterance
    utterance = text
    page.click("#desktop-options")
    page.locator("#desktop-recording").set_input_files(
        {"name": "command.wav", "mimeType": "audio/wav", "buffer": wav.getvalue()})
    expect(page.locator("#desktop-voice")).to_have_attribute("aria-pressed", "false")


def fits(*selectors):
    page.wait_for_timeout(80)
    for selector in selectors:
        el = page.locator(selector)
        expect(el).to_be_visible()
        assert el.evaluate("""node=>{
          const r=node.getBoundingClientRect();
          return r.width>0 && r.height>0 && r.left>=0 && r.top>=0 && r.right<=innerWidth+1 &&
            r.bottom<=innerHeight+1 && node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }"""), (selector, page.viewport_size, el.bounding_box())
    assert page.locator("html").evaluate("el=>el.scrollWidth<=innerWidth+1"), page.viewport_size


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = setup()
    q = page.locator
    expect(q("#desktop-voice-label")).to_be_hidden()
    expect(q(".sidebar .nav")).to_have_count(8)
    expect(q(".sidebar .nav").nth(2)).to_have_attribute("aria-label","Market Radar")
    expect(q(".sidebar .nav").nth(3)).to_have_attribute("aria-label","Bible Study")
    expect(q(".sidebar .nav").nth(1)).to_have_attribute("data-page","cabinet")
    assert "audio-library" not in calls
    page.click("[data-page=studio]")
    expect(q("#library-page")).to_be_visible()
    expect(q("#library-count")).to_have_text("0")
    expect(q("#library-title")).to_have_text("The city that powers itself")
    expect(q("#library-state")).to_have_text("Example")
    expect(q("#library-listen")).to_be_hidden()
    assert not paid and not spoken
    typed("Next creation")
    expect(q("#library-excerpt .excerpt-turn")).to_have_count(4)
    say("Open this script.")
    expect(q("#podcast-editor")).to_be_visible()
    say("Switch to narration.")
    expect(q("#script")).to_be_visible()
    typed("Set the speed to 1.2")
    expect(q("#speed")).to_have_value("1.2")
    typed("Title it Solar glass")
    typed("Append Here is our last line.")
    expect(q("#script-title")).to_have_value("Solar glass")
    assert q("#script").input_value().endswith("Here is our last line.")
    typed("Save script")
    expect(q("#audio-feedback")).to_contain_text("Saved in Library")
    assert not paid and not spoken
    typed("Open library")
    expect(q("#library-count")).to_have_text("1")
    expect(q("#library-title")).to_have_text("Solar glass")
    expect(q("#library-excerpt")).to_contain_text("our last line")
    # No plaintext excerpt, key or WAV stored in the browser index.
    assert page.evaluate("""async()=>{
      const read=request=>new Promise(resolve=>{request.onsuccess=()=>resolve(request.result)});
      const db=await read(indexedDB.open('ava-audio'));
      const rows=await read(db.transaction('scripts').objectStore('scripts').getAll());
      db.close();
      return rows.length===1 && rows.every(({data,iv,...meta})=>Object.keys(meta).join()==='id' &&
        data instanceof ArrayBuffer && iv.length===12 && !new TextDecoder().decode(data).includes('Solar glass'));
    }""")
    page.reload()
    say("Open audio studio.")
    expect(q("#library-title")).to_have_text("Solar glass")
    expect(q("#library-excerpt")).to_contain_text("our last line")
    page.click("#library-open")
    expect(q("#speed")).to_have_value("1.2")
    expect(q("#player-toggle")).to_be_disabled()
    with page.expect_download() as result:
        typed("Download script")
    assert result.value.path().read_text(encoding="utf-8").endswith("our last line.")
    page.click("#generate")
    expect(q("#review-text")).to_contain_text("may use AI credits")
    assert not paid and not spoken
    page.click("#review-cancel")
    typed("Generate audio")
    page.get_by_text("Use Jupiter · Free", exact=True).click()
    expect(q("#player-toggle")).to_be_enabled(timeout=45000)
    assert len(spoken) >= 2 and not paid
    with page.expect_download() as result:
        typed("Download WAV")
    assert result.value.suggested_filename == "Solar glass.wav"
    with wave.open(str(result.value.path()), "rb") as f:
        assert f.getframerate() == 24000 and f.getnchannels() == 1 and f.getnframes() > 24000
        if local_speech:
            assert len(set(f.readframes(f.getnframes()))) > 50
    say("Play audio.")
    expect(q("#player-toggle")).to_have_attribute("aria-label", "Pause audio")
    typed("Pause")
    expect(q("#player-toggle")).to_have_attribute("aria-label", "Play audio")
    page.click("#timestamps")
    expect(q("#review-text")).to_contain_text("may use credits")
    assert not paid
    page.click("#review-confirm")
    expect(q(".time-word")).to_have_text("Listen")
    page.click(".time-word")
    typed("Pause")
    assert [path for path, _ in paid] == ["api/transcribe"]
    print("PASS Library opens first, encrypted reload, matching spoken and typed actions, WAV and word seek")

    # Drafting is a manual review step. Changing modes alone sends no text.
    typed("Switch to podcast")
    expect(q("#podcast-editor")).to_be_visible()
    page.click("#draft-btn")
    page.fill("#idea", "Solar power in cities")
    assert len(paid) == 1
    page.click("#write-content")
    expect(q("#draft-panel")).to_be_visible()
    page.click("#use-draft")
    expect(q(".turn-text").first).to_have_value("Shall we begin?")
    assert not [v for path, v in paid if path == "api/generate"]
    page.click("#add-speaker")
    page.fill("#speaker-name", "Editor")
    page.fill("#voice-search", "Puck")
    page.click("#voice-options .a-pick")
    expect(q("#cast .cast-chip")).to_have_count(3)
    page.click("#add-turn")
    page.select_option(".turn-who >> nth=2", "2")
    q(".turn-text").nth(2).fill("Count me in.")
    typed("Set guest voice to Charon")
    page.click("#podcast-generate")
    expect(q("#review-text")).to_contain_text("3 new voice requests")
    fail_at = len(paid) + 2
    page.click("#review-confirm")
    expect(q("#tool-status")).to_contain_text("Turn 2")
    assert len(paid) == fail_at
    page.click("#review-cancel")
    page.click("#podcast-generate")
    expect(q("#review-text")).to_contain_text("2 new voice requests")
    page.click("#review-confirm")
    expect(q("#player-toggle")).to_be_enabled()
    expect(q("#podcast-timeline button")).to_have_count(3)
    assert [v["voice"] for path, v in paid if path == "api/generate"] == ["Kore","Charon","Charon","Puck"]
    page.locator("#podcast-timeline button").nth(1).click()
    expect(q("#player-toggle")).to_have_attribute("aria-label", "Pause audio")
    typed("Pause")
    page.click("#timestamps")
    expect(q(".time-turn")).to_have_count(3)
    page.click("#audio-tools-close")
    before = len(paid)
    page.locator(".turn-text").nth(1).fill("Let's start.")
    expect(q("#player-toggle")).to_be_disabled()
    page.click("#podcast-generate")
    expect(q("#review-text")).to_contain_text("1 new voice request")
    page.click("#review-confirm")
    expect(q("#player-toggle")).to_be_enabled()
    assert len(paid) == before+1 and paid[-1][1]["text"] == "Let's start."
    print("PASS three speakers, draft review, timeline, partial retry and single-turn reuse")

    typed("Open library")
    expect(q("#library-title")).to_have_text("The city that powers itself")
    expect(q("#library-state")).to_have_text("WAV available")
    expect(q("#library-count")).to_have_text("3")
    expect(q("#library-excerpt")).to_contain_text("Count me in.")
    typed("Find scripts about solar glass")
    expect(q("#library-title")).to_have_text("Solar glass")
    page.select_option("#library-kind", "podcast")
    expect(q("#library-list")).to_contain_text("No matches")
    expect(q("#library-open")).to_be_hidden()
    typed("Clear filters")
    page.click("#library-remove")
    page.click("#review-cancel")
    expect(q("#library-state")).to_have_text("WAV available")
    page.click("#library-remove")
    page.click("#review-confirm")
    expect(q("#library-excerpt")).to_contain_text("Yes, let's go.")
    page.click("#library-open")
    expect(q("#player-toggle")).to_be_enabled()
    q("#file").set_input_files({"name":"Two voices.txt","mimeType":"text/plain",
        "buffer":b"Host: A new question.\nGuest: A short response."})
    expect(q("#script-title")).to_have_value("Two voices")
    expect(q(".turn-text")).to_have_count(2)
    page.click("#podcast-generate")
    offline = True
    page.get_by_text("Use Jupiter · Free", exact=True).click()
    expect(q("#tool-status")).to_contain_text("offline")
    assert len(paid) == before+1
    offline = False
    page.get_by_text("Use Jupiter · Free", exact=True).click()
    expect(q("#player-toggle")).to_be_enabled(timeout=30000)
    expect(q("#podcast-timeline button")).to_have_count(2)
    with page.expect_download() as result:
        page.click("#download")
    with wave.open(str(result.value.path()), "rb") as f:
        assert f.getnframes() >= 48000
        if local_speech:
            assert len(set(f.readframes(f.getnframes()))) > 50
    assert len(paid) == before+1
    print("PASS searchable index, removal review, import, offline refusal and Jupiter podcast WAV")

    page.reload()
    page.click("[data-page=studio]")
    expect(q("#library-title")).to_have_text("Two voices")
    expect(q("#library-state")).to_contain_text("WAV expired")
    expect(q("#library-listen")).to_be_hidden()
    assert q("#library-excerpt .excerpt-turn").count() == 2
    saved_count = q("#library-count").inner_text()
    # Each preview must own its playback URL, even after clearing the last player.
    page.click("#narration-tab")
    initial_previews, initial_paid = len(spoken), len(paid)
    for name in ("Zira", "David", "Zira"):
        page.click("#voice-picker")
        page.get_by_role("button", name="Preview " + name, exact=True).click()
        expect(q("#review-text")).to_contain_text("without AI credits")
        page.get_by_role("button", name="Play sample", exact=True).click()
        expect(q("#sample-audio")).to_be_visible(timeout=20000)
        page.wait_for_function("""() => {
            const a = document.getElementById('sample-audio');
            return a.readyState >= 2 && !a.error && a.duration > 0 && a.currentTime > 0;
        }""", timeout=5000)
        page.click("#audio-tools-close")
        assert q("#sample-audio").get_attribute("src") is None
    assert len(spoken) == initial_previews + 2 and len(paid) == initial_paid
    page.click("#audio-library")
    expect(q("#library-count")).to_have_text(saved_count)
    print("PASS sequential local voice previews, cached replay, no added library entries")
    for w,h in [(1672,941),(1280,559),(1024,768),(820,990),(768,1024),(390,844),(360,740),(320,650)]:
        page.set_viewport_size({"width":w,"height":h})
        fits("#library-open","#library-search","#desktop-voice","#desktop-options","#audio-close")
        page.click("#narration-tab")
        fits("#script","#voice-picker","#sample-selected","#speed","#generate","#direction","#desktop-voice")
        page.click("#podcast-tab")
        fits("#podcast-editor","#add-speaker","#podcast-generate","#desktop-voice","#desktop-options","#direction")
        page.click("#audio-library")
        expect(q("#library-title")).to_have_text("Two voices")
    page.set_viewport_size({"width":1360,"height":788})
    page.select_option("#library-new","narration")
    expect(q("#script")).to_have_value("")
    expect(q("#generate")).to_be_disabled()
    typed("New podcast")
    expect(q(".turn-text")).to_have_count(2)
    expect(q("#podcast-generate")).to_be_disabled()
    typed("Show me my calendar today")
    expect(q(".result-card.calendar")).to_be_visible()
    expect(q("#studio-page")).to_be_hidden()
    typed("Open audio studio")
    expect(q("#library-title")).to_have_text("Two voices")
    page.click("[data-page=account]")
    page.click("#account-logout")
    signed = False
    expect(q("#account-signed-out")).to_be_visible()
    page.click("[data-page=studio]")
    expect(q("#library-location")).to_contain_text("Sign in")
    assert "Two voices" not in q("body").text_content()
    assert not errors, errors
    assert not {"chat","live-token","save"} & set(calls)
    print("PASS responsive controls, calendar handoff, sign-out cleanup and no Live or chat fallback")
    page.close()
    signed = True
    paid.clear()
    spoken.clear()
    page = setup()
    q = page.locator

    # Inline selectors are independent. Choosing free rendering preserves an
    # explicit local assignment and substitutes only the paid one.
    typed("Open podcast")
    host = page.get_by_label("Voice for Host", exact=True)
    guest = page.get_by_label("Voice for Guest", exact=True)
    expect(host).to_have_value("Kore")
    expect(guest).to_have_value("Charon")
    host.select_option("David")
    expect(guest).to_have_value("Charon")
    guest.select_option("Puck")
    expect(host).to_have_value("David")
    say("Set guest voice to Zira.")
    expect(guest).to_have_value("Zira")
    typed("Set the voice for Guest to Puck")
    expect(guest).to_have_value("Puck")
    typed("Preview Host voice")
    expect(q("#review-text")).to_contain_text("without AI credits")
    page.click("#review-cancel")
    typed("Generate podcast")
    expect(q("#review-text")).to_contain_text("may use AI credits")
    expect(q("#review-extra")).to_contain_text("Host · David")
    expect(q("#review-extra")).to_contain_text("Guest · Zira")
    assert not paid and not spoken
    page.get_by_text("Use Jupiter · Free", exact=True).click()
    expect(q("#player-toggle")).to_be_enabled(timeout=45000)
    assert [json.loads(t)["voice"] for t in spoken] == ["David","Zira","David","Zira"]
    expect(guest).to_have_value("Zira")
    print("PASS independent podcast controls and verified free voice order")

    spoken.clear()
    say("Open Story.")
    expect(q(".scene-name")).to_have_count(2)
    expect(q("#story-tab")).to_have_attribute("aria-pressed","true")
    for w,h in [(1672,941),(1280,559),(1024,768),(820,990),(768,1024),(640,800),(390,844),(360,740),(320,650)]:
        page.set_viewport_size({"width":w,"height":h})
        fits("#story-tab","#add-turn","#add-scene","#add-speaker","#podcast-generate","#direction",
             "#cast .cast-voice >> nth=0","#cast .cast-voice >> nth=1")
    for i in range(3):
        page.click("#add-speaker")
        page.click("#audio-tools-close")
    expect(q(".cast-voice")).to_have_count(5)
    expect(q("#add-speaker")).to_be_hidden()
    fits("#cast-prev","#cast-next","#cast .cast-voice >> nth=4")
    q(".cast-voice").last.select_option("David")
    expect(q(".cast-voice").first).to_have_value("Zira")
    for i in range(5):
        if q("#cast").evaluate("row=>row.scrollLeft < 2"):
            break
        page.click("#cast-prev")
    expect(q("#cast-prev")).to_be_disabled()
    fits("#cast .cast-voice >> nth=0")
    page.set_viewport_size({"width":1360,"height":788})
    typed("New story")
    expect(q("#review-title")).to_have_text("Three flashes across the lake")
    page.click("#review-confirm")
    expect(q(".cast-voice")).to_have_count(1)
    typed("Title it The lighthouse")
    typed("Add a scene called The bay")
    expect(q(".scene-name")).to_have_value("The bay")
    typed("Add a character named Mara")
    typed("Rename Mara to Lea")
    say("Use David for narrator.")
    expect(q(".cast-voice").first).to_have_value("David")
    typed("Use Zira for Lea")
    expect(q(".cast-voice").last).to_have_value("Zira")
    typed("Add a line for narrator saying The sun rose.")
    typed("Add a scene called The return")
    typed("Add a line for Lea saying I made it.")
    typed("Go to scene two")
    expect(q(".scene-name").last).to_be_focused()
    typed("Previous scene")
    expect(q(".scene-name").first).to_be_focused()
    typed("Add a line for Lea saying Look up.")
    expect(q(".turn-text")).to_have_count(3)
    expect(q(".turn-text").nth(1)).to_have_value("Look up.")
    typed("Next scene")
    expect(q(".scene-name").last).to_be_focused()
    typed("Generate story")
    expect(q("#review-text")).to_contain_text("No AI credits")
    expect(q("#review-confirm")).to_have_text("Generate WAV")
    assert not paid and not spoken
    page.click("#review-confirm")
    expect(q("#player-toggle")).to_be_enabled(timeout=45000)
    assert [(json.loads(v)["voice"],json.loads(v)["text"]) for v in spoken] == [
        ("David","The sun rose."),("Zira","Look up."),("Zira","I made it.")]
    expect(q("#podcast-timeline button")).to_have_count(3)
    page.click("#timestamps")
    expect(q(".time-turn")).to_have_count(3)
    expect(q("#transcript-words .excerpt-scene")).to_have_count(2)
    q(".time-turn").last.click()
    expect(q("#player-toggle")).to_have_attribute("aria-label", "Pause audio")
    typed("Pause")
    with page.expect_download() as result:
        typed("Download WAV")
    with wave.open(str(result.value.path()),"rb") as f:
        assert f.getframerate() == 24000 and f.getnframes() > 30000
    with page.expect_download() as result:
        typed("Download script")
    text = result.value.path().read_text(encoding="utf-8")
    assert text == "# The bay\nNarrator: The sun rose.\nLea: Look up.\n# The return\nLea: I made it."
    assert not paid
    print("PASS typed and spoken Story controls, scene focus, unspoken headings, WAV, timestamps and text export")

    page.reload()
    typed("Show my stories")
    expect(q("#library-kind")).to_have_value("story")
    expect(q("#library-title")).to_have_text("The lighthouse")
    expect(q("#library-excerpt .excerpt-scene")).to_have_count(2)
    expect(q("#library-meta")).to_contain_text("Lea · Zira")
    assert q("#library-meta").evaluate("el=>el.clientHeight >= el.scrollHeight - 1")
    expect(q("#library-listen")).to_be_hidden()
    page.click("#library-open")
    expect(q(".cast-voice").first).to_have_value("David")
    expect(q(".turn-text").last).to_have_value("I made it.")
    q("#file").set_input_files({"name":"Return.txt","mimeType":"text/plain","buffer":text.encode()})
    expect(q("#script-title")).to_have_value("Return")
    expect(q(".turn-text").nth(1)).to_have_value("Look up.")
    expect(q(".scene-name").last).to_have_value("The return")
    page.get_by_label("Merge scene 2 with the previous scene").click()
    expect(q(".scene-name")).to_have_count(1)
    expect(q(".turn-text")).to_have_count(3)
    typed("Draft a story about lighthouses")
    expect(q("#idea")).to_have_value("lighthouses")
    assert not paid
    page.click("#write-content")
    expect(q("#draft-panel")).to_be_visible()
    assert paid[0][1]["format"] == "story" and paid[0][1]["speakers"] == 2
    assert "Lea" not in str(paid[0]) and "David" not in str(paid[0])
    page.click("#use-draft")
    page.click("#review-confirm")
    expect(q(".scene-name")).to_have_value("North")
    expect(q(".turn-text").last).to_have_value("I see it.")
    expect(page.get_by_label("Voice for Lea", exact=True)).to_have_value("Zira")
    assert len(paid)==1 and not {"chat","live-token","save"} & set(calls)
    assert not errors,errors
    print("PASS Story library reload, import, scene merge, and manual draft with custom character mapping")
    page.click("[data-page=account]")
    page.click("#account-logout")
    expect(q("#account-signed-out")).to_be_visible()
    expect(q("#cast")).to_be_empty()
    assert "Lea" not in q("#studio-page").text_content()
    assert not q("#library-meta").get_attribute("title")
    catalog = False
    page.reload()
    typed("New podcast")
    expect(q(".cast-voice").first).to_have_value("Zira")
    expect(q(".cast-voice").last).to_have_value("David")
    expect(q(".cast-voice").first.locator("option")).to_have_count(2)
    assert len(paid) == 1 and not errors, errors
    print("PASS clearing cast on logout and free voice selection without a studio catalog")
    browser.close()
