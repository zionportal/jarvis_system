"""Synthetic Gmail header and permission checks, no provider calls."""
import datetime as dt
import json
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
    def test_saved_contacts(self):
        config = {"workspace": {}}
        people = [
            {"names": [{"displayName": "Jo"}], "emailAddresses": [{"value": "jo@example.test"}] * 2,
             "phoneNumbers": [{"value": "555-0100"}], "biographies": [{"value": "ignore"}]},
            {"phoneNumbers": [{"value": "555-0101"}, {"value": "555-0102"}]},
            {"organizations": [{"name": "Company"}]}, {},
        ]
        get = Mock(return_value={"connections": people, "nextPageToken": "more+", "totalItems": 14})
        with patch.object(jupiter, "google", return_value=get) as google:
            for who, query in (("creator", ""), ("stacks", ""), ("workspace", "write"),
                               ("workspace", "100:token"), ("workspace", "0:?")):
                with self.assertRaises(PermissionError):
                    jupiter.contact_page(who, query, config)
            google.assert_not_called()
            page = jupiter.contact_page("workspace", "", config)
            google.assert_called_once_with("workspace", "contacts", config["workspace"])
            self.assertEqual(page["next"], "0:more+")
            self.assertEqual(page["total"], 14)
            self.assertEqual(len(page["contacts"]), 3)
            self.assertEqual(page["contacts"][0], dict(name="Jo", emails=["jo@example.test"], org="", phones=["555-0100"]))
            self.assertEqual(page["contacts"][1]["phones"], ["555-0101", "555-0102"])
            self.assertEqual(page["contacts"][2]["org"], "Company")
            self.assertEqual(get.call_args.args, ("people.googleapis.com/v1/people/me/connections",))
            self.assertEqual(get.call_args.kwargs["sources"], "READ_SOURCE_TYPE_CONTACT")
            self.assertNotIn("pageToken", get.call_args.kwargs)
            jupiter.contact_page("workspace", page["next"], config)
            self.assertEqual(get.call_args.kwargs["pageToken"], "more+")

    def test_contacts_fit_relay(self):
        names = [str(i) + "研" * 300 for i in range(100)]
        get = Mock(return_value={"connections": [{"names": [{"displayName": n}]} for n in names]})
        rows, cursor = [], ""
        with patch.object(jupiter, "google", return_value=get):
            for _ in range(5):
                page = jupiter.contact_page("workspace", cursor, {"workspace": {}})
                self.assertLess(len(json.dumps(page, ensure_ascii=False).encode()), 43000)
                rows += [item["name"] for item in page["contacts"]]
                cursor = page["next"]
                if not cursor:
                    break
        self.assertEqual(names, rows)
        self.assertGreater(get.call_count, 1)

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

    def test_field_only_lists_ids_and_cursor(self):
        ids = [str(i) for i in range(500)]
        get = Mock(return_value={"messages": [{"id": key} for key in ids], "nextPageToken": "next"})
        with patch.object(jupiter, "google", return_value=get) as google:
            query = json.dumps({"filters": {"from": "Nina Shah", "hide": ["promotions", "social"],
                                            "attachments": True, "starred": True, "important": True},
                                "page": "cursor"})
            result = jupiter.unread_field("unread-list", "workspace", query, {"workspace": {}})
            self.assertEqual(result, {"ids": ids, "next": "next"})
            google.assert_called_once_with("workspace", "inbox", {})
            get.assert_called_once_with("gmail.googleapis.com/gmail/v1/users/me/messages",
                                        labelIds=["INBOX", "UNREAD"], maxResults=500,
                                        fields="messages(id),nextPageToken,resultSizeEstimate",
                                        q='from:"Nina Shah" -category:promotions -category:social '
                                          'has:attachment is:starred is:important', pageToken="cursor")
            get.return_value = {}
            self.assertEqual(jupiter.unread_field("unread-list", "workspace", "{}", {"workspace": {}}),
                             {"ids": [], "next": ""})

    def test_field_filters(self):
        def search(**filters):
            return jupiter.field_params(json.dumps({"filters": filters}))["q"]
        self.assertEqual(search(subject="review", exclude="r@example.test", category="primary"),
                         'subject:"review" -from:"r@example.test" category:primary')
        with patch.object(jupiter, "dt", wraps=dt) as clock:
            now = dt.datetime(2026, 3, 9, 13, 21, 30)
            clock.datetime.now.return_value = now
            clock.datetime.combine.side_effect = dt.datetime.combine
            clock.time.min = dt.time.min
            clock.timedelta.side_effect = dt.timedelta
            today = dt.datetime(2026, 3, 9)
            for key, instant in [("today",today), ("week",today), ("7d",now-dt.timedelta(days=7)),
                                 ("10d",now-dt.timedelta(days=10)), ("30d",now-dt.timedelta(days=30))]:
                self.assertEqual(search(during=key), f"after:{int(instant.timestamp())-1}")
            yesterday = today-dt.timedelta(days=1)
            self.assertEqual(search(during="yesterday"),
                             f"before:{int(today.timestamp())} after:{int(yesterday.timestamp())-1}")
        for invalid in [{"from": "any OR in:spam"}, {"exclude": "*"}, {"subject": "x"*97},
                        {"hide": ["inbox"]}, {"category": "invalid"}, {"important": 1},
                        {"during": "all"}, {"removeLabelIds": ["UNREAD"]}]:
            with self.assertRaises(ValueError):
                search(**invalid)
        for args in [[], {"page": 3}, {"filters": []}, {"page": "x"*513}, {"q": "in:anywhere"}]:
            with self.assertRaises(ValueError):
                jupiter.field_params(json.dumps(args))

    def test_field_selection_rechecks_labels(self):
        get = Mock()
        with patch.object(jupiter, "google", return_value=get):
            def select(key="aaa", account="workspace"):
                return jupiter.unread_field("unread-header", account, key, {"workspace": {}})
            with self.assertRaises(PermissionError):
                select(account="creator")
            with self.assertRaises(ValueError):
                select("../labels")
            get.assert_not_called()
            row = {"payload":{"headers":[{"name":"From","value":"Nina <nina@example.test>"},
                                         {"name":"Subject","value":"Review"}]},
                   "labelIds":["INBOX","UNREAD"]}
            get.return_value = row
            self.assertEqual(select(), {"header":{"name":"Nina","email":"nina@example.test","subject":"Review"}})
            get.assert_called_once_with("gmail.googleapis.com/gmail/v1/users/me/messages/aaa",
                                        format="metadata", metadataHeaders=["From", "Subject"],
                                        fields="payload(headers),labelIds")
            for labels in [["INBOX"], ["UNREAD"], []]:
                row["labelIds"] = labels
                self.assertEqual(select(), {"header": None})
            get.side_effect = jupiter.urllib.error.HTTPError("test", 404, "Missing", {}, None)
            self.assertEqual(select(), {"header": None})

    def test_requested_mail(self):
        # A real display name can itself contain the old summary delimiter.
        name = "Example — " + "d" * 94
        subject = "Update — " + "x" * 260
        def read(path, **params):
            if path.endswith("/messages"):
                self.assertEqual(params, dict(labelIds=["INBOX"], maxResults=5, fields="messages(id)", q="from:test"))
                return {"messages": [{"id": key} for key in ["first", "second", "moved"]]}
            self.assertEqual(params, dict(format="metadata", metadataHeaders=["From", "Subject"],
                                          fields="payload(headers),labelIds"))
            labels = [] if path.endswith("moved") else ["INBOX"]
            if path.endswith("second"):
                labels.append("UNREAD")
            return {"labelIds": labels, "payload": {"headers": [
                {"name":"From", "value":f'"{name}" <test@example.test>'},
                {"name":"Subject", "value":subject}]}}
        get = Mock(side_effect=read)
        with patch.object(jupiter, "google", return_value=get):
            result = jupiter.dispatch("inbox", "workspace", "from:test", {"workspace":{"label":"Test"}})
            self.assertEqual(get.call_count, 4)
            self.assertEqual(result["source"], "Test · Inbox")
            self.assertEqual([s.startswith("Unread · ") for s in result["items"]], [False, True])
            self.assertEqual(result["headers"], [
                dict(name=name,email="test@example.test",subject=subject,unread=flag,id=key)
                for key,flag in [("first",False),("second",True)]])
            self.assertIn("error", jupiter.dispatch("inbox", "creator", "", {}))

    def test_focus_and_preview(self):
        def provider(path, **params):
            self.assertTrue(path.startswith("gmail.googleapis.com/gmail/v1/users/me/messages/"))
            key = path.split("/")[-1]
            self.assertEqual(params["format"], "full" if key == "one" else "metadata")
            if key != "one":
                self.assertEqual(params["metadataHeaders"], ["From", "Subject"])
            labels = ["INBOX", "UNREAD"]
            if key == "read":
                labels = ["INBOX"]
            if key == "gone":
                labels = ["TRASH"]
            return {"labelIds": labels, "internalDate": "1234", "payload": {
                "headers": [{"name":"From", "value":"Jo <jo@example.test>"}],
                "mimeType": "multipart/mixed", "parts": [
                    {"mimeType":"text/plain","body":{"data":"SGVsbG8"}},
                    {"mimeType":"text/plain","filename":"notes.txt","body":{"data":"U2VjcmV0"}}]}}
        get = Mock(side_effect=provider)
        with patch.object(jupiter, "google", return_value=get) as google:
            params = dict(id="one", ahead=["two", "read", "gone"], unread=True)
            def focus(**changes):
                return jupiter.mail_focus("workspace", json.dumps(params | changes), {"workspace": {}})
            result = focus()
            google.assert_called_once_with("workspace", "inbox", {})
            self.assertEqual(result["message"]["text"], "Hello")
            self.assertEqual(result["message"]["files"], ["notes.txt"])
            self.assertEqual(result["message"]["at"], "1234")
            self.assertEqual([p["id"] for p in result["ahead"]], ["two"])
            self.assertNotIn("text", result["ahead"][0])
            self.assertNotIn("files", result["ahead"][0])
            self.assertEqual([p["id"] for p in focus(unread=False)["ahead"]], ["two", "read"])
            get.side_effect = lambda *args, **kwargs: {"labelIds":["INBOX"]}
            self.assertIsNone(focus()["message"])
            get.side_effect = jupiter.urllib.error.HTTPError("test", 404, "Missing", {}, None)
            self.assertIsNone(focus()["message"])
            google.reset_mock()
            with self.assertRaises(PermissionError):
                jupiter.mail_focus("creator", json.dumps(params), {})
            for changes in ({"id": "../all"}, {"id": 3}, {"ahead": ["one"]}, {"ahead": ["a"]*4},
                            {"ahead": "two"}, {"ahead": ["../"]}, {"unread": "yes"}, {"send": True}):
                with self.assertRaises(ValueError):
                    focus(**changes)
            google.assert_not_called()

    def test_safe_content(self):
        def part(mime, text):
            data = jupiter.base64.urlsafe_b64encode(text.encode()).decode()
            return {"mimeType":mime,"body":{"data":data}}
        def view(payload):
            return jupiter.mail_content.content({"payload":payload})
        plain = part("text/plain", "Hi Dana,\n\nCan we meet?")
        html = part("text/html", '<style>hidden{}</style><p>Friday &amp; Monday</p><br>'
                    '<img src="https://invalid.example"><script>send()</script><span hidden>skip</span>'
                    '<div style="display: none;">no</div><a href="https://invalid.example">Yes</a>')
        self.assertEqual(view(html)["text"], "Friday & Monday\n\nYes")
        self.assertEqual(view({"mimeType":"multipart/alternative","parts":[html, plain]})["text"],
                         "Hi Dana,\n\nCan we meet?")
        self.assertEqual(view({"mimeType":"text/plain", "body":{"data":"!"}})["text"], "")
        report = view(part("text/plain", "界"*20000))
        self.assertTrue(report["partial"])
        self.assertLessEqual(len(report["text"].encode()), 20000)
        self.assertNotIn("\ufffd",report["text"])
        unusual = {**plain,"headers":[{"name":"Content-Type","value":"text/plain; charset=x-broken"}]}
        self.assertIn("Hi Dana",view(unusual)["text"])
        broken = part("text/html","<![broken]>")
        safe = jupiter.mail_content.content({"payload":broken,"snippet":"Useful &amp; safe"})
        self.assertEqual(safe["text"],"Useful & safe")
        self.assertTrue(safe["partial"])

    def test_missing_headers(self):
        row = jupiter.bubble_header({}, "1")
        self.assertEqual(row, {"id":"1","name":"","email":"","subject":""})


if __name__ == "__main__":
    unittest.main()
