"""One bounded, anonymous RSS read for the owner's marketing Radar.

US Google Trends reports search interest. The other sources publish dated
reports and announcements. Radar makes no inference about platform rankings,
keyword volumes or sales. The caller handles persistence and refresh frequency.
"""
import re
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from http.client import HTTPException, HTTPSConnection
from time import monotonic
from urllib.parse import urlencode, urlsplit
from xml.etree import ElementTree


class SignalError(ValueError):
    """Safe to report without revealing the request, response or local state."""


# Fixed publisher endpoints and allowed article paths on the same host.
_FEEDS = {
    'trends': ('https://trends.google.com/trending/rss?geo=US', None,
               'Google Trends · US trending searches'),
    'pinterest': ('https://newsroom.pinterest.com/feed/news.xml', r'/en-us/news/',
                  'Pinterest Newsroom · Official report'),
    'google': ('https://blog.google/products-and-platforms/products/search/rss/',
               r'/products-and-platforms/products/(?:search|shopping)/', 'Google Search blog · Official report'),
    'bing': ('https://blogs.bing.com/search/feed/', r'/search/[0-9]{4}/[0-9]{1,2}/',
             'Bing Search blog · Official report'),
    'youtube': ('https://blog.youtube/rss/',
                r'/(?:culture-and-trends|creator-and-artist-stories|news-and-events|inside-youtube)/',
                'YouTube Insider · Official report'),
    'instagram': ('https://about.fb.com/news/category/technologies/instagram/feed/',
                  r'/news/[0-9]{4}/[0-9]{2}/', 'Meta Newsroom · Instagram coverage'),
    'amazon': ('https://www.aboutamazon.com/rss/feed.rss?category=retail', r'/news/retail/',
               'Amazon Retail · Shopping news, separate from Best Sellers rankings'),
}
_TRAFFIC = '{https://trends.google.com/trending/rss}approx_traffic'
_RETAIL = re.compile(r'\b(?:best[- ]?sellers?|best[- ]?selling|top[- ]selling|most (?:popular|sold|purchased)|'
                     r'trends?|deals?|gifts?|sellers?|sales?|prime day|black friday|cyber monday)\b', re.I)
_REPORT = re.compile(r'\b(?:trends?|trending|predicts|year in search|best[- ]?sell(?:ing|ers?))\b', re.I)
_MAX_BYTES = 512 * 1024
_TIMEOUT = 4


def _download(url):
    # HTTPSConnection verifies TLS, has no redirect handler and uses no ambient
    # cookie jar, netrc credentials or authenticated HTTP session.
    target = urlsplit(url)
    deadline = monotonic() + _TIMEOUT
    conn = HTTPSConnection(target.hostname, timeout=_TIMEOUT)
    try:
        conn.request('GET', url.removeprefix('https://' + target.netloc), headers={
            'User-Agent': 'StudioRadar/1.0 (public RSS reader)',
            'Accept': 'application/rss+xml, application/xml, text/xml',
        })
        remaining = deadline - monotonic()
        if remaining <= 0:
            raise TimeoutError
        conn.sock.settimeout(remaining)
        with conn.getresponse() as response:
            declared = response.getheader('Content-Length')
            if (response.status != 200 or response.headers.get_content_type() not in
                    ('application/rss+xml', 'application/xml', 'text/xml') or
                    response.getheader('Content-Encoding', 'identity').lower() != 'identity' or
                    (declared is not None and not 0 < int(declared) <= _MAX_BYTES)):
                raise SignalError('Public feed unavailable.')
            data = bytearray()
            while len(data) <= _MAX_BYTES:
                remaining = deadline - monotonic()
                if remaining <= 0:
                    raise TimeoutError
                if conn.sock is not None:
                    conn.sock.settimeout(remaining)
                chunk = response.read1(_MAX_BYTES + 1 - len(data))
                if not chunk:
                    if declared is not None and len(data) != int(declared):
                        raise SignalError('Incomplete public feed.')
                    return data
                data.extend(chunk)
            raise SignalError('Public feed exceeded its size limit.')
    finally:
        conn.close()


def _published(value):
    if not value or len(value) > 80:
        return None
    # RFC 5322 -0000 denotes UTC with an unknown originating zone. Pinterest
    # uses it, and parsedate_to_datetime returns a naive datetime for it.
    value = re.sub(r' -0000$', ' +0000', value.strip())
    try:
        date = parsedate_to_datetime(value)
        return date.astimezone(timezone.utc) if date.tzinfo else None
    except (TypeError, ValueError, OverflowError):
        return None


def _article(source, url):
    feed, prefix, _ = _FEEDS[source]
    if source == 'amazon':
        url = url.removesuffix('?utm_source=rss')
    # Match the whole string, excluding userinfo, ports, escaped slashes,
    # dot segments, third-party URLs, tracking data and redirect parameters.
    origin = 'https://' + urlsplit(feed).netloc
    if len(url) <= 1024 and re.fullmatch(re.escape(origin) + prefix + r'[A-Za-z0-9_-]+/?', url):
        return url
    return ''


def _parse(source, data, now):
    text = data.decode('utf-8-sig')
    if '\x00' in text or re.search(r'<!DOCTYPE|<!ENTITY', text, re.I):
        raise SignalError('Invalid public feed.')
    root = ElementTree.fromstring(text)
    channel = root.find('channel')
    trends = source == 'trends'
    feed, _, label = _FEEDS[source]
    if root.tag != 'rss' or channel is None or (trends and channel.findtext('link') != feed):
        raise SignalError('Unexpected public feed.')
    age = timedelta(hours=48) if trends else timedelta(days=120)
    rows = []
    for item in channel.findall('item')[:100]:
        date = _published(item.findtext('pubDate'))
        if not date or not now - age <= date <= now:
            continue
        field = item.find('title')
        if field is None or len(field):
            continue
        title = ' '.join((field.text or '').split())
        if (not title or not title.isprintable() or '<' in title or '>' in title
                or len(title.encode('utf-16-le')) > 400):
            continue
        detail = label
        if trends:
            # The original item link is the same RSS URL for every query.
            # Build a direct Explore link from the public query only.
            url = 'https://trends.google.com/trends/explore?' + urlencode({'geo': 'US', 'q': title})
            if len(url) > 1024:
                continue
            traffic = item.findtext(_TRAFFIC, '').strip()
            if re.fullmatch(r'[0-9]{1,9}(?:,[0-9]{3}){0,3}(?:\.[0-9])?[KMB]?\+?', traffic):
                detail += ' · Approximate traffic ' + traffic
        else:
            url = _article(source, item.findtext('link', ''))
            if not url or (source == 'amazon' and not _RETAIL.search(title)):
                continue
        rows.append(dict(title=title, url=url, detail=detail,
                         publishedAt=date.isoformat().replace('+00:00', 'Z')))

    # Keep dated forecasts and trend reports visible among product releases.
    # Preserve the publisher's order for equally recent search signals.
    rows.sort(key=lambda row: row['publishedAt'], reverse=True)
    if not trends:
        rows.sort(key=lambda row: not _REPORT.search(row['title']))
    unique = {}
    for row in rows:
        key = row['title'].casefold() if trends else row['url'].rstrip('/')
        unique.setdefault(key, row)
        if len(unique) == 10:
            break
    return list(unique.values())


def collect(source):
    """Return at most ten public items. An empty list means no eligible items."""
    if not isinstance(source, str) or source not in _FEEDS:
        raise SignalError('Unsupported public feed.')
    try:
        data = _download(_FEEDS[source][0])
        return _parse(source, data, datetime.now(timezone.utc))
    except SignalError:
        raise
    except (HTTPException, OSError, ValueError, ElementTree.ParseError, LookupError):
        raise SignalError('Public feed unavailable.') from None
