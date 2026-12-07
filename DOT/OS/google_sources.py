"""Google Search grounding for Ava's conversational voice tool."""
import asyncio
import os
from datetime import date
from urllib.parse import urlsplit

import httpx


def grounded_rows(candidate):
    metadata = candidate.get("groundingMetadata", {})
    chunks = metadata.get("groundingChunks", [])
    rows = {}
    for support in metadata.get("groundingSupports", []):
        claim = support.get("segment", {}).get("text", "").strip()
        if not claim:
            continue
        for index in support.get("groundingChunkIndices", []):
            if not isinstance(index, int) or not 0 <= index < len(chunks):
                continue
            web = chunks[index].get("web", {})
            url = web.get("uri", "")
            parts = urlsplit(url)
            if parts.scheme != "https" or not parts.hostname or parts.username:
                continue
            if url not in rows:
                if len(rows) == 3:
                    continue
                rows[url] = dict(url=url, source=web.get("title") or parts.hostname, title=claim, claims=[])
            if claim not in rows[url]["claims"]:
                rows[url]["claims"].append(claim)
    return list(rows.values())


async def google_sources(query):
    model = os.getenv("AVA_SEARCH_MODEL", "gemini-3.8-flash")
    body = {
        "tools": [{"google_search": {}}],
        "contents": [{"parts": [{"text": f"Today is {date.today().isoformat()}. Search Google for the following public question. Prefer official primary sources. Give two brief standalone factual sentences, each supported by a source. Distinguish completed games from games in progress. Question: {query[:500]}"}]}]
    }
    async with httpx.AsyncClient(timeout=35) as client:
        result = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            headers={"x-goog-api-key": os.environ["GOOGLE_API_KEY"]}, json=body)
        result.raise_for_status()
        candidates = result.json().get("candidates", [])
        rows = grounded_rows(candidates[0]) if candidates else []
        async def direct_link(row):
            if urlsplit(row["url"]).hostname == "vertexaisearch.cloud.google.com":
                try:
                    async with client.stream("GET", row["url"], timeout=5) as link:
                        target = link.headers.get("location", "")
                        dest = urlsplit(target)
                        if link.is_redirect and dest.scheme == "https" and dest.hostname and not dest.username:
                            row["url"] = target
                except httpx.HTTPError:
                    pass
        await asyncio.gather(*(direct_link(row) for row in rows))
    return rows
