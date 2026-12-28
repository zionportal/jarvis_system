"""Jupiter expands the active Roy Boyd Law fixture across both synthetic screens."""
import time

import test_campaign_screens as desk


project = "Roy Boyd Law"
desk.project = project
desk.f["folder"].update(title=project)
broker = desk.env["broker"]
owner = desk.env["owner"]
terms = desk.terms
paired = {}


def route(request):
    def same_board(zone, previous, frame):
        return broker.rows[zone] is paired[zone] and all(
            f and f["kind"] == "campaign" and f["title"] == project and
            (f["subtitle"] == desk.campaign["title"] if zone == "tv" else
             f["subtitle"].startswith(desk.campaign["title"] + " · "))
            for f in (previous, frame))
    return desk.handle(request, approved_refresh=same_board)


def survey_until(predicate, description, page, timeout=12):
    deadline = time.monotonic() + timeout
    latest = None
    while time.monotonic() < deadline:
        page.evaluate("StudioScreenLinks.survey()")
        page.wait_for_timeout(100)
        latest = broker.roy("status")
        if predicate(latest):
            return latest
    raise AssertionError(f"Timed out waiting for {description}; latest status was {latest!r}")


def receipts_until(count, page, timeout=12):
    deadline = time.monotonic() + timeout
    while len(desk.receipts) < count and time.monotonic() < deadline:
        page.wait_for_timeout(100)
    assert len(desk.receipts) == count, (count, desk.receipts)


def synced(changes):
    return {"state": "synced", "changes": changes}


with desk.f["sync_playwright"]() as pw:
    browser, page = desk.desktop(pw, route)
    q = page.locator
    try:
        # Pair both simulated remembered receivers through the same owner.
        desk.connect(page, "tv")
        desk.connect(page, "tablet")
        saved = broker.saved
        assert set(saved) == {"tv", "tablet"}
        assert {entry["owner"] for entry in saved.values()} == {owner}
        for zone in ("tv", "tablet"):
            row = broker.rows[zone]
            paired[zone] = row
            assert row["owner"] == owner and row["host"]
            assert "frame" not in row and row["receipt"] == row["revision"]
        assert q("body.sc-production").count() == 0

        sent_before = len(desk.env["sent"])
        receipts_before = len(desk.receipts)
        survey_until(lambda s: s["state"] == "ready", "idle displays", page)
        # New laptop work after Jupiter asked takes priority over the request.
        assert broker.roy("expand")["state"] == "requested"
        q("#desktop-options").click()
        q("#desktop-question").fill("Keep this local")
        survey_until(lambda s: s["state"] == "declined", "busy desk refusal", page)
        assert q("#desktop-question").input_value() == "Keep this local"
        q("#desktop-question").fill("")
        q("#desktop-options").click()
        page.evaluate("StudioScreenLinks.survey()")
        assert not desk.receipts and not q(".cp-board").count()
        assert broker.roy("expand")["state"] == "requested"

        # Only the automatic survey delivers the pending Jupiter request.
        status = survey_until(lambda value: value == synced(0), "Jupiter expansion receipt", page)
        assert status == synced(0)
        receipts_until(receipts_before + 2, page)
        q(".cp-board .studioTopic").wait_for(state="visible")
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[0])
        desk.expect(q("body.sc-production")).to_have_count(1)
        desk.expect(q(".cp-board .studio")).to_be_visible()
        desk.expect(q("#screen-lights [data-following]")).to_have_count(2)

        first_frames = dict(desk.receipts[receipts_before:])
        assert set(first_frames) == {"tv", "tablet"}
        tv, tablet = first_frames["tv"], first_frames["tablet"]
        assert tv["kind"] == tablet["kind"] == "campaign"
        assert tv["title"] == tablet["title"] == project
        assert tv["sections"][0]["title"] == terms[0]
        assert tablet["subtitle"].endswith(" · " + terms[0])
        assert desk.env["sent"][sent_before:] == ["campaign", "campaign"]

        # A fresh presence survey after completion must not replay the spread.
        page.evaluate("StudioScreenLinks.survey()")
        page.wait_for_timeout(150)
        assert broker.roy("status") == synced(0)
        assert len(desk.receipts) == receipts_before + 2

        # The voice fixture changes the selection; a typed command changes it back.
        page.evaluate("StudioScreenLinks.survey()")
        receipts_before = len(desk.receipts)
        if desk.mic:
            desk.mic.say(page, "Next keyword")
        else:
            desk.f["speak"]("Next keyword")
        survey_until(lambda value: value == synced(1), "first selected-keyword receipt", page)
        receipts_until(receipts_before + 2, page)
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[1])
        assert dict(desk.receipts[receipts_before:])["tv"]["sections"][0]["title"] == terms[1]

        # A repeated explicit request is idempotent and preserves the displayed selection.
        repeat_start = len(desk.receipts)
        q("#desktop-options").click()
        q("#desktop-question").fill("Keep this unsent local draft")
        assert broker.roy("expand") == synced(1)
        assert survey_until(lambda value: value == synced(1), "idempotent repeat", page) == synced(1)
        page.wait_for_timeout(150)
        assert len(desk.receipts) == repeat_start
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[1])
        desk.expect(q("#screen-lights [data-following]")).to_have_count(2)
        assert q("#desktop-question").input_value() == "Keep this unsent local draft"
        q("#desktop-question").fill("")

        receipts_before = len(desk.receipts)
        desk.f["navigate"]("Previous keyword")
        assert survey_until(lambda value: value == synced(2), "second selected-keyword receipt", page) == synced(2)
        receipts_until(receipts_before + 2, page)
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[0])
        assert dict(desk.receipts[receipts_before:])["tablet"]["subtitle"].endswith(" · " + terms[0])

        # A mixed manual/Home destination requires review; declining sends nothing.
        receipts_before = len(desk.receipts)
        page.evaluate("StudioScreenLinks.get('tv').home=false")
        desk.f["navigate"]("Ava, expand Roy Boyd Law across all screens")
        desk.expect(q("#screens-prompt")).to_be_visible()
        assert len(desk.receipts) == receipts_before
        desk.f["navigate"]("Cancel sharing")
        desk.expect(q("#screens-prompt")).to_be_hidden()
        assert len(desk.receipts) == receipts_before
        page.evaluate("StudioScreenLinks.get('tv').home=true")

        # A lost tablet receipt reports a partial send without pretending both screens updated.
        desk.drop = "tablet"
        receipts_before = len(desk.receipts)
        desk.f["navigate"]("Ava, expand Roy Boyd Law across all screens")
        desk.expect(q("#screens-note")).to_contain_text("No confirmation from Tablet")
        assert len(desk.receipts) == receipts_before + 1
        assert desk.receipts[-1][0] == "tv"
        assert not desk.errors
    finally:
        desk.drop = None
        browser.close()

print("Jupiter expansion, idempotent surveys, keyword updates, review decline, and partial receipt passed.")
