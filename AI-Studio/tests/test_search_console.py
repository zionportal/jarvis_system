"""Private project wiring without Google, a desktop account, or network access."""
import copy
import json
from pathlib import Path
import re
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch
import unittest
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import search_console as sc

SITE, DOMAIN = "https://example.test/", "sc-domain:example.test"
ORGANIC_SITE = "https://example.com/"
TERMS = ["Ocean guide", "Coast (east)+", "C++ [docs]?", "Sun. and | sky", "Quiet beach"]
PROJECT = dict(account="workspace", site=SITE, checkedAt="2023-02-03",
               start="2023-01-01", end="2023-01-28",
               pages=[dict(url=SITE, title="Guide", h1="Ocean", marketMentioned=True)],
               matches=[dict(term=k, url=SITE) for k in TERMS])


def organic_fixture():
    return dict(source="serpclean", market="Coastal market", device="desktop", day="2023-01-28",
                site=ORGANIC_SITE, rows=[dict(
                    term=TERMS[0], position=2, title="Ocean guide", second=9, depth=20,
                    top=["news.example.net", "www.example.com", "docs.example.org", "archive.example.info", "forum.example.co"],
                    history=[dict(day="2023-01-10", position=12),
                             dict(day="2023-01-20", position=8, source="serpapi", depth=20)])])


def organic_project(value=None):
    data = copy.deepcopy(PROJECT)
    data["site"] = ORGANIC_SITE
    data["pages"] = [dict(url=ORGANIC_SITE, title="Guide", h1="Ocean", marketMentioned=True)]
    data["matches"] = [dict(term=k, url=ORGANIC_SITE) for k in TERMS]
    data["organic"] = organic_fixture() if value is None else value
    return data


def review_fixture():
    return {"day": "2023-02-01", "terms": ["ocean guide", "unreviewed idea"],
            "ownUrl": SITE, "otherUrl": "https://research.example.org/guides/coast/",
            "shared": "Both pages answer the same planning question.",
            "difference": "The other page adds a short checklist.",
            "next": "Add a concise checklist to the reviewed guide."}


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

    def test_private_measured_opportunities_do_not_expand_queries(self):
        data = organic_project()
        market = data["organic"]["market"] = "Coast,Georgia,United States"
        row = dict(term="Sea view", position=2, depth=9, url=ORGANIC_SITE+"guide/", monthly=0,
                   top=data["organic"]["rows"][0]["top"])
        report = dict(site=ORGANIC_SITE, market=market, source="serpapi", device="desktop",
                      day="2024-01-01", rows=[row], volume=dict(source="google-ads", provider="itseo",
                      months=12, checkedAt="2024-01-01", market=market))
        data["opportunityReview"] = report
        self.configure(data)
        self.assertEqual(self.read()["opportunityReview"], report)
        self.assertNotIn("Sea view", str(self.calls))
        pair = dict(row, term="Sea view in Coast, GA", local=dict(row, monthly=10))
        data["opportunityReview"] = dict(report, rows=[pair])
        self.configure(data)
        self.assertEqual(self.read()["opportunityReview"]["rows"][0]["local"]["monthly"], 10)
        for bad in (dict(pair, term="Sea view Elsewhere, GA"), dict(pair, local=pair)):
            data["opportunityReview"] = dict(report, rows=[bad])
            self.configure(data)
            self.assertNotIn("opportunityReview", self.read())
        for change in ({"term": ""}, {"monthly": -1}, {"monthly": False}, {"position": 1},
                       {"url": "https://example.org/"}, {"depth": 99}, {"private": 1}):
            data["opportunityReview"] = dict(report, rows=[dict(row, **change)])
            self.configure(data)
            actual = self.read()
            self.assertIn("organic", actual)
            self.assertNotIn("opportunityReview", actual)
        for invalid in (dict(report, market="Elsewhere"), dict(report, day="2099-01-01"),
                        dict(report, rows=[row, row]), dict(report, volume=None),
                        {k: v for k, v in report.items() if k != "volume"}):
            data["opportunityReview"] = invalid
            self.configure(data)
            self.assertNotIn("opportunityReview", self.read())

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

    def test_reviewed_comparisons_filter_terms_and_survive_missing_search_access(self):
        first = review_fixture()
        second = {**review_fixture(), "day": "2023-02-02", "terms": [TERMS[1]]}
        no_match = {**review_fixture(), "day": "2023-02-03", "terms": ["another campaign phrase"]}
        self.configure({**PROJECT, "reviews": [first, second, no_match]})
        self.sites = []
        result = self.read()
        self.assertEqual(result["info"]["status"], "access-required")
        self.assertIsNone(result["baseline"])
        self.assertEqual(result["reviews"], [
            {**first, "terms": [TERMS[0]]},
            {**second, "terms": [TERMS[1]]}])
        self.assertNotIn("unreviewed idea", json.dumps(result["reviews"]))
        cached = sc.read(self.home, "approved_root", lambda _: self.fail("Unexpected provider call"),
                         protect, saved_only=True)
        self.assertEqual(cached["reviews"], result["reviews"])
        self.assertIsNone(cached["baseline"])
        self.configure({**PROJECT, "reviews": [no_match]})
        self.assertEqual(self.read()["reviews"], [])
        six = [{**review_fixture(), "day": f"2023-02-0{day}"} for day in range(1, 7)]
        self.configure({**PROJECT, "reviews": six})
        self.assertEqual(len(self.read()["reviews"]), 6)
        def failed(_alias):
            raise PermissionError()
        self.configure({**PROJECT, "reviews": [first, second]})
        disconnected = sc.read(self.home, "approved_root", failed, protect)
        self.assertEqual(disconnected["info"]["status"], "grant-required")
        self.assertEqual(len(disconnected["reviews"]), 2)

    def test_invalid_review_is_omitted_without_breaking_search_report(self):
        invalid = [
            [],
            [review_fixture()] * 7,
            [review_fixture(), {**review_fixture(), "shared": "A different description."}],
            [{**review_fixture(), "extra": "private"}],
            [{**review_fixture(), "ownUrl": "https://example.test/unreviewed/"}],
            [{**review_fixture(), "terms": [TERMS[0]] * 2}],
            [{**review_fixture(), "terms": [f"unreviewed {i}" for i in range(21)]}],
            [{**review_fixture(), "shared": "x" * 221}],
            [{**review_fixture(), "otherUrl": "http://research.example.org/page"}],
            [{**review_fixture(), "otherUrl": "https://research.example.org:443/page"}],
            [{**review_fixture(), "otherUrl": "https://research.example.org/page?view=one"}],
            [{**review_fixture(), "otherUrl": "https://research.example.org/page#section"}],
            [{**review_fixture(), "otherUrl": "https://research.example.org/a/../page"}],
            [{**review_fixture(), "otherUrl": "https://research.example.org/a/%2e%2e/page"}],
            [{**review_fixture(), "otherUrl": "https://user@research.example.org/page"}],
            [{**review_fixture(), "otherUrl": "https://127.0.0.1/page"}],
            [{**review_fixture(), "otherUrl": "https://service.internal/page"}],
        ]
        for candidate in invalid:
            self.configure({**PROJECT, "reviews": candidate})
            result = self.read()
            self.assertNotIn("reviews", result)
            self.assertIsNotNone(result["baseline"])

    def test_reviewed_organic_is_sanitized_and_independent_of_google_access(self):
        data = organic_project()
        self.configure(data)
        self.sites = [{"siteUrl": ORGANIC_SITE, "permissionLevel": "siteFullUser"},
                      {"siteUrl": "sc-domain:example.com", "permissionLevel": "siteRestrictedUser"}]
        result = self.read()
        organic = result["organic"]
        self.assertEqual(result["info"]["status"], "available")
        self.assertEqual(organic["source"], "serpclean")
        self.assertNotIn("account", json.dumps(result["info"]))
        row = organic["rows"][0]
        self.assertEqual(row["term"], TERMS[0])
        self.assertEqual(row["depth"], 20)
        self.assertEqual(row["history"][0]["source"], "serpclean")
        self.assertEqual(row["history"][1]["source"], "serpapi")
        self.assertEqual(row["history"][1]["depth"], 20)
        self.sites = []
        denied = self.read()
        self.assertEqual(denied["info"]["status"], "access-required")
        self.assertIsNone(denied["baseline"])
        self.assertIn("organic", denied)
        def failed(_alias):
            raise PermissionError()
        disconnected = sc.read(self.home, "approved_root", failed, protect)
        self.assertEqual(disconnected["info"]["status"], "grant-required")
        self.assertIn("organic", disconnected)

    def test_optional_refresh_update_is_sanitized_and_failure_keeps_initial(self):
        config = organic_project()
        config["refreshOrganic"] = True
        self.configure(config)
        self.sites = []  # Organic refresh is independent of Search Console permission.
        def latest(home, root, snapshot, info, terms, protect_fn, validate, allowed, *, saved_only):
            self.assertFalse(saved_only)
            self.assertTrue(allowed())
            updated = copy.deepcopy(snapshot)
            updated["update"] = {"state": "checking", "due": "2023-02-04"}
            return validate(updated, info, terms)
        with patch.dict(sys.modules, {"rank_refresh": SimpleNamespace(latest=latest)}):
            result = self.read()
        self.assertEqual(result["organic"]["update"], {"state": "checking", "due": "2023-02-04"})
        def failed(*_args, **kwargs):
            raise RuntimeError("private updater error")
        with patch.dict(sys.modules, {"rank_refresh": SimpleNamespace(latest=failed)}):
            fallback = self.read()
        self.assertNotIn("update", fallback["organic"])
        self.assertEqual(fallback["info"]["status"], "access-required")

    def test_serpapi_missing_and_serpclean_cross_check(self):
        data = organic_fixture()
        data["source"] = "serpapi"
        row = data["rows"][0]
        row.update(position=None, title="", second=None, depth=8)
        row["top"] = ["news.example.net", "docs.example.org", "archive.example.info",
                      "forum.example.co", "papers.example.edu"]
        result = sc.organic(data, {"site": ORGANIC_SITE}, {term.lower(): term for term in TERMS})
        self.assertIsNone(result["rows"][0]["position"])
        self.assertEqual(result["rows"][0]["title"], "")

        data = organic_fixture()
        row = data["rows"][0]
        row.pop("depth")  # Initial SerpClean snapshots default to depth 20.
        row["crossCheck"] = {"source": "serpapi", "day": data["day"], "depth": 8,
                             "position": None,
                             "top": ["news.example.net", "docs.example.org", "archive.example.info",
                                     "forum.example.co", "papers.example.edu"]}
        result = sc.organic(data, {"site": ORGANIC_SITE}, {term.lower(): term for term in TERMS})
        self.assertEqual(result["rows"][0]["depth"], 20)
        self.assertEqual(result["rows"][0]["crossCheck"]["source"], "serpapi")
        self.assertNotIn("crossCheck", organic_fixture()["rows"][0])
        self.assertEqual(result["rows"][0]["top"][1], "www.example.com")

    def test_duplicate_competitors_and_repeated_target_ranks(self):
        data = organic_fixture()
        row = data["rows"][0]
        row["second"] = 4
        row["top"] = ["news.example.net", "www.example.com", "news.example.net",
                      "example.com", "forum.example.co"]
        result = sc.organic(data, {"site": ORGANIC_SITE}, {term.lower(): term for term in TERMS})
        self.assertEqual(result["rows"][0]["second"], 4)
        self.assertEqual(result["rows"][0]["top"][0], result["rows"][0]["top"][2])

    def test_invalid_optional_organic_is_omitted_without_breaking_gsc(self):
        self.sites = [{"siteUrl": ORGANIC_SITE, "permissionLevel": "siteFullUser"}]
        invalid = []
        value = organic_fixture()
        value["site"] = "https://other.example.com/"
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["term"] = "Not reviewed"
        unreviewed = value
        value = organic_fixture()
        value["rows"].append(copy.deepcopy(value["rows"][0]))
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["position"] = 3  # Site still appears at position two.
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["top"][0] = "Private.Host"
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["depth"] = 1
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["second"] = 2
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["history"][1]["day"] = "2023-01-09"
        invalid.append(value)
        value = organic_fixture()
        del value["rows"][0]["history"][0]["position"]
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["history"][0]["depth"] = None
        invalid.append(value)
        value = organic_fixture()
        value["rows"][0]["crossCheck"] = {"source": "serpapi", "day": "2023-01-27", "depth": 8,
                                           "position": None, "top": value["rows"][0]["top"]}
        invalid.append(value)
        value = organic_fixture()
        value["privateNote"] = "do not return"
        invalid.append(value)
        for candidate in invalid:
            self.configure(organic_project(candidate))
            result = self.read()
            self.assertIsNone(result.get("organic"))
            self.assertIsNotNone(result["baseline"])
        self.configure(organic_project(unreviewed))
        result = self.read()
        self.assertEqual(result["organic"]["rows"], [])
        self.assertIsNotNone(result["baseline"])

    def test_public_hostname_checks_and_serpapi_null_constraints(self):
        for host in ("localhost", "printer.local", "host.test", "127.0.0.1", "10.0.0.2",
                     "Private.example.com", "bad..example.com", "-bad.example.com", "example.123"):
            self.assertFalse(sc.public_hostname(host), host)
        self.assertTrue(sc.public_hostname("www.example.com"))
        data = organic_fixture()
        data["source"] = "serpapi"
        row = data["rows"][0]
        row.update(position=None, title="", second=None, depth=8)
        row["top"] = ["news.example.net", "docs.example.org", "archive.example.info",
                      "forum.example.co", "papers.example.edu"]
        missing_rank = copy.deepcopy(data)
        del missing_rank["rows"][0]["depth"]
        with self.assertRaises(ValueError):
            sc.organic(missing_rank, {"site": ORGANIC_SITE}, {term.lower(): term for term in TERMS})
        wrong_title = copy.deepcopy(data)
        wrong_title["rows"][0]["title"] = "Unexpected result"
        with self.assertRaises(ValueError):
            sc.organic(wrong_title, {"site": ORGANIC_SITE}, {term.lower(): term for term in TERMS})
        visible_site = copy.deepcopy(data)
        visible_site["rows"][0]["top"][1] = "www.example.com"
        with self.assertRaises(ValueError):
            sc.organic(visible_site, {"site": ORGANIC_SITE}, {term.lower(): term for term in TERMS})


if __name__ == "__main__":
    unittest.main()
