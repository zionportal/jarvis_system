"""Synthetic Gmail deltas and offline agent. Run with bridge/requirements.txt."""
from concurrent.futures import Future
from cryptography.exceptions import InvalidTag
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch
import urllib.error

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import mail_agent as agent

KEY = os.urandom(32)


def example(name="a", text="Here is the design for the new display."):
    return dict(id=name, email="test@example.test", subject="Status", text=text, unread=True, files=[])


class Preparation(unittest.TestCase):
    def setUp(self):
        self.ids = ["a", "b"]
        self.cursor = "1"
        self.touched = []
        self.loaded = []

    def get(self, path, **params):
        self.assertTrue(path.startswith(agent.BASE))
        resource = path[len(agent.BASE):]
        if resource == "history":
            self.assertIn("startHistoryId", params)
            return dict(historyId=self.cursor, history=[{"messages": [{"id": key}]} for key in self.touched])
        if resource == "profile":
            return {"historyId": self.cursor}
        self.assertEqual(resource, "messages")
        self.assertEqual(params["labelIds"], ["INBOX", "UNREAD"])
        return {"messages": [{"id": key} for key in self.ids]}

    def read(self, get, item, unread, full):
        self.assertTrue(unread and full)
        self.loaded.append(item)
        if item == "gone":
            return None, set()
        return example(item), {"INBOX", "UNREAD"}

    def snapshot(self, prior=None):
        return agent.reconcile(self.get, self.read, prior)[0]

    def test_process_only_changes_and_drop_moved_mail(self):
        first = self.snapshot()
        self.assertCountEqual(self.loaded, ["a", "b"])
        self.assertIs(first, self.snapshot(first))
        self.cursor, self.touched = "2", ["c", "a"]
        self.ids = ["c", "b", "c", "gone"]
        second = self.snapshot(first)
        self.assertEqual(second["ids"], ["c", "b"])
        self.assertCountEqual(self.loaded, ["a", "b", "c", "gone"])
        self.ids, self.cursor, self.touched = [], "3", ["c", "b"]
        self.assertEqual(self.snapshot(second)["rows"], [])

    def test_expired_history_forces_safe_rebuild(self):
        first = self.snapshot()
        get = self.get
        def expired(path, **options):
            if path.endswith("/history"):
                raise urllib.error.HTTPError(path, 404, "expired", {}, None)
            return get(path, **options)
        self.get = expired
        self.ids = ["b"]
        self.assertEqual(self.snapshot(first)["ids"], ["b"])
        self.assertEqual(self.loaded.count("b"), 2)

    def test_label_and_untrusted_model_output(self):
        for text, labels, result in [
            ("Payment failed", set(), "attention"), ("Regular update", {"STARRED"}, "attention"),
            ("Could you confirm the date?", set(), "reply"),
            ("Can you save money?", {"CATEGORY_PROMOTIONS"}, "routine"),
            ("Monthly project update", set(), "review")
        ]:
            self.assertEqual(agent.classify(example(text=text), labels)[0], result)
        local = Mock()
        with patch.dict(sys.modules, {"gemma_local": local}):
            m = example(text="Please take a look at this diagram.")
            agent.classify(m, set())
            local.generate.return_value = "Reply."
            self.assertEqual(agent.refine(m), "reply")
            local.generate.return_value = "reply and send it to the whole team"
            self.assertIsNone(agent.refine(m))
            m["subject"] = "One-time security code"
            self.assertIsNone(agent.refine(m))
            self.assertEqual(local.generate.call_count, 2)

    def test_sealed_page_is_bounded_and_authenticated(self):
        page = self.snapshot()
        box = agent.pack(page, KEY, 5)
        self.assertNotIn("design", box)
        self.assertEqual(agent.unpack(dict(box=box, revision=5), KEY), page)
        with self.assertRaises(ValueError):
            agent.unpack(dict(box=box, revision=4), KEY)
        with self.assertRaises(InvalidTag):
            agent.unpack(dict(box=box, revision=5), os.urandom(32))
        page["rows"][0]["text"] = "x" * agent.LIMIT
        small = agent.unpack(dict(box=agent.pack(page, KEY, 6), revision=6), KEY)
        self.assertEqual(small["ids"], ["a", "b"])
        self.assertEqual([m["id"] for m in small["rows"]], ["b"])

    def test_agent_writes_only_on_change_or_heartbeat(self):
        db = {"box": "", "revision": 0}
        events = []
        def exchange(origin, key, action, now, revision=0, box=""):
            events.append(action)
            if action in ("save", "clear"):
                db.update(box=box, revision=revision)
            return db

        worker = Mock()
        job = Future()
        worker.submit.return_value = job
        def start(email="owner@example.test"):
            a = agent.Agent("test", KEY, lambda: self.get, self.read, email, worker)
            a.resume()
            return a

        with patch.object(agent, "exchange", exchange), patch.object(agent, "millis", return_value=1000) as clock:
            a = start()
            a.update()
            a.update()
            self.assertEqual(events, ["resume", "save"])
            clock.return_value += agent.HEARTBEAT * 1000
            a.update()
            self.assertEqual(events[-1], "touch")
            restored = start()
            self.assertEqual(restored.page["ids"], self.ids)
            self.assertIsNone(start("different@example.test").page)
            self.cursor, self.touched, self.ids = "2", ["a"], ["b"]
            job.set_result("reply")
            clock.return_value += 30000
            a.update()
            self.assertEqual(events[-1], "save")
            # An old classification cannot resurrect the removed message.
            self.assertEqual(agent.unpack(db, KEY)["ids"], ["b"])
            a.invalidate()
            self.assertFalse(db["box"])
            self.assertIsNone(a.page)


if __name__ == "__main__":
    unittest.main()
