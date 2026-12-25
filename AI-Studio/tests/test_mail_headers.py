"""Synthetic Gmail header and permission checks, no provider calls."""
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
with patch.dict(os.environ, {"LOCALAPPDATA": "."}), patch.dict(
        sys.modules, {"account_store": Mock(), "cloud_storage": Mock()}):
    import jupiter


class Headers(unittest.TestCase):
    def test_unread_only(self):
        ids = ["a", "b", "c"]
        config = {"workspace": {"label": "Test"}}
        def read(path, **params):
            if path.endswith("/messages"):
                self.assertEqual(params, dict(labelIds=["INBOX", "UNREAD"], maxResults=5, fields="messages(id)"))
                return {"messages": [{"id": key} for key in ids]}
            self.assertEqual(params["format"], "metadata")
            self.assertEqual(params["metadataHeaders"], ["From", "Subject"])
            self.assertEqual(params["fields"], "payload(headers),labelIds")
            sender = '"River, Jo" <jo@example.test>' if path.endswith("/a") else '=?UTF-8?Q?Ren=C3=A9?= <r@example.test>'
            return {"payload": {"headers": [{"name":"From", "value":sender},
                                            {"name":"Subject", "value":"An update — hello"},
                                            {"name":"To", "value":"other@example.test"}]},
                    "labelIds": ["INBOX"] if path.endswith("/b") else ["INBOX","UNREAD"]}
        get = Mock(side_effect=read)
        with patch.object(jupiter, "google", return_value=get) as google:
            result = jupiter.mail_bubbles("workspace", "", config)
            google.assert_called_once_with("workspace", "inbox", config["workspace"])
            self.assertEqual(len(result["items"]), 2)
            self.assertEqual(result["items"][0]["name"], "River, Jo")
            self.assertEqual(result["items"][0]["email"], "jo@example.test")
            self.assertEqual(result["items"][1]["name"], "René")
            self.assertEqual(result["items"][1]["subject"], "An update — hello")
            self.assertEqual(set(result["items"][1]), {"id","name","email","subject"})
            get.reset_mock()
            same = jupiter.mail_bubbles("workspace", result["version"], config)
            self.assertTrue(same["unchanged"])
            self.assertEqual(get.call_count, 1)
            ids.clear()
            self.assertEqual(jupiter.mail_bubbles("workspace", result["version"], config)["items"], [])
            with self.assertRaises(PermissionError):
                jupiter.mail_bubbles("creator", "", config)

    def test_missing_headers(self):
        row = jupiter.bubble_header({}, "1")
        self.assertEqual(row, {"id":"1","name":"","email":"","subject":""})


if __name__ == "__main__":
    unittest.main()
