"""Offline tests of signed voice requests. No local accounts, model or network needed."""
import base64
import io
import wave
import hashlib
import hmac
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
with patch.dict(os.environ, {"LOCALAPPDATA": "."}), patch.dict(
        sys.modules, {"account_store": Mock(), "cloud_storage": Mock()}):
    import jupiter


class Dictation(unittest.TestCase):
    key = os.urandom(32)

    def ticket(self, size=4800, account="local", service="dictate", query=None):
        clip = base64.b64encode(bytes(size)).decode() if query is None else query
        payload = json.dumps(dict(service=service, account=account, query=clip,
                                  expires=int(time.time()) + 45, nonce=os.urandom(16).hex()))
        return dict(payload=payload, signature=hmac.new(self.key, payload.encode(), hashlib.sha256).hexdigest())

    def test_bounds_and_replay(self):
        for size in [4800, 96000]:
            signed = self.ticket(size)
            self.assertLess(len(json.dumps(signed)), 129024)
            args = jupiter.authorize(signed, self.key)
            self.assertEqual(args[:2], ("dictate", "local"))
            with self.assertRaises(ValueError):
                jupiter.authorize(signed, self.key)
        for signed in [self.ticket(4799), self.ticket(96001), self.ticket(account="workspace"),
                       self.ticket(query="!" * 6400), self.ticket(service="profiles")]:
            with self.assertRaises(ValueError):
                jupiter.authorize(signed, self.key)

    def test_cabinet_index_is_bound_to_one_approved_profile(self):
        root = "synthetic_root_01"
        config = {"workspace": {}, "stacks": {"cabinetRoots": [root]}}
        signed = self.ticket(service="cabinet-index", query=root)
        args = jupiter.authorize(signed, self.key)
        with self.assertRaises(ValueError):
            jupiter.authorize(signed, self.key)
        for invalid in (self.ticket(service="cabinet-index", account="stacks", query=root),
                        self.ticket(service="cabinet-index", query=root + "' or trashed = false")):
            with self.assertRaises(ValueError):
                jupiter.authorize(invalid, self.key)
        with patch.object(jupiter, "google") as google, patch.object(jupiter.cabinet_files, "scan") as scan:
            for profiles in ({}, {"stacks": {"cabinetRoots": [root + "x"]}},
                             {"workspace": config["stacks"], "stacks": config["stacks"]}):
                self.assertIn("error", jupiter.dispatch(*args, profiles))
            google.assert_not_called()
            scan.return_value = {"files": []}
            self.assertEqual(jupiter.dispatch(*args, config), {"files": []})
            google.assert_called_once_with("stacks", "drive", config["stacks"])
            scan.assert_called_once_with(google.return_value, root)

    def test_search_request_is_restricted_to_the_reviewed_project(self):
        root = "synthetic_root_01"
        ticket = self.ticket(service="campaign-seo", query=root)
        args = jupiter.authorize(ticket, self.key)
        with self.assertRaises(ValueError):
            jupiter.authorize(ticket, self.key)
        for query, account in (("https://example.test/", "local"), (root, "workspace")):
            with self.assertRaises(ValueError):
                jupiter.authorize(self.ticket(service="campaign-seo", query=query, account=account), self.key)
        owner = {"cabinetRoots": [root]}
        cfg = {"stacks": owner, "workspace": {"email": "owner@example.test"}}
        with patch.object(jupiter.search_console, "read") as read, patch.object(jupiter, "google") as google:
            for profiles in ({}, {"workspace": owner, "stacks": owner}):
                self.assertIn("error", jupiter.dispatch(*args, profiles))
            read.assert_not_called()
            google.assert_not_called()
            jupiter.dispatch(*args, cfg)
            home, folder, connect, _ = read.call_args.args
            self.assertEqual((home, folder), (jupiter.HOME, root))
            with self.assertRaises(PermissionError):
                connect("unknown")
            connect("workspace")
            google.assert_called_once_with("workspace", "search-console", cfg["workspace"])

    def test_briefing_requires_approved_root_and_enforces_saved_mode(self):
        root = "synthetic_root_01"
        args = jupiter.authorize(self.ticket(service="campaign-briefing", query=root), self.key)
        with self.assertRaises(ValueError):
            jupiter.authorize(self.ticket(service="campaign-briefing", query=root, account="workspace"), self.key)
        with patch.object(jupiter.search_console, "read") as read, patch.object(jupiter, "google") as google:
            self.assertIn("error", jupiter.dispatch(*args, {}))
            read.assert_not_called()
            jupiter.dispatch(*args, {"stacks": {"cabinetRoots": [root]}})
            self.assertEqual(read.call_args.args[1], root)
            self.assertEqual(read.call_args.kwargs, {"saved_only": True})
            google.assert_not_called()

    def test_google_report_body_only_on_search_analytics(self):
        client = {"client_id": "test", "client_secret": "test"}
        identity = {"email": "owner@example.test"}
        def reply(obj):
            value = io.BytesIO(json.dumps(obj).encode())
            value.status = 200
            return value
        with patch.object(jupiter, "desktop_client", return_value=client), \
                patch.object(jupiter.google_consent, "exchange", return_value={"access_token": "test"}), \
                patch.object(jupiter.account_store, "read_token", return_value="test") as grant, \
                patch.object(jupiter.http, "urlopen") as send:
            send.side_effect = [reply({**identity, "email_verified": True}), reply({"rows": []})]
            get = jupiter.google("workspace", "search-console", identity)
            grant.assert_called_once_with(jupiter.GROUPS["workspace"], "test")
            with self.assertRaises(ValueError):
                get("www.googleapis.com/drive/v3/files", report={"type": "web"})
            path = jupiter.search_console.SITES + "/sc-domain%3Aexample.test/searchAnalytics/query"
            self.assertEqual(get(path, report={"type": "web"}), {"rows": []})
            request = send.call_args.args[0]
            self.assertEqual(request.get_method(), "POST")
            self.assertEqual(json.loads(request.data), {"type": "web"})
            self.assertEqual(request.get_header("Content-type"), "application/json")

    def test_signed_render(self):
        args = dict(voice="Zira", text="A short test.", speed=1)
        data = json.dumps(args)
        signed = self.ticket(service="speech", query=data)
        self.assertEqual(jupiter.authorize(signed, self.key), ("speech", "local", data))
        with self.assertRaises(ValueError):
            jupiter.authorize(signed, self.key)
        with self.assertRaises(ValueError):
            jupiter.authorize(self.ticket(service="speech", account="workspace", query=data), self.key)
        for change in ({"voice": "Kore"}, {"speed": True}, {"speed": 1.6}, {"text": ""},
                       {"text": "x" * 156}, {"extra": 1}):
            bad = self.ticket(service="speech", query=json.dumps({**args, **change}))
            with self.assertRaises(ValueError):
                jupiter.authorize(bad, self.key)

        synth = jupiter.local_speech
        with patch.dict(os.environ, {"SystemRoot": "."}), patch.object(
                subprocess, "CREATE_NO_WINDOW", 0, create=True), patch.object(subprocess, "run") as run:
            run.return_value.stdout = bytes(32000)
            result = jupiter.dispatch("speech", "local", data, {})
            self.assertNotIn(args["text"], str(run.call_args.args))
            self.assertEqual(json.loads(run.call_args.kwargs["input"])["text"], args["text"])
            with wave.open(io.BytesIO(base64.b64decode(result["audio"]))) as f:
                self.assertEqual((f.getnchannels(), f.getframerate(), f.getnframes()), (1, 16000, 16000))
            run.return_value.stdout = bytes(480002)
            self.assertEqual(synth.speak(data), {"split": True})
            run.side_effect = subprocess.TimeoutExpired("synthetic", 15)
            self.assertIn("error", synth.speak(data))
            self.assertFalse(synth.slot.locked())

    def test_worker_isolation(self):
        args = jupiter.authorize(self.ticket(), self.key)
        with patch.object(subprocess, "run", return_value=Mock(stdout=b"Check my email.")) as run:
            self.assertEqual(jupiter.dispatch(*args, {}), {"text": "Check my email."})
            self.assertEqual(run.call_args.kwargs["input"], bytes(4800))
            self.assertNotIn(args[-1], run.call_args.args[0])
            self.assertFalse(run.call_args.kwargs.get("shell", False))
            self.assertLess(run.call_args.kwargs["timeout"], 25)
            run.side_effect = subprocess.TimeoutExpired("worker", 20)
            self.assertIn("error", jupiter.dispatch(*args, {}))
            self.assertFalse(jupiter.speech_lock.locked())
            with jupiter.speech_lock:
                self.assertIn("already", jupiter.dispatch(*args, {})["error"])
            self.assertEqual(run.call_count, 2)


if __name__ == "__main__":
    unittest.main()
