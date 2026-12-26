"""Private project wiring without Google, a desktop account, or network access."""
import copy
import json
from pathlib import Path
import re
import sys
import tempfile
import unittest
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import search_console as sc

SITE, DOMAIN = "https://example.test/", "sc-domain:example.test"
TERMS = ["Ocean guide", "Coast (east)+", "C++ [docs]?", "Sun. and | sky", "Quiet beach"]
PROJECT = dict(account="workspace", site=SITE, checkedAt="2023-02-03",
               start="2023-01-01", end="2023-01-28",
               pages=[dict(url=SITE, title="Guide", h1="Ocean", marketMentioned=True)],
               matches=[dict(term=k, url=SITE) for k in TERMS])


def protect(value, decrypt=False):
    if decrypt:
        if not value.startswith(b"test:"):
            raise ValueError()
        return value[5:][::-1]
    return b"test:" + value[::-1]


class SearchConsoleTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.file = self.home / "search-projects.json"
        self.configure(PROJECT)
        self.calls = []
        self.sites = [{"siteUrl": SITE, "permissionLevel": "siteFullUser"},
                      {"siteUrl": DOMAIN, "permissionLevel": "siteRestrictedUser"}]
        self.data = dict(responseAggregationType="byProperty", rows=[
            dict(keys=["ocean GUIDE"], clicks=0.0, impressions=9.0, ctr=0, position=12.7),
            dict(keys=["coast (east)+"], clicks=1, impressions=4, ctr=0.25, position=2.25),
            dict(keys=["Ocean guide today"], clicks=999, impressions=1000, ctr=.999, position=1)])

    def configure(self, data):
        self.file.write_text(json.dumps({"approved_root": data, "second_root": data}))

    def provider(self, alias):
        self.assertEqual(alias, "workspace")

        def get(path, **params):
            self.calls.append((path, params))
            if path == sc.SITES:
                self.assertEqual(params, {"fields": "siteEntry(siteUrl,permissionLevel)"})
                return {"siteEntry": self.sites}
            return self.data
        return get

    def read(self, root="approved_root"):
        return sc.read(self.home, root, self.provider, protect)

    def test_reviewed_roots_and_properties_only(self):
        self.assertEqual(self.read("unknown"), {"baseline": None, "info": None})
        self.assertFalse(self.calls)
        self.sites = [{"siteUrl": SITE + "sub/", "permissionLevel": "siteOwner"},
                      {"siteUrl": DOMAIN + ".invalid", "permissionLevel": "siteFullUser"},
                      {"siteUrl": SITE, "permissionLevel": "siteUnverifiedUser"}]
        result = self.read()
        self.assertEqual(len(self.calls), 1)
        self.assertIsNone(result["baseline"])
        self.assertEqual(result["info"]["status"], "access-required")
        self.assertEqual(result["info"]["start"], PROJECT["start"])
        self.assertEqual(result["info"]["matches"], PROJECT["matches"])
        self.assertNotIn("account", result["info"])
        self.assertFalse(list(self.home.glob("*.dpapi")))

    def test_exact_queries_and_window(self):
        result = self.read()
        self.assertEqual("available", result["info"]["status"])
        baseline = result["baseline"]
        self.assertEqual(baseline["property"], DOMAIN)
        self.assertEqual(self.calls[1][0], sc.SITES + "/sc-domain%3Aexample.test/searchAnalytics/query")
        body = self.calls[1][1]["report"]
        self.assertEqual(body["dimensions"], ["query"])
        self.assertEqual(body["dataState"], "final")
        self.assertEqual(body["type"], "web")
        self.assertEqual(body["aggregationType"], "byProperty")
        self.assertEqual((body["startDate"], body["endDate"]), ("2023-01-01", "2023-01-28"))
        condition = body["dimensionFilterGroups"][0]["filters"][0]
        self.assertEqual(condition["operator"], "includingRegex")
        rule = re.compile(condition["expression"])
        for term in TERMS:
            self.assertTrue(rule.search(term.swapcase()))
            self.assertFalse(rule.search(term + " more"))
            self.assertFalse(rule.search("other " + term))
        self.assertFalse(rule.search("Coast east"))
        self.assertFalse(rule.search("Sun"))
        self.assertEqual([r["term"] for r in baseline["rows"]], TERMS[:2])
        self.assertEqual(baseline["rows"][0]["clicks"], 0)
        self.assertEqual(baseline["rows"][1]["position"], 2.25)

    def test_snapshot_does_not_cross_projects_or_bypass_revocation(self):
        report = self.read()
        path, = self.home.glob("*.dpapi")
        self.assertTrue(path.read_bytes().startswith(b"test:"))
        self.assertNotIn("today", protect(path.read_bytes(), True).decode())
        self.data["rows"] = []
        self.assertEqual(report, self.read())
        self.assertEqual(len(self.calls), 3)  # Permission is rechecked even on a snapshot hit.
        self.assertEqual(self.read("second_root")["baseline"]["rows"], [])
        self.sites = []
        self.assertIsNone(self.read()["baseline"])

    def test_url_property_and_empty_rows(self):
        self.sites = [self.sites[0]]
        self.data.pop("rows")
        self.assertEqual(self.read()["baseline"]["rows"], [])
        self.assertEqual(self.calls[-1][0], sc.SITES + "/https%3A%2F%2Fexample.test%2F/searchAnalytics/query")
        self.assertFalse(list(self.home.glob("*.dpapi")))

    def test_provider_failure_is_not_an_empty_report(self):
        for error, expected in [(HTTPError("", 403, "private", {}, None), "grant-required"),
                                (PermissionError(), "grant-required"), (TimeoutError(), "unavailable")]:
            def failed(alias):
                raise error
            result = sc.read(self.home, "approved_root", failed, protect)
            self.assertIsNone(result["baseline"])
            self.assertEqual(result["info"]["status"], expected)
            self.assertNotIn("private", json.dumps(result))

    def test_invalid_provider_data(self):
        original = copy.deepcopy(self.data)
        for bad in ({"ctr": .5}, {"clicks": -1}, {"position": float("nan")}, {"keys": []},
                    {"impressions": True}, {"position": 0}, {"impressions": 4.2}):
            self.data = copy.deepcopy(original)
            self.data["rows"][0].update(bad)
            self.assertEqual(self.read()["info"]["status"], "unavailable")
        self.data = original
        self.data["rows"].append(self.data["rows"][0])
        self.assertEqual(self.read()["info"]["status"], "unavailable")
        self.assertFalse(list(self.home.glob("*.dpapi")))

    def test_fail_closed_before_requests(self):
        for change in ({"site": "https://example.test/other/"}, {"start": "2023-01-02"},
                       {"matches": PROJECT["matches"] * 2},
                       {"matches": [{"term": "test", "url": "https://other.test/"}]}):
            self.configure({**PROJECT, **change})
            with self.assertRaises(ValueError):
                self.read()
        self.assertFalse(self.calls)


if __name__ == "__main__":
    unittest.main()
