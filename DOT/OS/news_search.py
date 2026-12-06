from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
import httpx
from ddgs import DDGS
from ddgs.exceptions import DDGSException


def cards(results):
    now = datetime.now(timezone.utc)
    dated = []
    for item in results:
        try:
            try:
                date = datetime.fromisoformat(item["date"].replace("Z", "+00:00"))
            except ValueError:
                date = parsedate_to_datetime(item["date"])
            link = urlsplit(item["url"])
            if link.scheme not in ("https", "http") or not link.hostname:
                continue
            if not now - timedelta(days=7) <= date <= now:
                continue
            title = item["title"].strip()[:240]
            if title:
                source = item.get("source") or link.hostname
                dated.append((date, [title, f"{source} · {date:%b %d, %Y}", (item.get("body") or "")[:420], item["url"]]))
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    rows = []
    for _, row in sorted(dated, key=lambda pair: pair[0], reverse=True):
        if all(row[0].casefold()!=old[0].casefold() and row[3]!=old[3] for old in rows):
            rows.append(row)
        if len(rows)==3:
            break
    return rows


def recent_news(query):
    from brain import public_news
    return public_news(query, _fetch_news)


def _fetch_news(query):
    query = " ".join(query.split())[:200]
    if not query:
        return []
    try:
        rows = cards(DDGS(timeout=5).news(query, backend="duckduckgo", timelimit="w", max_results=10))
        if rows:
            return rows
    except DDGSException:
        pass
    response = httpx.get("https://news.google.com/rss/search", params={"q":query+" when:7d","hl":"en-US","gl":"US","ceid":"US:en"}, timeout=8)
    response.raise_for_status()
    items = []
    for item in ET.fromstring(response.content).iterfind("./channel/item"):
        source = item.findtext("source") or ""
        items.append(dict(title=(item.findtext("title") or "").removesuffix(" - "+source), source=source,
                          date=item.findtext("pubDate"), url=item.findtext("link")))
    return cards(items)
