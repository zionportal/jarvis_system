"""Refresh approved city desktop results inside the existing Jupiter connector.

The browser cannot supply a query, site, location, credential, or force flag.
Use only the active free allowance. Never spend extra searches or publish a
partial comparison. The adapter is the sole process that owns the cache.
"""
import datetime as dt
import copy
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
# One allowance is shared by every project and both types of rank check.
_PROVIDER = threading.Lock()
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
    # A slow live query can be charged even on timeout. Allow one longer
    # request, with no automatic retries for an uncertain result.
    with build_opener(_NoRedirect()).open(url, timeout=85 if operation == 'search' else 32) as response:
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


def _observe(key, previous, term, day, allowed):
    if not allowed() or day != dt.date.today():
        raise PermissionError()
    payload = _get(key, 'search', engine='google', device='desktop',
                   google_domain='google.com', gl='us', hl='en',
                   location=previous['market'], q=term)
    row = rank_provider.parse(payload, term, previous['market'], previous['site'])
    observed = dt.datetime.strptime(payload['search_metadata']['created_at'],
                                    '%Y-%m-%d %H:%M:%S UTC').replace(tzinfo=dt.timezone.utc)
    age = (dt.datetime.now(dt.timezone.utc) - observed).total_seconds()
    if not -300 <= age <= 3900 or observed.astimezone().date() != day:
        raise ValueError('Unexpected observation period')
    return row, payload


def _collect(key, previous, day, allowed):
    rows, related = [], []
    # A complete independent baseline lets us compare like with like when
    # changing providers. Same-day disagreements are never a trend.
    matched = all('crossCheck' in r for r in previous['rows'])
    for last in previous['rows']:
        term = last['term']
        row, payload = _observe(key, previous, term, day, allowed)
        prior = last['crossCheck'] if matched else last
        row['history'] = (last['history'] + [dict(day=previous['day'], position=prior['position'],
                         depth=prior['depth'], source='serpapi' if matched else previous['source'])])[-7:]
        rows.append(row)
        queries = _related(payload, term)
        if queries:
            related.append(dict(term=term, queries=queries))
    return (dict(source='serpapi', site=previous['site'], market=previous['market'],
                 device='desktop', day=day.isoformat(), rows=rows), related)


def _phrases(review):
    for row in review['rows']:
        yield row
        if 'local' in row:
            yield row['local']


def _collect_pairs(key, previous, day, allowed):
    # Monthly estimates are independent measurements. Leave their original
    # values and date untouched when replacing the live Google positions.
    report = copy.deepcopy(previous)
    report['day'] = day.isoformat()
    for item in _phrases(report):
        row, payload = _observe(key, previous, item['term'], day, allowed)
        prior = dict(source='serpapi', day=previous['day'], position=item['position'], depth=item['depth'])
        pos = row['position']
        url = payload['organic_results'][pos - 1]['link'] if pos is not None else ''
        item.update(position=pos, url=url, depth=row['depth'], top=row['top'], history=[prior])
    return report, []


def _save(path, protect, data):
    encrypted = protect(json.dumps(data, separators=(',', ':')).encode())
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        tmp = Path(stream.name)
        stream.write(encrypted)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def _reserve(home, protect, account, count, day):
    """Bound consecutive project checks even when the account meter lags."""
    state = _allowance(account, count)
    if state != 'current':
        return state
    path = home / 'rank-budget.dpapi'
    renewal = account.get('plan_renewal_date')
    # Never store a provider response, account identifier or credential.
    period = dt.date.fromisoformat(renewal[:10]) if renewal else day
    remaining = account['plan_searches_left']
    if path.exists():
        ledger = json.loads(protect(path.read_bytes(), decrypt=True))
        if ledger['period'] == period.isoformat():
            remaining = min(remaining, ledger['remaining'])
    if remaining < count + RESERVE:
        return 'limited'
    _save(path, protect, dict(period=period.isoformat(), remaining=remaining - count))
    return state


def _cache_path(home, root, seed):
    signature = [root, seed['site'], seed['market'], seed['device'],
                 sorted(row['term'] for row in seed['rows'])]
    return home / ('organic-' + hashlib.sha256(json.dumps(signature).encode()).hexdigest() + '.dpapi')


def _refresh(path, prior, day, validate, protect, related, count, collect, allowed):
    # A failure before the first search can be rechecked the next day. Once a
    # batch starts, reserve its whole week durably, including across restarts.
    retry = day + dt.timedelta(days=1)
    state, report = 'unavailable', prior
    try:
        with _PROVIDER:
            if not allowed() or day != dt.date.today():
                raise PermissionError()
            key = _key()
            state = _reserve(path.parent, protect, _get(key, 'account'), count, day)
            if state == 'current':
                state, retry = 'unavailable', day + WEEK
                _save(path, protect, dict(report=prior, state=state, due=retry.isoformat(), related=related))
                batch, fresh = collect(key, prior, day, allowed)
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
                receipt = dict(report=report, state=state, due=retry.isoformat(), related=related)
                # Only a completed, validated batch has a save time. The maintenance
                # check itself can run often without new observations.
                if state == 'current':
                    receipt['savedAt'] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
                _save(path, protect, receipt)
            except Exception:
                pass
            _RUNNING.discard(path)


def latest(home, root, seed, info, terms, protect, organic, allowed=lambda: True, *, saved_only=False):
    """Return the last complete snapshot immediately, coalescing concurrent readers."""
    def validate(data):
        clean = organic(data, info, terms)
        if (clean['market'] != seed['market']
                or {r['term'] for r in clean['rows']} != {r['term'] for r in seed['rows']}):
            raise ValueError('Different comparison group')
        return clean

    count = len(seed['rows']) if len(terms) == len(seed['rows']) else 0
    return _latest(_cache_path(home, root, seed), seed, protect, validate, count, _collect, allowed, saved_only)


def latest_opportunities(home, root, seed, tracked, protect, review, allowed, *, saved_only=False):
    pairs = sorted((row['term'], row.get('local', {}).get('term', '')) for row in seed['rows'])
    scope = [root, seed['site'], seed['market'], seed['device'], pairs]
    path = home / ('opportunities-' + hashlib.sha256(json.dumps(scope).encode()).hexdigest() + '.dpapi')
    counts = {r['term']: r['monthly'] for r in _phrases(seed)}

    def validate(data):
        checked = review(data)
        if sorted((r['term'], r.get('local', {}).get('term', '')) for r in checked['rows']) != pairs:
            raise ValueError('Different comparison group')
        # A newer reviewed volume sheet must win over cached demand.
        result = copy.deepcopy(checked)
        result.pop('update', None)
        result.pop('volume', None)
        if 'volume' in seed:
            result['volume'] = seed['volume']
        for item in _phrases(result):
            item['monthly'] = counts[item['term']]
        return review(result)

    count = 0 if any(t.lower() in tracked for t in counts) else len(counts)
    return _latest(path, seed, protect, validate, count, _collect_pairs, allowed, saved_only)


def _latest(path, seed, protect, validate, count, collect, allowed, saved_only=False):
    today = dt.date.today()
    report, state, related, saved_at = seed, 'current', [], None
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
                    if saved_only and state == 'current':
                        saved_at = prior.get('savedAt')
                    if cached['source'] == 'serpapi' and isinstance(prior.get('related'), list):
                        related = prior['related']
            except Exception:
                # A broken ledger must not cause an unbudgeted batch.
                return dict(seed, update=dict(state='unavailable', due=due.isoformat()))
        if path in _RUNNING:
            state = 'checking'
        elif not 1 <= count <= MAX_TERMS or report['day'] > today.isoformat():
            state = 'paused'
        elif saved_only:
            # Preserve the actual due date and last result, even when overdue.
            pass
        elif today >= due and len(_RUNNING) >= 4:
            # Defer excess work to the next connector pass rather than
            # starting a thread per folder in a large Cabinet.
            state = 'paused'
        elif today >= due:
            _RUNNING.add(path)
            try:
                threading.Thread(target=_refresh, args=(path, report, today, validate, protect, related,
                                                       count, collect, allowed),
                                 name='studio-organic', daemon=True).start()
                state = 'checking'
            except RuntimeError:
                _RUNNING.discard(path)
                state = 'unavailable'
    result = dict(report, update=dict(state=state, due=due.isoformat()))
    if saved_at is not None:
        result['update']['savedAt'] = saved_at
    if related and len(json.dumps(related).encode()) <= 11000:
        result['relatedSearches'] = related
    return result
