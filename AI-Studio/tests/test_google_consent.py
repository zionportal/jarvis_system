"""Local, no-network-provider OAuth checks. No existing grants are touched."""
import base64
import hashlib
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import patch
import urllib.error
import urllib.parse as url
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import google_consent as oauth


class ConsentTest(unittest.TestCase):
    def setUp(self):
        self.manager = oauth.Consent()
        self.validated, self.saved = [], []
        self.launch = patch.object(oauth.os, "startfile", create=True).start()
        self.token = patch.object(oauth, "exchange", return_value={
            "refresh_token": "test-grant", "scope": "openid email " + oauth.PREFIX + "drive.metadata.readonly"
        }).start()
        self.config = {"client_id": "test-id", "client_secret": "test-secret"}
        self.result = self.command("start", "drive")
        self.flow = self.manager.current

    def tearDown(self):
        self.flow.stop.set()
        patch.stopall()

    def command(self, name, value):
        def make(account, service):
            return oauth.Flow(account, service, self.config, "test@example.invalid",
                              self.validated.append, self.saved.append)
        return self.manager.action("oauth-"+name, "workspace", value, make)

    def callback(self, **query):
        with urllib.request.urlopen(self.flow.redirect+"?"+url.urlencode(query), timeout=5) as response:
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            page = response.read().decode()
            self.assertNotIn("test-grant", page)
            self.assertNotIn("test-code", page)
            return page

    def test_pkce_state_and_single_use(self):
        uri = url.urlsplit(self.launch.call_args.args[0])
        self.assertEqual(uri.netloc, "accounts.google.com")
        params = url.parse_qs(uri.query)
        self.assertNotIn("client_secret", params)
        self.assertEqual(params["code_challenge_method"], ["S256"])
        self.assertEqual(params["redirect_uri"], [self.flow.redirect])
        self.assertTrue(self.flow.redirect.startswith("http://127.0.0.1:"))
        self.assertEqual(params["scope"], ["openid email "+oauth.PREFIX+"drive.metadata.readonly"])
        expected = base64.urlsafe_b64encode(hashlib.sha256(self.flow.verifier.encode()).digest()).decode().rstrip("=")
        self.assertEqual(params["code_challenge"], [expected])
        with self.assertRaises(urllib.error.HTTPError) as caught:
            self.callback(code="test-code", state="bad")
        self.assertEqual(caught.exception.code, 400)
        self.assertFalse(self.token.called)
        self.assertEqual(self.result, self.command("start", "drive"))
        self.assertEqual(self.command("start", "inbox")["status"], "busy")
        self.launch.assert_called_once()
        self.assertIn("Connected", self.callback(code="test-code", state=self.flow.state))
        self.assertEqual(self.token.call_args.args[0]["code_verifier"], self.flow.verifier)
        self.assertEqual(self.validated, ["test-grant"])
        self.assertEqual(self.saved, self.validated)
        self.assertFalse(self.flow.claim())
        self.assertEqual(self.command("status", self.flow.id)["status"], "connected")

    def test_mismatch(self):
        def reject(_):
            raise PermissionError()
        self.flow.validate = reject
        self.callback(code="test-code", state=self.flow.state)
        self.assertEqual(self.flow.status(), "mismatch")
        self.assertFalse(self.saved)

    def test_missing_scope(self):
        self.token.return_value["scope"] = "openid"
        self.callback(code="test-code", state=self.flow.state)
        self.assertEqual(self.flow.status(), "missing")
        self.assertFalse(self.saved)

    def test_denied(self):
        self.callback(error="access_denied", state=self.flow.state)
        self.assertEqual(self.flow.status(), "denied")
        self.assertFalse(self.token.called)
        self.assertFalse(self.saved)

    def test_cancel_during_check(self):
        self.flow.validate = lambda _: self.command("cancel", self.flow.id)
        self.callback(code="test-code", state=self.flow.state)
        self.assertEqual(self.flow.status(), "cancelled")
        self.assertFalse(self.saved)

    def test_expired(self):
        self.flow.expires = time.monotonic() - 1
        self.assertFalse(self.flow.claim())
        self.assertEqual(self.flow.status(), "expired")
        self.assertFalse(self.saved)


if __name__ == "__main__":
    unittest.main()
