"""Validate a single ordinary Google organic page from a supplied provider payload.

No networking or persistence. Reject uncertain result depth or location rather
than converting an incomplete response into a rank observation.
"""
import ipaddress
import re
import unicodedata
from urllib.parse import urlsplit

_HOST_LABEL = re.compile(r'^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$')
_MARKET_PART = re.compile(r'^[A-Za-z][A-Za-z .\'-]*$')


def _require(condition):
    if not condition:
        raise ValueError('Invalid organic search response')


def _market(value):
    _require(isinstance(value, str) and len(value) <= 150)
    parts = [part.strip() for part in value.split(',')]
    _require(len(parts) == 3 and all(_MARKET_PART.fullmatch(part) for part in parts))
    _require(parts[2].casefold() == 'united states')
    return tuple(part.casefold() for part in parts)


def _host(url):
    _require(isinstance(url, str) and len(url) <= 8192 and not re.search(r'[\x00-\x20\x7f\\]', url))
    try:
        u = urlsplit(url)
        host = u.hostname
        port = u.port
    except (TypeError, ValueError):
        raise ValueError('Invalid organic search response') from None
    _require(u.scheme.lower() in ('http', 'https') and bool(host) and u.username is None and u.password is None
             and port in (None, 80, 443) and host.isascii() and len(host) <= 253 and not host.endswith('.'))
    host = host.lower()
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        raise ValueError('Invalid organic search response')
    labels = host.split('.')
    _require(len(labels) >= 2 and all(_HOST_LABEL.fullmatch(label) for label in labels)
             and re.fullmatch(r'[a-z]{2,63}', labels[-1]) is not None
             and not any(label in ('localhost', 'local', 'internal') for label in labels))
    if host.startswith('www.'):
        host = host[4:]
    _require('.' in host)
    return host


def _title(value):
    if value is None:
        return ''
    _require(isinstance(value, str) and len(value) <= 10000)
    # Discard controls (including bidi overrides), then collapse whitespace.
    text = ''.join(' ' if c.isspace() else c for c in value if not unicodedata.category(c).startswith('C') or c.isspace())
    # The browser and relay cap titles at 200 UTF-16 units.
    return ' '.join(text.split()).encode('utf-16-le')[:400].decode('utf-16-le', 'ignore').rstrip()


def parse(payload, term, market, site):
    _require(isinstance(payload, dict) and 'error' not in payload)
    _require(isinstance(term, str) and 0 < len(term) <= 160 and term == term.strip() and term.isprintable())
    market_key = _market(market)
    host = _host(site)
    metadata, params = payload.get('search_metadata'), payload.get('search_parameters')
    _require(isinstance(metadata, dict) and metadata.get('status') == 'Success' and isinstance(params, dict))
    _require(all(params.get(k) == v for k, v in {
        'engine': 'google', 'device': 'desktop', 'q': term,
        'google_domain': 'google.com', 'gl': 'us', 'hl': 'en'}.items()))
    _require(_market(params.get('location_used')) == market_key)
    results = payload.get('organic_results')
    _require(isinstance(results, list) and 5 <= len(results) <= 20)
    domains, matches = [], []
    for i, row in enumerate(results, 1):
        _require(isinstance(row, dict) and type(row.get('position')) is int and row['position'] == i)
        domain = _host(row.get('link'))
        domains.append(domain)
        title = _title(row.get('title'))
        if domain == host:
            matches.append((i, title))
    return dict(term=term, position=matches[0][0] if matches else None,
                title=matches[0][1] if matches else '',
                second=matches[1][0] if len(matches) > 1 else None,
                top=domains[:5], history=[], depth=len(domains))
