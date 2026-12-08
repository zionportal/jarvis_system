"""Public discovery only. Never visit a returned URL or treat a snippet as an offer."""
from datetime import datetime, timezone
import re
from urllib.parse import urlsplit
from ddgs import DDGS
from ddgs.exceptions import DDGSException
from news_search import recent_news
from httpx import HTTPError
from urllib.parse import urlencode

CATEGORIES = {"flights":"airline flights official booking", "hotels":"hotels official reservations",
              "rentals":"vacation rental accommodation", "transit":"official public transit schedule",
              "local":"local businesses official website", "products":"retailer product",
              "government":"site:gov", "news":""}


def research(category: str, query: str) -> dict:
    if category not in CATEGORIES or not isinstance(query,str) or not 2 <= len(query.strip()) <= 200:
        raise ValueError("Choose a supported category and a short public search phrase.")
    if re.search(r"@|https?://|[\\/]|(?:api[_ -]?key|password|bearer|token)\b",query,re.I):
        raise ValueError("Use a public topic or city without private identifiers.")
    report=dict(provider="DuckDuckGo" if category!="news" else "Jarvis news search",items=[],
                retrieved_at=datetime.now(timezone.utc).isoformat(),status="unavailable",
                warnings=["Search listings are unverified. Confirm prices, fees, availability and opening hours at source."])
    report["manual_search_url"]="https://duckduckgo.com/?"+urlencode({"q":query+" "+CATEGORIES[category]})
    try:
        if category=="news":
            rows=[dict(title=t,href=u,body=b,source_date=s) for t,s,b,u in recent_news(query)]
        else:
            rows=DDGS(timeout=6).text(query+" "+CATEGORIES[category],backend="duckduckgo",max_results=5)
    except (DDGSException, HTTPError, OSError, RuntimeError, ValueError):
        return report
    seen=set()
    for row in rows:
        url=row.get("href","")
        try:
            link=urlsplit(url)
            if link.scheme!="https" or not link.hostname or link.username or url in seen:
                continue
        except ValueError:
            continue
        if category=="government" and not link.hostname.endswith(".gov"):
            continue
        if not row.get("title"):
            continue
        seen.add(url)
        report["items"].append(dict(title=row["title"][:240],url=url,source=link.hostname,
                                    summary=(row.get("body") or "")[:420],source_date=row.get("source_date")))
    report["status"]="discovery" if report["items"] else "empty"
    return report
