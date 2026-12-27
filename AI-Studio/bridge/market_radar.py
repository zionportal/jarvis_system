"""Owner's marketing feed cache. The existing connector owns its lifecycle."""
import datetime as dt
import json
import re
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

import market_signals

# Hours between checks. X has a private review date, never a network lookup.
DEFAULTS = {'trends': 12, 'pinterest': 72, 'google': 72, 'bing': 168,
            'youtube': 48, 'instagram': 72, 'x': 72, 'amazon': 48}
HOURS = (6, 12, 24, 48, 72, 168, 336, 720)
DOMAINS = {'trends': ('trends.google.com',), 'pinterest': ('pinterest.com',),
           'google': ('google.com', 'blog.google'), 'bing': ('bing.com',),
           'youtube': ('youtube.com', 'youtu.be', 'blog.youtube'),
           'instagram': ('instagram.com', 'about.fb.com'),
           'x': ('x.com', 'twitter.com'), 'amazon': ('amazon.com', 'aboutamazon.com')}
COOLDOWN = 600


def stamp(value):
    return dt.datetime.fromtimestamp(value, dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def plain(text, limit, empty=False):
    return (isinstance(text, str) and (empty or text) and text == text.strip()
            and text.isprintable() and len(text.encode('utf-16-le')) <= 2 * limit
            and '<' not in text and '>' not in text)


def valid_link(source, value):
    # A manual reference is displayed as a link only. No submitted URL is fetched.
    if not plain(value, 512) or re.search(r'[\s\\]|[^\x21-\x7e]', value):
        return False
    target = urlsplit(value)
    return (target.scheme == 'https' and target.netloc == target.hostname
            and any(target.hostname == host or target.hostname == 'www.' + host
                    or target.hostname in ('trends.' + host, 'blogs.' + host, 'newsroom.' + host)
                    for host in DOMAINS[source])
            and not re.search(r'(?:key|token|password|secret|auth|signature|session|code)=', value, re.I))


def parse(query):
    if not isinstance(query, str) or len(query) > 3000:
        raise ValueError()
    body = json.loads(query)
    if not isinstance(body, dict):
        raise ValueError()
    op = body.get('op')
    if op == 'read' and len(body) == 1:
        return body
    source = body.get('id')
    if not isinstance(source, str) or source not in DEFAULTS:
        raise ValueError()
    if op == 'refresh' and set(body) == {'op', 'id'} and source != 'x':
        return body
    revision = body.get('revision')
    if type(revision) is not int or not 1 <= revision < 2**31:
        raise ValueError()
    fields = set(body) - {'op', 'id', 'revision'}
    if op == 'configure' and fields == {'hours', 'next', 'watchlist', 'enabled'}:
        watch = body['watchlist']
        if (type(body['enabled']) is bool and type(body['hours']) is int and body['hours'] in HOURS
                and (body['next'] is None or type(body['next']) is int)
                and isinstance(watch, list) and len(watch) <= 8 and all(plain(w, 40) for w in watch)
                and len({w.casefold() for w in watch}) == len(watch)):
            return body
    if (op == 'capture' and fields == {'title', 'detail', 'url'} and plain(body['title'], 150)
            and plain(body['detail'], 130, True) and valid_link(source, body['url'])):
        return body
    if op == 'review' and not fields and source == 'x':
        return body
    raise ValueError()


def initial(now):
    return {key: dict(hours=hours, enabled=True, next=now + (hours * 3600 if key == 'x' else 0),
                      watchlist=[], revision=1, last=None, attempt=None, failures=0, notes=[], feed=[])
            for key, hours in DEFAULTS.items()}


def project(source, row, now, pending):
    # Match locally. Even a private client name in the watchlist never leaves the relay.
    watch = row['watchlist']
    def hit(signal):
        return any(w.casefold() in signal['title'].casefold() for w in watch)
    visible = list(row['notes'])
    age = (2 if source == 'trends' else 120) * 86400
    visible.extend(s for s in row['feed'] if s['publishedAt'] >= stamp(now - age))
    visible.sort(key=lambda s: not hit(s))
    record = dict(id=source, hours=row['hours'], enabled=row['enabled'], revision=row['revision'],
                  watchlist=watch, lastCheck=stamp(row['last']) if row['last'] else None,
                  nextCheck=stamp(row['next']) if row['enabled'] else None, pending=pending,
                  failed=bool(row['failures']), matches=sum(map(hit, visible)), signals=[])
    # Preserve the transport's ordinary non-audio reply size even with multi-byte input.
    for signal in visible:
        candidate = dict(signal, match=hit(signal))
        record['signals'].append(candidate)
        if len(json.dumps(record, ensure_ascii=False).encode()) > 5500:
            record['signals'].pop()
            break
    return record


class Radar:
    """Use an atomic Windows-protected cache. A failed check preserves the previous result."""
    def __init__(self, home, protect, collect=market_signals.collect, clock=time.time):
        self.path = Path(home) / 'market-radar.dpapi'
        self.protect, self.collect, self.clock = protect, collect, clock
        self.lock = threading.RLock()
        self.pending = set()
        self.attempted = {}
        self.workers = ThreadPoolExecutor(max_workers=3, thread_name_prefix='studio-radar')
        self.rows = None

    def load(self, *, opened=False):
        if self.rows is not None:
            return self.rows
        if self.path.is_file():
            data = json.loads(self.protect(self.path.read_bytes(), decrypt=True))
            if data['version'] != 1 or set(data['sources']) != set(DEFAULTS):
                raise ValueError()
            self.rows = data['sources']
        elif opened:
            self.store(initial(int(self.clock())))
        return self.rows

    def store(self, rows):
        protected = self.protect(json.dumps({'version': 1, 'sources': rows}, ensure_ascii=False).encode())
        with tempfile.NamedTemporaryFile(dir=self.path.parent, delete=False) as output:
            scratch = Path(output.name)
            output.write(protected)
        try:
            scratch.replace(self.path)
        finally:
            scratch.unlink(missing_ok=True)
        self.rows = rows

    def fetch(self, key):
        try:
            with self.lock:
                if not self.rows[key]['enabled']:
                    return
            try:
                results = self.collect(key)
            except Exception:
                results = None
            with self.lock:
                now = int(self.clock())
                row = self.rows[key]
                if not row['enabled']:
                    return
                # Keep any configuration changes made while waiting on a publisher.
                next_time = now + row['hours'] * 3600
                if results is None:
                    retry = min(row['failures'] + 1, 6)
                    next_time = min(next_time, now + 900 * 2**(retry - 1))
                    update = dict(failures=retry)
                else:
                    # A first snapshot establishes a baseline. Compare only with the last
                    # successful list, keeping retries from inventing new arrivals.
                    previous = {r['url'] for r in row['feed']}
                    feed = [dict(r, fresh=row['last'] is not None and r['url'] not in previous)
                            for r in results]
                    update = dict(last=now, failures=0, feed=feed)
                self.store({**self.rows, key: dict(row, attempt=now, next=next_time, **update)})
        finally:
            with self.lock:
                self.pending.discard(key)

    def maintain(self, force=None):
        with self.lock:
            if not self.load():
                return
            now = int(self.clock())
            for key, row in self.rows.items():
                last_attempt = max(self.attempted.get(key, 0), row['attempt'] or 0)
                if (key == 'x' or not row['enabled'] or key in self.pending
                        or (row['next'] > now and key != force)
                        or (last_attempt and now - last_attempt < COOLDOWN)):
                    continue
                self.attempted[key] = now
                self.pending.add(key)
                try:
                    self.workers.submit(self.fetch, key)
                except RuntimeError:
                    self.pending.discard(key)

    def handle(self, query):
        body = parse(query)
        op, key = body['op'], body.get('id')
        with self.lock:
            now = int(self.clock())
            rows = self.load(opened=True)
            notice = ''
            if op not in ('read', 'refresh'):
                row = rows[key]
                if row['revision'] != body['revision'] or key in self.pending:
                    return {'conflict': True}
                if op == 'configure':
                    due = body['next']
                    if due is not None and not now < due <= now + 366 * 86400:
                        raise ValueError()
                    change = dict(hours=body['hours'], watchlist=body['watchlist'], enabled=body['enabled'],
                                  next=due if due is not None else now + body['hours'] * 3600)
                else:
                    change = {}
                    if key == 'x':
                        change.update(last=now, next=now + row['hours'] * 3600)
                    if op == 'capture':
                        item = dict(title=body['title'], detail=body['detail'], url=body['url'],
                                    publishedAt=stamp(now), manual=True)
                        change['notes'] = [item] + [n for n in row['notes']
                                                  if (n['url'], n['title']) != (item['url'], item['title'])][:9]
                self.store({**rows, key: dict(row, revision=row['revision'] + 1, **change)})
                notice = 'saved'
            self.maintain(key if op == 'refresh' else None)
            if op == 'refresh' and key not in self.pending:
                notice = 'recent' if rows[key]['enabled'] else 'paused'
            return dict(notice=notice, sources=[project(k, self.rows[k], now, k in self.pending) for k in DEFAULTS])
