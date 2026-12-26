"""On-view refresh of an approved project's city desktop results on Jupiter.

The browser cannot supply a query, site, location, credential, or force flag.
Use only the active free allowance. Never spend extra searches or publish a
partial comparison. The adapter is the sole process that owns the cache.
"""
import datetime as dt
import hashlib
import json
import re
import tempfile
import threading
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, build_opener

import rank_provider

WEEK = dt.timedelta(days=7)
MAX_TERMS = 20
RESERVE = 50
_LOCK = threading.Lock()
_RUNNING = set()


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _key():
    # Read only this pre-existing DOT setting, never hydrate the process environment.
    path = Path.home() / 'OneDrive/Desktop/DOT/.env'
    with path.open(encoding='utf-8-sig') as source:
        keys = [line.split('=', 1)[1].strip().strip('"').strip("'") for line in source
                if re.match(r'^\s*SERPAPI_KEY\s*=', line)]
    if len(keys) == 1 and re.fullmatch(r'[A-Za-z0-9_-]{24,100}', keys[0]):
        return keys[0]
    raise PermissionError('Rank provider unavailable')


def _get(key, operation, **parameters):
    if operation not in ('account', 'search'):
        raise ValueError('Unsupported request')
    query = urlencode(dict(parameters, api_key=key))
    url = 'https://serpapi.com/' + operation + '.json?' + query
    with build_opener(_NoRedirect()).open(url, timeout=32) as response:
        data = response.read(2_000_001)
    if len(data) > 2_000_000:
        raise ValueError('Oversized response')
    return json.loads(data)


def _allowance(account, count):
    price = account.get('plan_monthly_price')
    plan = account.get('plan_name')
    if ('error' in account or type(price) not in (float, int) or price != 0
            or not isinstance(plan, str) or not re.fullmatch(r'free(?: plan)?', plan.strip(), re.I)):
        return 'paused'
    # Do not rely on extra credit balances, trials or a paid monthly plan.
    left = account.get('plan_searches_left')
    total = account.get('total_searches_left')
    limit = account.get('searches_per_month')
    if (not all(type(n) is int for n in (left, total, limit))
            or not count + RESERVE <= left <= limit or total < left):
        return 'limited'
    return 'current'


def _related(payload, term):
    """Reuse query text on this exact result page. No links or extra requests."""
    found = []
    items = payload.get('related_searches')
    if isinstance(items, list):
        for item in items[:12]:
            value = item.get('query') if isinstance(item, dict) else None
            if (not isinstance(value, str) or not 2 <= len(value) <= 100 or not value.isprintable()
                    or not value[0].isalnum() or any(not (c.isalnum() or c in " '&’.,?-") for c in value)
                    or re.search(r'(?:\d[ -]?){7}|\.[a-zA-Z]{2,}\b', value)):
                continue
            query = ' '.join(value.split())
            if query.casefold() != term.casefold() and query not in found:
                found.append(query)
            if len(found) == 3:
                break
    return found


def _collect(key, previous, day):
    rows, related = [], []
    for last in previous['rows']:
        term = last['term']
        payload = _get(key, 'search', engine='google', device='desktop',
                       google_domain='google.com', gl='us', hl='en',
                       location=previous['market'], q=term)
        row = rank_provider.parse(payload, term, previous['market'], previous['site'])
        observed = dt.datetime.strptime(payload['search_metadata']['created_at'],
                                        '%Y-%m-%d %H:%M:%S UTC').replace(tzinfo=dt.timezone.utc)
        age = (dt.datetime.now(dt.timezone.utc) - observed).total_seconds()
        if not -300 <= age <= 3900 or observed.astimezone().date() != day:
            raise ValueError('Unexpected observation period')
        row['history'] = (last['history'] + [dict(day=previous['day'], position=last['position'],
                                                depth=last['depth'], source=previous['source'])])[-7:]
        rows.append(row)
        queries = _related(payload, term)
        if queries:
            related.append(dict(term=term, queries=queries))
    return (dict(source='serpapi', site=previous['site'], market=previous['market'],
                 device='desktop', day=day.isoformat(), rows=rows), related)


def _save(path, protect, data):
    encrypted = protect(json.dumps(data, separators=(',', ':')).encode())
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        tmp = Path(stream.name)
        stream.write(encrypted)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def _cache_path(home, root, seed):
    signature = [root, seed['site'], seed['market'], seed['device'],
                 sorted(row['term'] for row in seed['rows'])]
    return home / ('organic-' + hashlib.sha256(json.dumps(signature).encode()).hexdigest() + '.dpapi')


def _refresh(path, prior, day, validate, protect, related):
    # A failure before the first search can be rechecked the next day. Once a
    # batch starts, reserve its whole week durably, including across restarts.
    retry = day + dt.timedelta(days=1)
    state, report = 'unavailable', prior
    try:
        key = _key()
        state = _allowance(_get(key, 'account'), len(prior['rows']))
        if state == 'current':
            state, retry = 'unavailable', day + WEEK
            _save(path, protect, dict(report=prior, state=state, due=retry.isoformat(), related=related))
            batch, fresh = _collect(key, prior, day)
            report = validate(batch)
            related = fresh
            state = 'current'
    except (PermissionError, FileNotFoundError):
        state = 'paused'
    except Exception:
        # HTTP errors can contain credentials, never let exceptions reach logs.
        state = 'unavailable'
    finally:
        with _LOCK:
            try:
                _save(path, protect, dict(report=report, state=state, due=retry.isoformat(), related=related))
            except Exception:
                pass
            _RUNNING.discard(path)


def latest(home, root, seed, info, terms, protect, organic):
    """Return the last complete snapshot immediately, coalescing concurrent readers."""
    def validate(data):
        clean = organic(data, info, terms)
        if (clean['market'] != seed['market']
                or {r['term'] for r in clean['rows']} != {r['term'] for r in seed['rows']}):
            raise ValueError('Different comparison group')
        return clean

    path = _cache_path(home, root, seed)
    today = dt.date.today()
    report, state, related = seed, 'current', []
    due = dt.date.fromisoformat(seed['day']) + WEEK
    with _LOCK:
        if path.exists():
            try:
                prior = json.loads(protect(path.read_bytes(), decrypt=True))
                cached = validate(prior['report'])
                if seed['day'] <= cached['day'] <= today.isoformat():
                    report = cached
                    due = max(dt.date.fromisoformat(prior['due']), dt.date.fromisoformat(report['day']) + WEEK)
                    state = prior['state']
                    if cached['source'] == 'serpapi' and isinstance(prior.get('related'), list):
                        related = prior['related']
            except Exception:
                # A broken ledger must not cause an unbudgeted batch.
                return dict(seed, update=dict(state='unavailable', due=due.isoformat()))
        if path in _RUNNING:
            state = 'checking'
        elif not 1 <= len(report['rows']) <= MAX_TERMS or len(report['rows']) != len(terms):
            state = 'paused'
        elif today >= due:
            _RUNNING.add(path)
            try:
                threading.Thread(target=_refresh, args=(path, report, today, validate, protect, related),
                                 name='studio-organic', daemon=True).start()
                state = 'checking'
            except RuntimeError:
                _RUNNING.discard(path)
                state = 'unavailable'
    result = dict(report, update=dict(state=state, due=due.isoformat()))
    if related and len(json.dumps(related).encode()) <= 11000:
        result['relatedSearches'] = related
    return result
