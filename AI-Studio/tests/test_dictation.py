"""Offline tests of signed voice requests. No local accounts, model or network needed."""
import base64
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
