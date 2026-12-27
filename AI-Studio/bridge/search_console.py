"""Read a fixed Search Console window for a locally reviewed Cabinet project."""
import datetime as dt
import hashlib
import ipaddress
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


def public_hostname(value):
    if (not isinstance(value, str) or not value or len(value) > 253
            or not value.isascii() or value != value.lower()):
        return False
    try:
        ipaddress.ip_address(value)
        return False
    except ValueError:
        pass
    labels = value.split(".")
    label = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\Z")
    if len(labels) < 2 or any(not label.fullmatch(part) for part in labels):
        return False
    suffix = labels[-1]
    if not (re.fullmatch(r"[a-z]{2,63}", suffix)
            or re.fullmatch(r"xn--[a-z0-9-]{2,59}", suffix)):
        return False
    reserved = ("localhost", "local", "internal", "invalid", "test", "example",
                "home", "lan", "onion", "arpa")
    if any(value == name or value.endswith("." + name) for name in reserved):
        return False
    return True


def canonical_host(value):
    return value.removeprefix("www.")


def checked_top(top, site_host, position, depth):
    check(isinstance(top, list) and len(top) == 5
          and all(public_hostname(name) for name in top))
    domains = [canonical_host(name) for name in top]
    matches = [i + 1 for i, name in enumerate(domains) if name == site_host]
    if position is None or position > 5:
        check(not matches)
    else:
        check(matches and matches[0] == position)
    return list(top)


def iso_day(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("Invalid organic date")
    parsed = dt.date.fromisoformat(value)
    check(parsed.isoformat() == value)
    return parsed


def checked_update(update):
    check(isinstance(update, dict) and set(update) - {"savedAt"} == {"state", "due"}
          and update.get("state") in {"current", "checking", "paused", "unavailable", "limited"})
    result = {"state": update["state"], "due": iso_day(update.get("due")).isoformat()}
    if "savedAt" in update:
        stamp = update["savedAt"]
        check(isinstance(stamp, str) and len(stamp) == 20 and
              dt.datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").strftime("%Y-%m-%dT%H:%M:%SZ") == stamp)
        result["savedAt"] = stamp
    return result


def public_review_url(value):
    check(isinstance(value, str) and 1 <= len(value) <= 512 and value.isascii()
          and value.isprintable() and not re.search(r"[%\\\s]", value))
    try:
        parsed = urlsplit(value)
        host = parsed.hostname
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Invalid reviewed comparison URL") from exc
    check(parsed.scheme == "https" and host and parsed.netloc == host and port is None
          and not parsed.username and not parsed.password and not parsed.query and not parsed.fragment
          and public_hostname(host))
    path = parsed.path or "/"
    segments = path.split("/")
    check(path.startswith("/") and not path.startswith("//")
          and not any(part in (".", "..") for part in segments)
          and not any(not part for part in segments[1:-1]))
    canonical = "https://" + host + path
    check(value == canonical)
    return canonical


def reviewed_comparisons(data, info, terms):
    """Return only private comparison notes tied to this project's reviewed pages and terms."""
    check(isinstance(data, list) and 1 <= len(data) <= 6)
    page_urls = {page["url"] for page in info["pages"]}
    seen = set()
    result = []
    required = {"day", "terms", "ownUrl", "otherUrl", "shared", "difference", "next"}
    for item in data:
        check(isinstance(item, dict) and set(item) in (required, required | {"otherName"}))
        day = iso_day(item.get("day")).isoformat()
        own_url = item.get("ownUrl")
        check(isinstance(own_url, str) and own_url in page_urls)
        other_url = public_review_url(item.get("otherUrl"))
        texts = {}
        if "otherName" in item:
            name = item["otherName"]
            check(isinstance(name, str) and name.isprintable() and 1 <= len(name) <= 80 and name.strip())
            texts["otherName"] = name.strip()
        for field in ("shared", "difference", "next"):
            value = item.get(field)
            check(isinstance(value, str) and 1 <= len(value) <= 220
                  and value.strip() and value.isprintable())
            texts[field] = value
        raw_terms = item.get("terms")
        check(isinstance(raw_terms, list) and 1 <= len(raw_terms) <= 20)
        raw_seen = set()
        matched = []
        for term in raw_terms:
            check(isinstance(term, str) and term.strip() == term and term.isprintable()
                  and 0 < len(term) <= 160)
            key = term.lower()
            check(key not in raw_seen)
            raw_seen.add(key)
            if key in terms:
                matched.append(terms[key])
        identity = (day, own_url, other_url, tuple(matched))
        check(identity not in seen)
        seen.add(identity)
        if matched:
            result.append({"day": day, "terms": matched, "ownUrl": own_url, "otherUrl": other_url,
                           **texts})
    return result


def organic(data, info, terms):
    """Validate and sanitize a locally reviewed organic rank snapshot."""
    check(isinstance(data, dict) and isinstance(info, dict) and isinstance(terms, dict))
    allowed = {"source", "market", "device", "day", "site", "rows"}
    check(set(data) == allowed or set(data) == allowed | {"update"})
    check(data.get("source") in ("serpclean", "serpapi"))
    check(isinstance(data.get("market"), str) and 1 <= len(data["market"]) <= 100
          and data["market"].strip() and data["market"].isprintable())
    check(data.get("device") == "desktop")
    day = iso_day(data.get("day"))
    site = data.get("site")
    check(site == info.get("site"))
    host = urlsplit(site).hostname
    check(public_hostname(host))
    site_host = canonical_host(host)
    rows = data.get("rows")
    check(isinstance(rows, list) and len(rows) <= min(50, len(terms)))
    seen = set()
    safe_rows = []
    for row in rows:
        check(isinstance(row, dict))
        row_allowed = {"term", "position", "title", "second", "top", "history"}
        optional = set()
        if "depth" in row:
            optional.add("depth")
        if "crossCheck" in row:
            optional.add("crossCheck")
        check(set(row) == row_allowed | optional)
        term = row.get("term")
        check(isinstance(term, str) and term.strip() == term and term.isprintable()
              and 0 < len(term) <= 160)
        key = term.lower()
        check(key not in seen)
        seen.add(key)
        position = row.get("position")
        title = row.get("title")
        second = row.get("second")
        if data["source"] == "serpclean" and "depth" not in row:
            depth = 20
        else:
            depth = row.get("depth")
        check(type(depth) is int and 5 <= depth <= 20)
        check(position is None or (type(position) is int and 1 <= position <= depth))
        check(second is None or (type(second) is int and position is not None
                                 and second > position and second <= depth))
        if position is None:
            check(data["source"] == "serpapi" and second is None and title == "")
        else:
            check(isinstance(title, str) and 1 <= len(title) <= 200
                  and title.strip() and title.isprintable())
        top = checked_top(row.get("top"), site_host, position, depth)
        if second is not None and second <= 5:
            later = [rank for rank in range(position + 1, 6)
                     if canonical_host(top[rank - 1]) == site_host]
            check(later and later[0] == second)
        elif position is not None and position <= 5:
            check(not any(canonical_host(name) == site_host for name in top[position:]))
        history = row.get("history")
        check(isinstance(history, list) and len(history) <= 7)
        safe_history = []
        previous = None
        for observation in history:
            check(isinstance(observation, dict))
            history_allowed = {"day", "position"}
            if "depth" in observation:
                history_allowed.add("depth")
            if "source" in observation:
                history_allowed.add("source")
            check({"day", "position"}.issubset(observation)
                  and set(observation) == history_allowed)
            observation_day = iso_day(observation.get("day"))
            source = observation.get("source", data["source"])
            check(source in ("serpclean", "serpapi"))
            check(previous is None or observation_day > previous)
            check(observation_day < day)
            previous = observation_day
            old_depth = observation.get("depth")
            if "depth" in observation:
                check(type(old_depth) is int and 5 <= old_depth <= 20)
            old_position = observation.get("position")
            check(old_position is None or (type(old_position) is int and 1 <= old_position <= 20
                                           and (old_depth is None or old_position <= old_depth)))
            safe = {"day": observation_day.isoformat(), "position": old_position, "source": source}
            if old_depth is not None:
                safe["depth"] = old_depth
            safe_history.append(safe)
        safe_row = {"term": terms.get(key, term), "position": position, "title": title,
                    "second": second, "top": top, "history": safe_history, "depth": depth}
        if "crossCheck" in row:
            cross = row["crossCheck"]
            check(data["source"] == "serpclean" and isinstance(cross, dict)
                  and set(cross) == {"source", "day", "depth", "position", "top"})
            check(cross["source"] == "serpapi")
            cross_day = iso_day(cross["day"])
            cross_depth = cross["depth"]
            cross_position = cross["position"]
            check(cross_day == day and type(cross_depth) is int and 5 <= cross_depth <= 20)
            check(cross_position is None or
                  (type(cross_position) is int and 1 <= cross_position <= cross_depth))
            cross_top = checked_top(cross["top"], site_host, cross_position, cross_depth)
            safe_row["crossCheck"] = {"source": "serpapi", "day": day.isoformat(),
                                       "depth": cross_depth, "position": cross_position,
                                       "top": cross_top}
        if key in terms:
            safe_rows.append(safe_row)
    result = {"source": data["source"], "market": data["market"], "device": "desktop",
              "day": day.isoformat(), "site": site, "rows": safe_rows}
    if "update" in data:
        result["update"] = checked_update(data["update"])
    check(len(json.dumps(result, ensure_ascii=True, separators=(",", ":")).encode("ascii")) <= 131072)
    return result


def opportunity_review(review, info, comparison):
    """Validate dated observations independently of the optional rank refresh."""
    check(isinstance(review, dict))
    fields = {"site", "source", "device", "day", "market", "rows"}
    check(set(review) - {"volume", "update"} == fields)
    if "update" in review:
        checked_update(review["update"])
    check(review["site"] == comparison["site"] == info["site"]
          and review["source"] == "serpapi" and review["device"] == "desktop"
          and review["market"] == comparison["market"]
          and re.fullmatch(r"[^,]+,[^,]+,\s*United States", review["market"])
          and iso_day(review["day"]) <= dt.date.today())
    check(len(json.dumps(review, separators=(",", ":")).encode()) <= 20_000)
    host = urlsplit(info["site"]).hostname
    check(public_hostname(host))
    if "volume" in review:
        volume = review["volume"]
        check(isinstance(volume, dict)
              and set(volume) == {"source", "provider", "market", "months", "checkedAt"}
              and volume["source"] == "google-ads" and volume["provider"] in ("keyword-planner", "itseo")
              and volume["market"] == review["market"] and volume["months"] == 12
              and iso_day(volume["checkedAt"]) <= dt.date.today())
    check(isinstance(review["rows"], list) and 1 <= len(review["rows"]) <= 10)
    seen, dates = set(), set()

    def measurement(row, parent=None):
        fields = {"term", "position", "depth", "url", "monthly", "top"}
        check(isinstance(row, dict) and set(row) - {"history"} in
              (fields, fields | ({"local"} if parent is None else set())))
        history = row.get("history", [])
        check(isinstance(history, list) and len(history) <= 1)
        for old in history:
            check(isinstance(old, dict) and set(old) == {"day", "position", "source", "depth"}
                  and old["source"] == "serpapi" and iso_day(old["day"]) < iso_day(review["day"])
                  and type(old["depth"]) is int and 5 <= old["depth"] <= 20
                  and (old["position"] is None or type(old["position"]) is int
                       and 1 <= old["position"] <= old["depth"]))
            dates.add(old["day"])
            check(len(dates) == 1)
        term, pos, depth, monthly = (row[k] for k in ("term", "position", "depth", "monthly"))
        check(isinstance(term, str) and 1 <= len(term) <= 160 and term.isprintable()
              and term == term.strip() and term.lower() not in seen)
        seen.add(term.lower())
        check(type(depth) is int and 5 <= depth <= 20)
        check(pos is None or (type(pos) is int and 1 <= pos <= depth))
        checked_top(row["top"], canonical_host(host), pos, depth)
        if pos is None:
            check(row["url"] == "")
        else:
            check(public_review_url(row["url"]).startswith(info["site"]))
        check(monthly is None or ("volume" in review and type(monthly) is int and 0 <= monthly < 2**53))
        if parent:
            city, state, _ = (s.strip() for s in review["market"].split(","))
            # The API also resolves the state abbreviation against its canonical list.
            suffix = r" +(?:in +)?" + re.escape(city) + r"[, ]+(?:" + re.escape(state) + r"|[a-z]\.? *[a-z]\.?)"
            check(re.fullmatch(re.escape(term) + suffix, parent, re.I))
        base = {k: row[k] for k in fields}
        if "local" in row:
            base["local"] = measurement(row["local"], term)
        return base

    base = {k: v for k, v in review.items() if k != "update"}
    base["rows"] = [measurement(row) for row in review["rows"]]
    check(len(json.dumps(base, separators=(",", ":")).encode()) <= 18_000)
    return review


def rank_results(home, root, data, info, terms, protect, background=None, *, saved_only=False):
    """Shared on-view and unattended rank reads. No Drive or Search Console calls."""
    output = {}
    def permitted():
        # A removed opt-in or edited project stops queued and in-flight batches.
        current = json.loads((home / "search-projects.json").read_bytes()).get(root)
        return current == data and (background is None or background(root, data))

    if "organic" in data:
        try:
            output["organic"] = organic(data["organic"], info, terms)
        except (ValueError, KeyError, TypeError, OverflowError, UnicodeError):
            pass
    if output.get("organic") is not None and data.get("refreshOrganic") is True:
        try:
            from rank_refresh import latest
            refreshed = latest(home, root, output["organic"], info, terms, protect, organic, permitted,
                               saved_only=saved_only)
            related = refreshed.pop("relatedSearches", None)
            output["organic"] = organic(refreshed, info, terms)
            if related and output["organic"]["source"] == "serpapi":
                output["relatedSearches"] = related
        except Exception:
            # A failed optional refresh must not discard a valid reviewed snapshot.
            pass
    if "opportunityReview" in data and "organic" in output:
        try:
            def review(value):
                return opportunity_review(value, info, output["organic"])
            sample = output["opportunityReview"] = review(data["opportunityReview"])
            if data.get("refreshOpportunities") is True:
                from rank_refresh import latest_opportunities
                refreshed = latest_opportunities(home, root, sample, terms, protect, review, permitted,
                                                 saved_only=saved_only)
                output["opportunityReview"] = review(refreshed)
        except Exception:
            # Keep the approved sample and the independent organic tracker.
            pass
    return output


def maintain_ranks(home, approved, protect):
    """Run only the existing local rank checks for explicitly enabled projects."""
    from rank_refresh import _save
    path = home / "search-projects.json"
    if not path.is_file():
        return
    checks = {}
    for root, data in json.loads(path.read_bytes()).items():
        if not isinstance(data, dict) or data.get("backgroundRanks") is not True:
            continue
        if data.get("refreshOrganic") is not True and data.get("refreshOpportunities") is not True:
            continue
        ref = hashlib.sha256(root.encode()).hexdigest()
        try:
            check(approved(root, data))
            info, terms = project(data)
            results = rank_results(home, root, data, info, terms, protect, approved)
            status = {}
            for flag, name in (("refreshOrganic", "organic"), ("refreshOpportunities", "opportunityReview")):
                if data.get(flag) is not True:
                    continue
                sample = results.get(name, {})
                count = sum(1 + int("local" in row) for row in sample.get("rows", []))
                status[name] = dict(sample.get("update", {"state": "unavailable"}),
                                    day=sample.get("day"), count=count)
            checks[ref] = status
        except Exception:
            # One invalid mapping cannot stop the other projects or reveal private data.
            checks[ref] = {"state": "blocked"}
    if checks:
        _save(home / "rank-status.dpapi", protect,
              dict(checkedAt=dt.datetime.now().astimezone().isoformat(timespec="seconds"),
                   projects=checks))


def read(home, root, provider, protect, *, saved_only=False):
    """The signed request provides only a Drive root. No remote site, terms or dates."""
    path = home / "search-projects.json"
    data = json.loads(path.read_bytes()).get(root) if path.is_file() else None
    if data is None:
        return {"baseline": None, "info": None}
    info, terms = project(data)
    info["status"] = "unavailable"
    output = {"baseline": None, "info": info}
    output.update(rank_results(home, root, data, info, terms, protect, saved_only=saved_only))
    # Comparisons are already in the reviewed project record. Opening a
    # saved campaign should match the same project opened from the Cabinet.
    if "reviews" in data:
        try:
            output["reviews"] = reviewed_comparisons(data["reviews"], info, terms)
        except (ValueError, KeyError, TypeError, OverflowError, UnicodeError):
            pass
    # A morning question may arrive before the independent refresh. Never
    # spend a search, call Search Console or open external files on its behalf.
    if saved_only:
        return output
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
