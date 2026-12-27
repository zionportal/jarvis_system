"""Two owner-controlled read-only displays. Nothing in this broker goes to disk."""
import json
import re
import secrets
import threading
import time
from contextlib import contextmanager

ZONES = ('tv', 'tablet')
FRESH_SECONDS = 28
KINDS = {'radar', 'day', 'mail', 'email', 'contacts', 'calendar', 'cabinet',
         'campaign', 'research', 'study', 'income', 'audio'}
FIELDS = {
    'available': set(),
    'start': {'host', 'code'}, 'check': {'host'}, 'approve': {'host', 'verify'},
    'clear': {'host'}, 'stop': {'host'}, 'show': {'host', 'frame'}, 'page': {'host', 'delta'},
    'join': {'viewer', 'code'}, 'listen': {'viewer', 'after'}, 'leave': {'viewer'}
}
PATTERNS = {'viewer': r'[0-9a-f]{64}', 'host': r'[0-9a-f]{32}', 'code': r'[0-9]{8}', 'verify': r'[0-9]{4}'}


def text(value, size):
    return isinstance(value, str) and len(value) <= size and not re.search(r'[\x00-\x1f\x7f]', value)


def valid_frame(frame):
    if not isinstance(frame, dict) or set(frame) != {'kind', 'title', 'subtitle', 'sections'}:
        return False
    if (not isinstance(frame['kind'], str) or frame['kind'] not in KINDS or not text(frame['title'], 120)
            or not text(frame['subtitle'], 180) or not isinstance(frame['sections'], list)
            or not 1 <= len(frame['sections']) <= 10):
        return False
    for item in frame['sections']:
        if (not isinstance(item, dict) or set(item) - {'title', 'subtitle', 'lines'}
                or not text(item.get('title'), 120) or not text(item.get('subtitle', ''), 180)
                or not isinstance(item.get('lines'), list) or not 1 <= len(item['lines']) <= 12
                or not all(text(line, 600) for line in item['lines'])):
            return False
    data = json.dumps(frame, ensure_ascii=False, separators=(',', ':'))
    return len(data) <= 20000 and len(data.encode()) <= 40000


def _unique_object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError()
    return result


def parse(query):
    if not isinstance(query, str) or len(query) > 41000:
        raise ValueError()
    try:
        msg = json.loads(query, object_pairs_hook=_unique_object)
    except RecursionError as exc:
        raise ValueError() from exc
    if not isinstance(msg, dict) or not isinstance(msg.get('op'), str):
        raise ValueError()
    if msg['op'] == 'presence':
        hosts = msg.get('hosts')
        if (set(msg) != {'op', 'hosts'} or not isinstance(hosts, dict)
                or any(zone not in ZONES or not isinstance(host, str)
                       or not re.fullmatch(PATTERNS['host'], host) for zone, host in hosts.items())):
            raise ValueError()
        return msg
    if msg.get('zone') not in ZONES or msg['op'] not in FIELDS:
        raise ValueError()
    fields = FIELDS[msg['op']] | {'op', 'zone'}
    if msg['op'] == 'show' and type(msg.get('reviewed')) is bool:
        fields.add('reviewed')
    if set(msg) != fields:
        raise ValueError()
    for name, pattern in PATTERNS.items():
        if name in msg and (not isinstance(msg[name], str) or not re.fullmatch(pattern, msg[name])):
            raise ValueError()
    if 'after' in msg and (type(msg['after']) is not int or not 0 <= msg['after'] < 2 ** 31):
        raise ValueError()
    if 'delta' in msg and (type(msg['delta']) is not int or msg['delta'] not in (-1, 1)):
        raise ValueError()
    if 'frame' in msg and not valid_frame(msg['frame']):
        raise ValueError()
    return msg


def matrix(url):
    try:
        import qrcode
    except ImportError:
        return None  # Manual entry works during an adapter upgrade.
    qr = qrcode.QRCode(border=4)
    qr.add_data(url)
    return [''.join('1' if bit else '0' for bit in row) for row in qr.get_matrix()]


class Invitations:
    """Pair once, verify on the laptop, then deliver the last selected view only.

    Long polls use separate relay slots. A move needs a receipt from the receiver's
    next poll so a disconnected display cannot make the source window disappear.
    """
    def __init__(self, clock=time.monotonic, wait=16, ack=3):
        self.clock, self.wait, self.ack = clock, wait, ack
        self.rows = {}
        self.hints = {}
        self.tv_updating = False
        self.changed = threading.Condition()

    def tv_idle(self):
        with self.changed:
            return not self.tv_updating and "tv" not in self.rows and "tv" not in self.hints

    @contextmanager
    def reserve_tv_update(self):
        # Block only a new TV invitation during the final upload. Keep serving
        # tablet operations and never hold the broker lock for network I/O.
        with self.changed:
            reserved = self.tv_idle()
            if reserved:
                self.tv_updating = True
        try:
            yield reserved
        finally:
            if reserved:
                with self.changed:
                    self.tv_updating = False

    def _live(self, zone, row):
        now = self.clock()
        return (self.rows.get(zone) is row and row['end'] > now and
                (not row.get('active') or
                 (now - row['hostSeen'] < 45 and now - row['seen'] < 45)))

    def expire(self):
        with self.changed:
            for zone, end in list(self.hints.items()):
                if self.clock() >= end:
                    del self.hints[zone]
            for zone, row in list(self.rows.items()):
                if not self._live(zone, row):
                    del self.rows[zone]
                    self.changed.notify_all()

    def _presence(self, zone, host, now):
        # Observing a connection cannot keep either side alive or take it over.
        row = self.rows.get(zone)
        if not row or 'viewer' not in row:
            return 'available' if zone in self.hints else 'offline'
        fresh = now - row['seen'] < FRESH_SECONDS
        if not fresh and not row.get('active'):
            return 'offline'
        if not host or not secrets.compare_digest(row['host'], host):
            return 'elsewhere'
        if not row.get('active'):
            return 'waiting'
        return 'ready' if fresh and row['receipt'] >= 2 else 'quiet'

    def _listen(self, zone, row, after):
        if after > row['revision']:
            return {'state': 'closed'}
        # A receiver restarting from zero has blanked its display. Never replay
        # an acknowledged frame, even if a later page change is still in flight.
        if (after == 0 and row.get('active') and 'frame' in row
                and row['receipt'] >= row['frameRevision']):
            del row['frame'], row['frameRevision']
            row.update(page=0, reset=True, revision=row['revision'] + 1)
        row['seen'] = self.clock()
        row['receipt'] = max(row['receipt'], after)
        self.changed.notify_all()
        self.changed.wait_for(lambda: after != row['revision'] or not self._live(zone, row), self.wait)
        if not self._live(zone, row):
            return {'state': 'closed'}
        result = {'revision': row['revision']}
        if after == row['revision']:
            result['state'] = 'idle'
        elif not row.get('active'):
            result['state'] = 'waiting'
        elif row.get('frame'):
            result.update(state='show', frame=row['frame'], page=row['page'])
        else:
            result['state'] = 'ready' if row['revision'] == 2 else 'clear'
        return result

    def handle(self, query, origin):
        msg = parse(query)
        op = msg['op']
        with self.changed:
            self.expire()
            now = self.clock()
            if op == 'presence':
                return {'state': 'ok', **{zone: self._presence(zone, msg['hosts'].get(zone), now)
                                         for zone in ZONES}}
            zone = msg['zone']
            row = self.rows.get(zone)
            if op == 'available':
                # The web boundary filters network hints. They are never
                # membership, cannot reserve a slot and keep no session alive.
                if not row or 'viewer' not in row:
                    self.hints[zone] = now + 33
                return {'state': 'ok'}
            if op == 'start':
                if row or (zone == 'tv' and self.tv_updating):
                    return {'state': 'busy'}
                qr = matrix(origin + '/screen.html#' + msg['code']) if zone == 'tablet' else None
                self.rows[zone] = dict(end=now + 180, host=msg['host'], code=msg['code'],
                                       revision=1, receipt=0, hostSeen=now, page=0)
                return {'state': 'ok', 'qr': qr}
            if op == 'join':
                if not row or not secrets.compare_digest(row.get('code', ''), msg['code']):
                    return {'state': 'expired'}
                del row['code']
                self.hints.pop(zone, None)
                row.update(viewer=msg['viewer'], verify=f'{secrets.randbelow(10000):04d}', seen=now)
                return {'state': 'ok', 'verify': row['verify']}
            if 'viewer' in msg:
                if not row or not secrets.compare_digest(row.get('viewer', ''), msg['viewer']):
                    return {'state': 'closed'}
                if op == 'listen':
                    return self._listen(zone, row, msg['after'])
                del self.rows[zone]
                self.changed.notify_all()
                return {'state': 'closed'}
            if not row or not secrets.compare_digest(row['host'], msg['host']):
                return {'state': 'expired'}
            row['hostSeen'] = now
            if op == 'stop':
                del self.rows[zone]
                self.changed.notify_all()
                return {'state': 'ok'}
            if op == 'check':
                if row.get('active'):
                    return {'state': 'ok', 'connected': True, 'reset': row.get('reset', False)}
                return {'state': 'ok', 'verify': row.get('verify')}
            if op == 'approve':
                if not secrets.compare_digest(row.get('verify', ''), msg['verify']):
                    return {'state': 'unconfirmed'}
                del row['verify']
                row.update(active=True, end=now + 8 * 3600)
            elif not row.get('active'):
                return {'state': 'unconfirmed'}
            elif op == 'show' and row.get('reset') and not msg.get('reviewed'):
                # A periodic refresh or earlier permission must not put the
                # old view back while the host learns about a reconnection.
                return {'state': 'reset'}
            elif op == 'clear':
                row.pop('frame', None)
                row.pop('frameRevision', None)
                row['page'] = 0
            elif op == 'page':
                if not row.get('frame'):
                    return {'state': 'unavailable'}
                row['page'] = max(0, min(100, row['page'] + msg['delta']))
            else:
                row.update(frame=msg['frame'], frameRevision=row['revision'] + 1, page=0, reset=False)
            row['revision'] += 1
            revision = row['revision']
            self.changed.notify_all()
            if op in ('show', 'approve', 'page', 'clear'):
                self.changed.wait_for(lambda: row['receipt'] >= revision or not self._live(zone, row), self.ack)
                if row['receipt'] < revision or not self._live(zone, row) or row['revision'] != revision:
                    if row['revision'] == revision and self.rows.get(zone) is row:
                        del self.rows[zone]
                        self.changed.notify_all()
                    return {'state': 'offline'}
            return {'state': 'ok', 'revision': revision}
