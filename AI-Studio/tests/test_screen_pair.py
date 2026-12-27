"""Exercise the in-memory screen adapter without a server, sign-in or browser."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
from pathlib import Path
import sys
import time
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import screen_pair

HOST, VIEWER, CODE = "a" * 32, "b" * 64, "12345678"
SECTION = dict(title="Today", lines=["Synthetic meeting"])
FRAME = dict(kind="day", title="My day", subtitle="Example", sections=[SECTION])


class ScreenPair(unittest.TestCase):
    def setUp(self):
        self.offset = 0
        # Advance expiry on demand, but let short inter-thread waits run normally.
        self.room = screen_pair.Invitations(clock=lambda: time.monotonic() + self.offset,
                                            wait=0.04, ack=0.5)

    def call(self, op, zone="tv", **data):
        query = json.dumps(dict(op=op, zone=zone, **data))
        return self.room.handle(query, origin="https://studio.test")

    def presence(self, hosts, tv, tablet="offline"):
        query = json.dumps(dict(op="presence", hosts=hosts))
        result = self.room.handle(query, origin="https://studio.test")
        self.assertEqual(result, dict(state="ok", tv=tv, tablet=tablet))

    def rejected(self, op, **data):
        result = self.call(op, **data)
        self.assertNotIn(result["state"], ("ok", "ready", "show", "clear", "idle"))
        self.assertNotIn("frame", result)
        self.assertNotIn("verify", result)

    def start(self):
        result = self.call("start", host=HOST, code=CODE)
        self.assertEqual(result["state"], "ok")
        self.assertIn("qr", result)

    def join(self):
        result = self.call("join", viewer=VIEWER, code=CODE)
        self.assertEqual(result["state"], "ok")
        self.assertRegex(result["verify"], r"^[0-9]{4}$")
        return result["verify"]

    def pair(self):
        self.start()
        verify = self.join()
        self.assertEqual(self.call("check", host=HOST)["verify"], verify)
        waiting = self.call("listen", viewer=VIEWER, after=0)
        self.revision = waiting["revision"]
        self.assertEqual(self.exchange("approve", verify=verify)["state"], "ready")
        self.assertTrue(self.call("check", host=HOST)["connected"])

    def exchange(self, op, **data):
        # A display acknowledges delivery by polling again with the new revision.
        def receive():
            for _ in range(5):
                result = self.call("listen", viewer=VIEWER, after=self.revision)
                if result["state"] != "idle":
                    self.call("listen", viewer=VIEWER, after=result["revision"])
                    return result
            self.fail("Display received no update")

        with ThreadPoolExecutor(1) as worker:
            received = worker.submit(receive)
            sent = self.call(op, host=HOST, **data)
            result = received.result(timeout=1)
        self.assertEqual(sent["state"], "ok")
        self.assertGreater(result["revision"], self.revision)
        self.assertEqual(result["revision"], sent["revision"])
        self.revision = result["revision"]
        return result

    def test_validation(self):
        valid = dict(op="show", zone="tv", host=HOST, frame=FRAME)
        self.assertEqual(screen_pair.parse(json.dumps(valid)), valid)
        full = dict(SECTION, lines=["a" * 600] * 12)
        limit = dict(valid, frame=dict(FRAME, sections=[full] + [SECTION] * 9))
        self.assertEqual(screen_pair.parse(json.dumps(limit)), limit)
        invalid = [None, [], {}, dict(valid, op="publish"), dict(valid, zone="phone"),
                   dict(valid, host="wrong"), dict(valid, viewer=VIEWER),
                   dict(op="listen", zone="tv", viewer=VIEWER, after=-1),
                   dict(op="listen", zone="tv", viewer="short", after=0),
                   dict(op="start", zone="tv", host=HOST, code=12345678),
                   dict(op="join", zone="tv", viewer=VIEWER, code="12345"),
                   dict(op="approve", zone="tv", host=HOST),
                   dict(op="page", zone="tv", host=HOST, delta=2),
                   dict(op="page", zone="tv", host=HOST, delta=True)]
        for frame in [dict(FRAME, kind="unknown"), dict(FRAME, private=True),
                      dict(FRAME, sections=[SECTION] * 11),
                      dict(FRAME, sections=[dict(SECTION, lines=["a"] * 13)]),
                      dict(FRAME, sections=[dict(SECTION, lines=["a" * 601])]),
                      dict(FRAME, sections=[dict(SECTION, lines=["x" * 550] * 10)] * 4)]:
            invalid.append(dict(valid, frame=frame))
        for index, msg in enumerate(invalid):
            with self.subTest(index=index), self.assertRaises(ValueError):
                screen_pair.parse(json.dumps(msg))

    def test_approval_and_isolation(self):
        self.start()
        self.rejected("start", host="d" * 32, code="87654321")
        tablet = self.call("start", zone="tablet", host="d" * 32, code="87654321")
        self.assertEqual(tablet["state"], "ok")
        self.rejected("join", zone="tablet", viewer=VIEWER, code=CODE)
        verify = self.join()
        self.rejected("join", viewer="c" * 64, code=CODE)
        self.rejected("check", host="d" * 32)
        self.rejected("approve", host=HOST, verify="0000" if verify != "0000" else "1111")
        self.rejected("show", host=HOST, frame=FRAME)
        waiting = self.call("listen", viewer=VIEWER, after=0)
        self.assertEqual(waiting["state"], "waiting")
        self.assertNotIn("frame", waiting)

    def test_presence_rejects_malformed_inputs(self):
        self.start()
        before = deepcopy(self.room.rows)
        invalid = [dict(op="presence"), dict(op="presence", hosts={}, zone="tv"),
                   dict(op="presence", hosts={}, frame=FRAME), dict(op="presence", hosts={}, host=HOST)]
        for hosts in (None, [], True, HOST, {"phone": HOST}, {"tv": HOST, "tablet": VIEWER},
                      {"tv": HOST.upper()}, {"tv": HOST + "\n"}, {"tablet": 12}, {"tv": {}},
                      {"tv": [HOST]}, {"tablet": None}):
            invalid.append(dict(op="presence", hosts=hosts))
        for msg in invalid:
            with self.subTest(msg=msg), self.assertRaises(ValueError):
                self.room.handle(json.dumps(msg), origin="https://studio.test")
        with self.assertRaises(ValueError):
            screen_pair.parse('{"op":"presence","hosts":{},"hosts":{}}')
        self.assertEqual(self.room.rows, before)

    def test_open_receiver_hints_do_not_authorize_or_keep_sessions_alive(self):
        self.room.clock = lambda: self.offset
        self.call("available")
        self.presence({}, "available")
        self.assertFalse(self.room.rows)
        self.rejected("show", host=HOST, frame=FRAME)
        with self.assertRaises(ValueError):
            self.call("available", host=HOST)
        self.offset = 15
        self.call("available", zone="tablet")
        self.presence({}, "available", "available")
        self.offset = 33
        self.presence({}, "offline", "available")
        self.call("available")
        self.pair()
        self.call("available")
        self.presence({"tv": HOST}, "ready", "available")
        self.call("leave", viewer=VIEWER)
        self.presence({}, "offline", "available")
        self.offset = 48
        self.presence({}, "offline")

    def test_presence_waiting_and_independent_zones(self):
        self.room.clock = lambda: self.offset
        other = "d" * 32
        hosts = {"tv": HOST, "tablet": other}
        self.presence({}, "offline")
        self.start()
        self.presence(hosts, "offline")
        self.join()
        self.presence(hosts, "waiting")
        self.presence({}, "elsewhere")
        self.offset = 27
        self.call("start", zone="tablet", host=other, code="87654321")
        self.call("join", zone="tablet", viewer="f" * 64, code="87654321")
        before = deepcopy(self.room.rows)
        self.presence(hosts, "waiting", "waiting")
        self.presence({"tv": other, "tablet": HOST}, "elsewhere", "elsewhere")
        self.offset = 28
        self.presence(hosts, "offline", "waiting")
        self.presence({}, "offline", "elsewhere")
        self.assertEqual(self.room.rows, before)
        self.offset = 208
        self.presence(hosts, "offline")
        self.assertFalse(self.room.rows)

    def test_presence_never_renews_either_heartbeat(self):
        self.room.clock = lambda: self.offset
        self.pair()
        self.exchange("show", frame=FRAME)
        before = deepcopy(self.room.rows)
        self.offset = 27.99
        self.presence({"tv": HOST}, "ready")
        self.presence({}, "elsewhere")
        self.offset = 28
        self.presence({"tv": HOST}, "quiet")
        self.presence({"tv": "e" * 32}, "elsewhere")
        self.assertEqual(self.room.rows, before)
        self.offset = 44
        self.call("listen", viewer=VIEWER, after=self.revision)
        self.presence({"tv": HOST}, "ready")
        self.offset = 45
        self.presence({"tv": HOST}, "offline")
        self.assertFalse(self.room.rows)

    def test_presence_before_approval_receipt_and_before_first_delivery(self):
        self.start()
        verify = self.join()
        with ThreadPoolExecutor(1) as worker:
            approved = worker.submit(self.call, "approve", host=HOST, verify=verify)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(lambda: self.room.rows["tv"].get("active"), 1))
            self.presence({"tv": HOST}, "quiet")
            self.presence({}, "elsewhere")
            self.call("listen", viewer=VIEWER, after=2)
            self.assertEqual(approved.result()["state"], "ok")
            self.presence({"tv": HOST}, "ready")
            sent = worker.submit(self.call, "show", host=HOST, frame=FRAME)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(lambda: "frame" in self.room.rows["tv"], 1))
            # A first delivery has not yet been acknowledged, so it is not a replay.
            shown = self.call("listen", viewer=VIEWER, after=0)
            self.assertEqual(shown["frame"], FRAME)
            self.call("listen", viewer=VIEWER, after=shown["revision"])
            self.assertEqual(sent.result()["state"], "ok")

    def test_reset_clears_acknowledged_frame_and_notifies_only_its_host(self):
        self.pair()
        self.exchange("show", frame=FRAME)
        self.exchange("page", delta=1)
        self.assertFalse(self.call("check", host=HOST)["reset"])
        self.assertEqual(self.call("listen", viewer="c" * 64, after=0), {"state": "closed"})
        self.assertEqual(self.room.rows["tv"]["frame"], FRAME)
        cleared = self.call("listen", viewer=VIEWER, after=0)
        self.assertEqual(cleared, {"state": "clear", "revision": self.revision + 1})
        self.revision = cleared["revision"]
        self.assertEqual(self.call("listen", viewer=VIEWER, after=0), cleared)
        self.assertEqual(self.room.rows["tv"]["page"], 0)
        self.assertNotIn("frame", self.room.rows["tv"])
        self.assertEqual(self.call("check", host="d" * 32), {"state": "expired"})
        self.assertTrue(self.call("check", host=HOST)["reset"])
        self.assertEqual(self.call("page", host=HOST, delta=1), {"state": "unavailable"})
        for extra in ({}, {"reviewed": False}):
            self.assertEqual(self.call("show", host=HOST, frame=FRAME, **extra), {"state": "reset"})
        with self.assertRaises(ValueError):
            self.call("show", host=HOST, frame=FRAME, reviewed=1)
        self.exchange("clear")
        self.assertTrue(self.call("check", host=HOST)["reset"])
        self.assertEqual(self.exchange("show", frame=FRAME, reviewed=True)["page"], 0)
        self.assertFalse(self.call("check", host=HOST)["reset"])

    def test_reset_during_page_change_does_not_replay_previous_frame(self):
        self.pair()
        self.exchange("show", frame=FRAME)
        with ThreadPoolExecutor(1) as worker:
            pending = worker.submit(self.call, "page", host=HOST, delta=1)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(lambda: self.room.rows["tv"]["page"] == 1, 1))
            result = self.call("listen", viewer=VIEWER, after=0)
            self.assertEqual(result, {"state": "clear", "revision": self.revision + 2})
            self.call("listen", viewer=VIEWER, after=result["revision"])
            self.assertEqual(pending.result()["state"], "offline")
        self.assertTrue(self.call("check", host=HOST)["reset"])

    def test_delivery_and_stop(self):
        self.pair()
        shown = self.exchange("show", frame=FRAME)
        self.assertEqual(shown["state"], "show")
        self.assertEqual(shown["frame"], FRAME)
        self.rejected("listen", viewer="c" * 64, after=0)
        self.rejected("listen", zone="tablet", viewer=VIEWER, after=0)
        self.rejected("clear", host="d" * 32)
        self.assertEqual(self.exchange("page", delta=1)["page"], 1)
        self.assertEqual(self.exchange("page", delta=-1)["page"], 0)
        cleared = self.exchange("clear")
        self.assertEqual(cleared["state"], "clear")
        self.assertNotIn("frame", cleared)
        self.exchange("show", frame=FRAME)
        self.assertEqual(self.call("stop", host=HOST)["state"], "ok")
        self.rejected("listen", viewer=VIEWER, after=0)
        self.rejected("show", host=HOST, frame=FRAME)

    def test_missing_receipt_and_leave(self):
        self.pair()
        self.assertEqual(self.call("show", host=HOST, frame=FRAME)["state"], "offline")
        self.rejected("listen", viewer=VIEWER, after=0)
        self.pair()
        self.assertEqual(self.call("leave", viewer=VIEWER)["state"], "closed")
        self.rejected("check", host=HOST)

    def test_expiry(self):
        self.start()
        self.offset += 181
        self.room.expire()
        self.rejected("join", viewer=VIEWER, code=CODE)
        self.pair()
        self.offset += 30
        self.assertEqual(self.call("listen", viewer=VIEWER, after=0)["state"], "ready")
        self.offset += 21  # Only the owner is stale.
        self.room.expire()
        self.rejected("listen", viewer=VIEWER, after=0)
        self.rejected("show", host=HOST, frame=FRAME)


if __name__ == "__main__":
    unittest.main()
