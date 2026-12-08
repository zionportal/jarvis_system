"""Keyless structured discovery of recent news coverage."""
import re
from urllib.parse import urlsplit


def coverage(query, get):
    if not re.fullmatch(r"[\w][\w .,'-]{2,139}", query):
        raise ValueError("Use a short public news topic.")
    data = get("/api/v2/doc/doc", {"query":query, "mode":"artlist", "format":"json",
                                   "timespan":"1week", "sort":"datedesc", "maxrecords":12})
    articles = data["articles"]
    if not isinstance(articles, list):
        raise ValueError("Unexpected GDELT response.")
    items, seen = [], set()
    for record in articles[:12]:
        url = record.get("url") or ""
        link = urlsplit(url)
        title = record.get("title")
        if link.scheme != "https" or not link.hostname or link.username or not title or url in seen:
            continue
        seen.add(url)
        items.append(dict(title=title[:240], url=url, source=link.hostname,
                          indexed_at=record.get("seendate"), language=record.get("language"),
                          verification="Indexed headline; publisher claims unverified."))
    return items


PROVIDERS={"news.coverage":("Recent worldwide news headlines about a public topic; past week.",
          "https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/", "api.gdeltproject.org", 300, coverage)}
