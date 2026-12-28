"""Jupiter expands the active Roy Boyd Law fixture across both synthetic screens."""
import time
from copy import deepcopy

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


def survey_until(predicate, description, page, timeout=12, op="status"):
    deadline = time.monotonic() + timeout
    latest = None
    while time.monotonic() < deadline:
        page.evaluate("StudioScreenLinks.survey()")
        page.wait_for_timeout(100)
        latest = broker.roy(op)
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


# Use a new broker and page for the slow-report boundary. The report is held in
# an intercepted local request; no application files or live services change.
broker = desk.env["broker"] = desk.env["Invitations"](wait=.01, ack=1)
desk.env["viewers"].clear()
held_reports = []
loaded_actions = []


def hold_briefing(intercept):
    if intercept.request.url == desk.site + "api/workspace":
        action = intercept.request.post_data_json["action"]
        if action in ("cabinet-list", "cabinet-open", "campaign-list", "campaign-briefing"):
            loaded_actions.append(action)
        if action == "campaign-briefing":
            held_reports.append(intercept)
            return
    return route(intercept)


saved_report = {
    "baseline": None,
    "info": {"site": "https://example.com/"},
    "organic": {
        "source": "serpclean",
        "site": "https://example.com/",
        "device": "desktop",
        "day": "2026-12-26",
        "market": "River City",
        "update": {"state": "current", "due": "2027-01-02"},
        "rows": [
            {
                "term": term,
                "position": index + 4,
                "depth": 20,
                "top": ["news.example.net"],
                "history": [
                    {"day": "2026-12-20", "position": index + 6, "depth": 20, "source": "serpclean"}
                ],
            }
            for index, term in enumerate(terms)
        ],
    },
}


with desk.f["sync_playwright"]() as pw:
    browser, page = desk.desktop(pw, hold_briefing)
    q = page.locator
    try:
        desk.connect(page, "tv")
        desk.connect(page, "tablet")
        assert {entry["owner"] for entry in broker.saved.values()} == {owner}
        ready = survey_until(lambda status: status.get("state") == "ready", "idle displays", page)
        assert ready["state"] == "ready"

        sent_before = len(desk.env["sent"])
        receipts_before = len(desk.receipts)
        assert broker.roy("expand")["state"] == "requested"
        page.evaluate("StudioScreenLinks.survey()")

        deadline = time.monotonic() + 12
        while not held_reports and time.monotonic() < deadline:
            page.wait_for_timeout(100)
        assert len(held_reports) == 1, loaded_actions
        assert {"cabinet-list", "cabinet-open", "campaign-list"} <= set(loaded_actions)
        assert held_reports[0].request.post_data_json["action"] == "campaign-briefing"

        # Cross the previous 10-second cutoff while the saved ranking report is pending.
        page.wait_for_timeout(11_000)
        pending = broker.roy("status")
        assert pending["state"] == "opening", pending
        assert len(desk.receipts) == receipts_before
        assert len(desk.env["sent"]) == sent_before
        assert all("frame" not in broker.rows[zone] for zone in ("tv", "tablet"))

        held_reports.pop().fulfill(json=saved_report)
        status = survey_until(lambda value: value == synced(0), "delayed report and renderer", page)
        assert status == synced(0)
        receipts_until(receipts_before + 2, page)
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[0])
        frames = dict(desk.receipts[receipts_before:])
        assert set(frames) == {"tv", "tablet"}
        assert frames["tv"]["kind"] == frames["tablet"]["kind"] == "campaign"
        assert frames["tv"]["sections"][0]["title"] == terms[0]
        assert frames["tablet"]["subtitle"].endswith(" · " + terms[0])
        assert desk.env["sent"][sent_before:] == ["campaign", "campaign"]
        assert not desk.errors
    finally:
        for pending_report in held_reports:
            pending_report.abort()
        browser.close()

# Isolated tablet-only Home coverage: TV is absent from this broker and may be
# in use elsewhere. Jupiter can still expand the project to its one linked box.
broker = desk.env["broker"] = desk.env["Invitations"](wait=.01, ack=1)
desk.env["viewers"].clear()
desk.receipts.clear()
desk.env["sent"].clear()
desk.errors.clear()
paired.clear()

# A full tracker and one saved, unscheduled draft. The plan is usable while
# the laptop is still waiting for a saved ranking report.
words = desk.campaign["data"]["keywords"]
while len(words) < 20:
    term = f"Harbor guide {len(words) + 1}"
    terms.append(term)
    words.append(dict(deepcopy(words[0]), term=term))
words[0]["angles"][0]["assets"] = {"video": dict(desk.assets["video"], status="draft", day="")}


def tablet_survey_until(predicate, description, page):
    return survey_until(predicate, description, page, op="tablet-status")


with desk.f["sync_playwright"]() as pw:
    browser, page = desk.desktop(pw, hold_briefing)
    q = page.locator
    try:
        page.emulate_media(reduced_motion="no-preference")
        page.set_viewport_size({"width": 1280, "height": 645})
        # Reconnect an already trusted Samsung without clicking a single control.
        broker.saved["tablet"] = dict(owner=owner, device=desk.env["devices"]["tablet"], until=desk.env["until"])
        assert desk.env["arrive"]("tablet")["state"] == "connect"
        page.evaluate("StudioScreenLinks.survey()")
        desk.expect(q("[data-light=tablet]")).to_have_attribute("data-state", "ready")
        paired["tablet"] = broker.rows["tablet"]
        assert set(broker.saved) == {"tablet"}
        assert broker.saved["tablet"]["owner"] == owner
        assert set(broker.rows) == {"tablet"}
        assert tablet_survey_until(lambda s: s.get("state") == "ready", "tablet-only Home", page) == {
            "state": "ready", "changes": 0
        }
        assert broker.roy("status")["state"] == "unavailable"

        sent_before = len(desk.env["sent"])
        receipts_before = len(desk.receipts)
        assert broker.roy("expand-tablet")["state"] == "requested"
        status = tablet_survey_until(lambda s: s == synced(0), "tablet campaign receipt", page)
        assert status == synced(0)
        receipts_until(receipts_before + 1, page)
        assert desk.receipts[receipts_before][0] == "tablet"
        frame = desk.receipts[receipts_before][1]
        assert len(held_reports) == 1
        assert frame["sections"][0]["lines"] == ["Short video", "Draft · Unscheduled"]
        assert q(".tracking .keys .key").count() == 20
        held_reports.pop().fulfill(json=saved_report)
        desk.expect(q(".tracking .key.sel b")).to_have_text("#4")
        page.wait_for_timeout(400)
        assert broker.roy("tablet-status") == synced(0)
        assert len(desk.receipts) == receipts_before + 1
        assert frame["kind"] == "campaign" and frame["title"] == project
        assert frame["sections"][0]["title"] in ("Next up", "Top 3 plan", "Content plan")
        assert frame["subtitle"].endswith(" · " + terms[0])
        assert desk.env["sent"][sent_before:] == ["campaign"]
        assert set(broker.rows) == {"tablet"} and "frame" not in broker.rows.get("tv", {})
        # The full laptop board keeps rankings visible when the TV is absent.
        desk.expect(q("body.sc-production")).to_have_count(0)
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[0])
        desk.expect(q("#screen-lights [data-following]")).to_have_count(1)
        desk.expect(q("[data-light=tablet][data-following]")).to_have_count(1)
        desk.expect(q("[data-light=tv][data-following]")).to_have_count(0)

        receipts_before = len(desk.receipts)
        if desk.mic:
            desk.mic.say(page, "Next keyword")
        else:
            desk.f["speak"]("Next keyword")
        assert tablet_survey_until(lambda s: s == synced(1), "tablet voice selection receipt", page) == synced(1)
        receipts_until(receipts_before + 1, page)
        assert desk.receipts[-1][0] == "tablet"
        assert desk.receipts[-1][1]["subtitle"].endswith(" · " + terms[1])
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[1])
        assert broker.roy("status")["state"] == "unavailable"

        receipts_before = len(desk.receipts)
        desk.f["navigate"]("Previous keyword")
        assert tablet_survey_until(lambda s: s == synced(2), "tablet typed selection receipt", page) == synced(2)
        receipts_until(receipts_before + 1, page)
        assert desk.receipts[-1][0] == "tablet"
        assert desk.receipts[-1][1]["subtitle"].endswith(" · " + terms[0])
        desk.expect(q(".cp-board .studioTopic")).to_have_text(terms[0])
        assert broker.roy("status")["state"] == "unavailable"
        assert len(desk.receipts) == 3 and desk.env["sent"] == ["campaign"] * 3
        assert not desk.errors
    finally:
        browser.close()

print("Dual and tablet-only Jupiter expansion, delayed-report sync, keyword updates, decline, and partial receipt passed.")
