"""Read a fixed Search Console window for a locally reviewed Cabinet project."""
import datetime as dt
import hashlib
import json
import math
import re
import tempfile
import threading
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlsplit

SITES = "www.googleapis.com/webmasters/v3/sites"
READERS = {"siteOwner", "siteFullUser", "siteRestrictedUser"}
snapshot_lock = threading.Lock()


def check(condition):
    if not condition:
        raise ValueError("Invalid search baseline")


def project(data):
    site = data["site"]
    url = urlsplit(site)
    check(url.hostname and site == "https://" + url.hostname + "/"
          and re.fullmatch(r"[a-z0-9.-]{1,253}", url.hostname))
    start, end, checked = (dt.date.fromisoformat(data[k]) for k in ("start", "end", "checkedAt"))
    check((end - start).days == 27 and (checked - end).days >= 3 and checked <= dt.date.today())
    pages, matches = data["pages"], data["matches"]
    check(0 < len(matches) <= 50 and len(pages) <= 50)
    urls = set()
    for page in pages:
        link = page["url"]
        check(link.startswith(site) and link not in urls and len(link) <= 512
              and not re.search(r"[?#\\\s]", link))
        check(isinstance(page["marketMentioned"], bool))
        for field in ("title", "h1"):
            check(isinstance(page[field], str) and len(page[field]) <= 250)
        urls.add(link)
    terms = {}
    for item in matches:
        term = item["term"]
        check(isinstance(term, str) and 0 < len(term) <= 160 and term.strip() == term
              and term.isprintable() and term.lower() not in terms)
        check(item["url"] == "" or item["url"] in urls)
        terms[term.lower()] = term
    info = {k: data[k] for k in ("site", "checkedAt", "start", "end", "pages", "matches")}
    return info, terms


def query_body(info, terms):
    # Use literal alternatives, including for keywords containing punctuation.
    escaped = [re.sub(r"([\\.^$|?*+()\[\]{}])", r"\\\1", term) for term in terms]
    expression = "(?i)^(" + "|".join(escaped) + ")$"
    check(len(expression) <= 4096)
    return {"startDate": info["start"], "endDate": info["end"], "type": "web",
            "dimensions": ["query"], "aggregationType": "byProperty", "dataState": "final",
            "rowLimit": 250, "dimensionFilterGroups": [{"filters": [{
                "dimension": "query", "operator": "includingRegex", "expression": expression}]}]}


def metrics(result, terms):
    check(isinstance(result, dict) and "error" not in result
          and result.get("responseAggregationType") == "byProperty")
    items = result.get("rows", [])
    check(isinstance(items, list) and len(items) < 250)
    rows, seen = [], set()
    for item in items:
        keys = item["keys"]
        check(isinstance(keys, list) and len(keys) == 1 and isinstance(keys[0], str))
        key = keys[0].strip().lower()
        if key not in terms:
            continue
        check(key not in seen)
        seen.add(key)
        clicks, impressions, ctr, position = (item[n] for n in ("clicks", "impressions", "ctr", "position"))
        check(all(type(v) in (float, int) and math.isfinite(v) for v in (clicks, impressions, ctr, position)))
        check(0 <= clicks <= impressions and int(clicks) == clicks and int(impressions) == impressions)
        check(0 <= ctr <= 1 and abs(ctr - (clicks / impressions if impressions else 0)) < 0.00001)
        check(position >= 1 if impressions else position == 0)
        rows.append(dict(term=terms[key], clicks=int(clicks), impressions=int(impressions),
                         ctr=ctr, position=position))
    return rows


def snapshot(home, root, alias, info, terms, prop, get, protect):
    body = query_body(info, terms)
    descriptor = json.dumps([root, alias, prop, body], sort_keys=True).encode()
    path = home / ("search-" + hashlib.sha256(descriptor).hexdigest() + ".dpapi")
    with snapshot_lock:
        if path.is_file():
            result = json.loads(protect(path.read_bytes(), decrypt=True))
            return metrics(result, terms)
        result = get(SITES + "/" + quote(prop, safe="") + "/searchAnalytics/query", report=body)
        rows = metrics(result, terms)
        # Never freeze an empty or partial window. Keep only exact target rows.
        if rows and dt.date.today() >= dt.date.fromisoformat(info["end"]) + dt.timedelta(days=7):
            safe = {"responseAggregationType": "byProperty", "rows": [
                dict(keys=[r["term"]], clicks=r["clicks"], impressions=r["impressions"],
                     ctr=r["ctr"], position=r["position"]) for r in rows]}
            encrypted = protect(json.dumps(safe).encode())
            with tempfile.NamedTemporaryFile(dir=home, delete=False) as tmp:
                temp = Path(tmp.name)
                tmp.write(encrypted)
            try:
                temp.replace(path)
            finally:
                temp.unlink(missing_ok=True)
        return rows


def read(home, root, provider, protect):
    """The signed request provides only a Drive root. No remote site, terms or dates."""
    path = home / "search-projects.json"
    data = json.loads(path.read_bytes()).get(root) if path.is_file() else None
    if data is None:
        return {"baseline": None, "info": None}
    info, terms = project(data)
    info["status"] = "unavailable"
    output = {"baseline": None, "info": info}
    site, alias = info["site"], data["account"]
    domain = "sc-domain:" + urlsplit(site).hostname.removeprefix("www.")
    try:
        get = provider(alias)
        listing = get(SITES, fields="siteEntry(siteUrl,permissionLevel)")
        check(isinstance(listing, dict) and "error" not in listing)
        allowed = {entry["siteUrl"] for entry in listing.get("siteEntry", [])
                   if entry.get("permissionLevel") in READERS}
        prop = next((p for p in (domain, site) if p in allowed), None)
        if not prop:
            info["status"] = "access-required"
            return output
        rows = snapshot(home, root, alias, info, terms, prop, get, protect)
        output["baseline"] = dict(property=prop, source="search-console",
                                  start=info["start"], end=info["end"], rows=rows)
        info["status"] = "available"
    except (PermissionError, FileNotFoundError):
        info["status"] = "grant-required"
    except HTTPError as exc:
        if exc.code in (401, 403):
            info["status"] = "grant-required"
    except (OSError, ValueError, KeyError, TypeError):
        # Preserve the checked page suggestions. Never forward provider errors.
        pass
    return output
