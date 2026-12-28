"""Read-only displays. Only explicitly remembered fingerprints can survive restart."""
import json
import os
import re
import secrets
import tempfile
import threading
import time
from contextlib import contextmanager
from pathlib import Path

ZONES = ('tv', 'tablet')
FRESH_SECONDS = 28
EVENTS_COMMANDS = ('status', 'preview')
DESK_VIEWS = ('events-focus', 'events-timeline', 'events-stack', 'events-columns', 'campaign')
ROY_COMMANDS = ('status', 'expand', 'tablet-status', 'expand-tablet')
ROY_FAILURES = ('partial', 'declined', 'interrupted', 'board-timeout', 'project-unavailable',
                'desk-changed', 'displays-changed', 'report-pending', 'board-hidden', 'board-unsaved',
                'board-panels', 'board-label', 'board-market', 'board-tracker', 'board-keyword',
                'board-plan', 'board-frame')
MAX_TRUST = 180 * 86400
WORDS = ("Amber Apple Birch Blue Brook Cedar Clay Cloud Coral Cove Dawn Delta Dune Eagle Elm Fern "
         "Finch Fog Forest Fox Frost Gold Grove Hazel Hill Iris Jade Lake Leaf Lime Maple Meadow "
         "Mint Mist Moon Moss Oak Ocean Olive Onyx Orchid Owl Palm Peach Pearl Pine Plum Pond "
         "Rain Reed River Rose Sage Sand Sea Sky Snow Solar Star Stone Sun Tide Wave Willow").split()
KINDS = {'radar', 'day', 'mail', 'email', 'contacts', 'calendar', 'cabinet',
         'campaign', 'research', 'study', 'income', 'audio'}
FIELDS = {
    'available': set(),
    'hello': {'device', 'viewer', 'until', 'temporary'},
    'remember': {'host', 'owner', 'tag'}, 'resume': {'host', 'owner', 'tag'}, 'forget': {'owner'},
    'start': {'host', 'code'}, 'check': {'host'}, 'approve': {'host', 'verify'},
    'clear': {'host'}, 'stop': {'host'}, 'show': {'host', 'frame'}, 'page': {'host', 'delta'},
    'join': {'viewer', 'code'}, 'listen': {'viewer', 'after'}, 'leave': {'viewer'}
}
PATTERNS = {'viewer': r'[0-9a-f]{64}', 'host': r'[0-9a-f]{32}', 'code': r'[0-9]{8}', 'verify': r'[0-9]{4}',
            'device': r'[0-9a-f]{64}', 'owner': r'[0-9a-f]{64}', 'tag': r'[0-9a-f]{32}'}


def text(value, size):
    # Use the same UTF-16 units as the JS relay and reader, including emoji.
    return (isinstance(value, str) and len(value) <= size and
            not re.search(r'[\x00-\x1f\x7f\ud800-\udfff]', value) and len(value.encode('utf-16-le')) <= 2 * size)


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
    return len(data.encode('utf-16-le')) <= 40000 and len(data.encode()) <= 40000


def projection(query):
    """The signed local console only. Never route these commands through parse()."""
    if not isinstance(query, str) or len(query) > 41000:
        raise ValueError()
    msg = json.loads(query, object_pairs_hook=_unique_object)
    if not isinstance(msg, dict) or msg.get('op') not in ('status', 'identify', 'show', 'clear'):
        raise ValueError()
    if msg['op'] == 'show':
        if set(msg) != {'op', 'frame'} or not valid_frame(msg['frame']):
            raise ValueError()
    elif set(msg) != {'op'}:
        raise ValueError()
    return msg


def review_geometry(values, tv=False):
    """Fixed integers only. CSS pixels in the visible synthetic Events review."""
    if (not isinstance(values, list) or not 2 <= len(values) <= 17 or
            any(type(n) is not int for n in values) or
            not 0 <= values[0] < 4 or values[1] not in (0, 1)):
        return False
    if tv:
        return len(values) == 2
    if len(values) != 5 + 4 * (2, 1, 3, 3)[values[0]]:
        return False
    w, h, left = values[2:5]
    if not (0 < w <= 8192 and 0 < h <= 8192 and 0 <= left <= 24000):
        return False
    for n in range(5, len(values), 4):
        x, y, width, height = values[n:n + 4]
        if not (0 <= x < x + width <= w + 1 and 0 <= y < y + height <= h + 1):
            return False
    return True


def review_clock(reference, now):
    # The UTC second anchors displays with aligned clocks. The elapsed value
    # also works when a device wall clock is wrong or in a different zone.
    epoch, tick = reference
    return [epoch, max(0, min(330000, round((now - tick) * 1000)))]


def events_sample_v1():
    """One fixed Events design. No desktop data or operator-supplied fields."""
    return dict(kind='calendar', title='Events', subtitle='Sample data · Design review', sections=[
        dict(title='2:30 PM', subtitle='30 min', lines=['Content planning']),
        dict(title='3:45 PM', subtitle='45 min', lines=['Review the campaign']),
        dict(title='5:00 PM', subtitle='30 min', lines=['Record the podcast'])])


def _unique_object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError()
    return result


class TrustStore:
    """One protected file, at most one owner/device binding per zone."""
    def __init__(self, home, protect):
        self.path = home / "screen-trust.dpapi"
        self.protect = protect

    def _check(self):
        if self.path.is_symlink() or self.path.resolve() != self.path.absolute():
            raise ValueError()

    def load(self, now):
        self._check()
        if not self.path.exists():
            return {}
        if not self.path.is_file():
            raise ValueError()
        with self.path.open('rb') as stream:
            sealed = stream.read(4097)
        if not 0 < len(sealed) <= 4096:
            raise ValueError()
        raw = self.protect(sealed, decrypt=True)
        if not isinstance(raw, bytes) or raw == sealed or len(raw) > 1024:
            raise ValueError()
        saved = json.loads(raw, object_pairs_hook=_unique_object)
        if not isinstance(saved, dict) or set(saved) - set(ZONES):
            raise ValueError()
        for entry in saved.values():
            if (not isinstance(entry, dict) or set(entry) != {'owner', 'device', 'until'}
                    or type(entry['until']) is not int or not 0 < entry['until'] <= now + MAX_TRUST
                    or any(not isinstance(entry[k], str) or not re.fullmatch(PATTERNS[k], entry[k])
                           for k in ('owner', 'device'))):
                raise ValueError()
        return {zone: entry for zone, entry in saved.items() if now < entry['until']}

    def save(self, saved):
        self._check()
        raw = json.dumps(saved, separators=(',', ':')).encode()
        sealed = self.protect(raw)
        if not isinstance(sealed, bytes) or sealed == raw or not 0 < len(sealed) <= 4096:
            raise ValueError()
        stream = tempfile.NamedTemporaryFile(dir=self.path.parent, delete=False)
        temp = Path(stream.name)
        try:
            with stream:
                stream.write(sealed)
                stream.flush()
                os.fsync(stream.fileno())
            temp.replace(self.path)
        finally:
            temp.unlink(missing_ok=True)


def parse(query):
    if not isinstance(query, str) or len(query) > 41000:
        raise ValueError()
    try:
        msg = json.loads(query, object_pairs_hook=_unique_object)
    except RecursionError as exc:
        raise ValueError() from exc
    if not isinstance(msg, dict) or not isinstance(msg.get('op'), str):
        raise ValueError()
    for name, pattern in PATTERNS.items():
        if name in msg and (not isinstance(msg[name], str) or not re.fullmatch(pattern, msg[name])):
            raise ValueError()
    if msg['op'] == 'presence':
        hosts = msg.get('hosts')
        if (not isinstance(hosts, dict) or set(msg) - {'op', 'hosts', 'owner', 'desk', 'receipt', 'events', 'view', 'geometry'}
                or any(zone not in ZONES or not isinstance(host, str)
                       or not re.fullmatch(PATTERNS['host'], host) for zone, host in hosts.items())):
            raise ValueError()
        if 'desk' in msg and ('owner' not in msg or 'tablet' not in hosts
                              or msg['desk'] not in ('ready', 'busy')):
            raise ValueError()
        if 'geometry' in msg and (not review_geometry(msg['geometry']) or
                                  msg.get('view') != DESK_VIEWS[msg['geometry'][0]]):
            raise ValueError()
        if 'view' in msg and (msg.get('desk') != 'busy' or 'receipt' in msg or
                              'events' in msg or msg['view'] not in DESK_VIEWS):
            raise ValueError()
        if 'events' in msg:
            event = msg['events']
            if (set(hosts) != set(ZONES) or 'receipt' in msg or not isinstance(event, str)
                    or not ((msg.get('desk') == 'ready' and event == 'ready')
                            or (msg.get('desk') == 'busy' and re.fullmatch(PATTERNS['tag'], event)))):
                raise ValueError()
        if 'receipt' in msg:
            receipt = msg['receipt']
            if (msg.get('desk') != 'busy' or not isinstance(receipt, dict)
                    or set(receipt) != {'id', 'state'} or not isinstance(receipt['id'], str)
                    or not re.fullmatch(PATTERNS['tag'], receipt['id'])
                    or receipt['state'] not in ('opened', *ROY_FAILURES)):
                raise ValueError()
        return msg
    if msg.get('zone') not in ZONES or msg['op'] not in FIELDS:
        raise ValueError()
    fields = FIELDS[msg['op']] | {'op', 'zone'}
    if msg['op'] == 'listen' and 'geometry' in msg:
        if not review_geometry(msg['geometry'], msg['zone'] == 'tv'):
            raise ValueError()
        fields.add('geometry')
    if msg['op'] == 'show' and type(msg.get('reviewed')) is bool:
        fields.add('reviewed')
    if set(msg) != fields:
        raise ValueError()
    if msg['op'] == 'hello' and (type(msg['temporary']) is not bool or type(msg['until']) is not int
                                  or not 0 < msg['until'] < 2 ** 53):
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
    def __init__(self, clock=time.monotonic, wait=16, ack=3, *, trust=None, wall=time.time):
        self.clock, self.wait, self.ack = clock, wait, ack
        self.trust, self.wall = trust, wall
        self.saved = None if trust is not None else {}
        self.blocked = set()
        self.offers = {}
        self.rows = {}
        self.hints = {}
        self.tv_updating = False
        self.desk = None
        self.events_report = None
        self.desk_view = None
        self.resume_after = self.clock()
        self.changed = threading.Condition()

    def tv_idle(self):
        with self.changed:
            return not self.tv_updating and not any("tv" in s for s in (self.rows, self.hints, self.offers))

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
                ('until' not in row or self.wall() < row['until']) and
                ('ackBy' not in row or row['receipt'] >= 2 or now < row['ackBy']) and
                (not row.get('active') or
                 (now - row['seen'] < 45 and
                  (not row['host'] or now - row['hostSeen'] < 45))))

    def expire(self):
        with self.changed:
            now, wall = self.clock(), self.wall()
            for zone, saved in list((self.saved or {}).items()):
                if wall >= saved['until']:
                    del self.saved[zone]
                    self.blocked.discard(zone)
            for zone, offer in list(self.offers.items()):
                if now >= min(offer['end'], offer['seen'] + 40) or wall >= offer['until']:
                    del self.offers[zone]
            for zone, end in list(self.hints.items()):
                if now >= end:
                    del self.hints[zone]
            for zone, row in list(self.rows.items()):
                if not self._live(zone, row):
                    del self.rows[zone]
                    self.changed.notify_all()
                elif 'projectUntil' in row and now >= row['projectUntil']:
                    self._blank(row)
                    self.changed.notify_all()
            if self.desk and (now - self.desk['seen'] >= FRESH_SECONDS or
                              not self._desk_states(self.desk['owner'], self.desk['hosts'])):
                self.desk = None
            if self.desk and self.desk.get('preview') and now >= self.desk['preview']['until']:
                self.desk['preview']['state'] = 'expired'
            if self.events_report and now >= self.events_report['until']:
                self.events_report.pop('links', None)  # Retain only the expired result, never stale handles.
            if self.desk_view:
                owner, hosts, seen, _, _ = self.desk_view
                if now - seen >= FRESH_SECONDS or not self._current_hosts(owner, hosts):
                    self.desk_view = None

    def _store(self, saved):
        try:
            if self.trust is not None:
                self.trust.save(saved)
        except Exception:
            return False
        self.saved = saved
        return True

    def _home(self, zone, owner):
        saved = (self.saved or {}).get(zone)
        mine = bool(saved and saved['owner'] == owner)
        out = {'saved': mine}
        row = self.rows.get(zone)
        if mine and row and not row['host'] and self._projection_state(zone) == 'ready':
            # Attach once to the same acknowledged, empty reader. Never give
            # a host token to the receiver or hand over a projection.
            now = self.clock()
            if now < self.resume_after:
                return out
            if now >= row.get('tagUntil', -1):
                row.update(tag=secrets.token_hex(16), tagUntil=now + 180)
            out['tag'] = row['tag']
            return out
        offer = self.offers.get(zone)
        if offer and not saved and zone not in self.blocked:
            out['tag'] = offer['tag']
            out['phrase'] = offer['phrase']
            if offer['temporary']:
                out['temporary'] = True
        return out

    def _hello(self, msg, zone, row, now):
        wall = self.wall()
        device, temporary = msg['device'], msg['temporary']
        manual = {'state': 'manual'}
        if not wall < msg['until'] <= wall + MAX_TRUST:
            return manual
        if row:
            # Only the next matching hello may fill a pending owner claim.
            # The API supplies a new viewer every time, never recycle one.
            if (row.get('device') != device or row.get('active') or row['temporary'] != temporary
                    or now - row['hostSeen'] >= 45):
                return manual
            row.update(viewer=msg['viewer'], active=True, seen=now, end=now + 8 * 3600,
                       revision=2, reset=True, ackBy=now + 45, until=min(row['until'], msg['until']))
            self.changed.notify_all()
            return {'state': 'connect'}
        saved, offer = (self.saved or {}).get(zone), self.offers.get(zone)
        if (self.saved is None or zone in self.blocked or (zone == 'tv' and self.tv_updating)
                or (saved and (saved['device'] != device or temporary))
                or (offer and (offer['device'] != device or offer['temporary'] != temporary))):
            self.hints[zone] = now + 40
            return manual
        if saved:
            # Home authenticates its own reader to Jupiter. An empty host
            # cannot match a desktop request (all host IDs have 32 digits).
            self.offers.pop(zone, None)
            self.hints.pop(zone, None)
            self.rows[zone] = dict(owner=saved['owner'], device=device, temporary=False,
                                   until=min(saved['until'], msg['until']), viewer=msg['viewer'],
                                   host='', active=True, seen=now, end=now + 8 * 3600,
                                   revision=2, receipt=0, reset=True, ackBy=now + 45, page=0)
            return {'state': 'connect'}
        if not offer:
            offer = self.offers[zone] = dict(device=device, temporary=temporary, tag=secrets.token_hex(16),
                                             until=msg['until'], end=now + 180)
            offer['phrase'] = ' '.join(secrets.SystemRandom().sample(WORDS, 3))
        offer['seen'] = now
        offer['until'] = min(offer['until'], msg['until'])
        return {'state': 'match', 'phrase': offer['phrase']}

    def _claim(self, msg, zone, now):
        row = self.rows.get(zone)
        if row and not row['host'] and self._projection_state(zone) == 'ready':
            if (msg['op'] != 'resume' or msg['owner'] != row['owner'] or now >= row.get('tagUntil', -1)
                    or not secrets.compare_digest(msg['tag'], row.get('tag', ''))):
                return {'state': 'expired'}
            del row['tag'], row['tagUntil']
            row.update(host=msg['host'], hostSeen=now, reset=True)
            return {'state': 'ok'}
        if zone in self.rows or (zone == 'tv' and self.tv_updating):
            return {'state': 'busy'}
        offer, saved = self.offers.get(zone), self.saved.get(zone)
        owner = msg['owner']
        if (not offer or saved or zone in self.blocked or msg['op'] != 'remember'
                or not secrets.compare_digest(msg['tag'], offer['tag'])):
            return {'state': 'expired'}
        binding = dict(owner=owner, device=offer['device'], until=offer['until'])
        if not offer['temporary'] and not self._store({**self.saved, zone: binding}):
            return {'state': 'expired'}
        del self.offers[zone]
        self.hints.pop(zone, None)
        self.rows[zone] = dict(**binding, temporary=offer['temporary'], host=msg['host'], hostSeen=now,
                               end=now + 60, revision=1, receipt=0, page=0)
        return {'state': 'ok'}

    def _forget(self, zone, owner, row):
        saved = self.saved.get(zone)
        if (saved and saved['owner'] != owner) or (row and row.get('owner', owner) != owner):
            return {'state': 'expired'}
        self.offers.pop(zone, None)
        if row and row.get('owner') == owner:
            del self.rows[zone]
            self.changed.notify_all()
        if saved and not self._store({z: v for z, v in self.saved.items() if z != zone}):
            # Keep the live link closed and refuse rejoin until removal can be retried.
            self.blocked.add(zone)
            return {'state': 'expired'}
        self.blocked.discard(zone)
        return {'state': 'ok'}

    def _presence(self, zone, host, now):
        # Observing a connection cannot keep either side alive or take it over.
        row = self.rows.get(zone)
        if not row or 'viewer' not in row:
            return 'available' if zone in self.hints or zone in self.offers else 'offline'
        if not row['host']:
            state = self._projection_state(zone)
            return 'available' if state == 'ready' else 'elsewhere' if state == 'showing' else 'offline'
        fresh = now - row['seen'] < FRESH_SECONDS
        if not fresh and not row.get('active'):
            return 'offline'
        if not host or not secrets.compare_digest(row['host'], host):
            return 'elsewhere'
        if not row.get('active'):
            return 'waiting'
        return 'ready' if fresh and row['receipt'] >= 2 else 'quiet'

    def _projection_state(self, zone):
        """Called under changed. Status never refreshes a viewer or controller."""
        if zone == 'tv' and self.tv_updating:
            return 'unavailable'
        row = self.rows.get(zone)
        if not row:
            return 'offline'
        saved = (self.saved or {}).get(zone)
        if (not saved or zone in self.blocked or row.get('temporary', True)
                or row.get('device') != saved['device'] or row.get('owner') != saved['owner']):
            return 'unavailable'
        if not row.get('active') or row['receipt'] < 2:
            return 'connecting'
        if self.clock() - row['seen'] >= FRESH_SECONDS:
            return 'quiet'
        if row['receipt'] != row['revision']:
            return 'busy'
        if 'projectUntil' in row:
            return 'showing'
        return 'busy' if 'frame' in row else 'ready'

    def _desk_states(self, owner, hosts):
        # The desktop must bind its complete set of Home links. Never let a
        # tablet-only heartbeat claim a pair or drop a bound TV from a request.
        if 'tablet' not in hosts or ('tv' not in hosts and self.rows.get('tv', {}).get('host')):
            return None
        states = []
        for zone in hosts:
            row = self.rows.get(zone)
            state = self._projection_state(zone)
            if (state not in ('ready', 'busy') or row.get('owner') != owner
                    or not row['host'] or not secrets.compare_digest(row['host'], hosts[zone])
                    or self.clock() - row['hostSeen'] >= FRESH_SECONDS):
                return None
            states.append(state)
        return states

    def _desk_presence(self, msg, result):
        owner, hosts, now = msg['owner'], msg['hosts'], self.clock()
        if self._current_hosts(owner, hosts):
            self.desk_view = (owner, hosts, now, msg.get('view', msg['desk']), msg.get('geometry'))
        states = self._desk_states(owner, hosts)
        if not states:
            return
        desk = self.desk
        if not desk or desk['owner'] != owner or desk['hosts'] != hosts:
            desk = self.desk = dict(owner=owner, hosts=hosts, job=None)
        desk.update(seen=now, available=msg['desk'] == 'ready' and all(s == 'ready' for s in states))
        desk['events_ready'] = desk['available'] and msg.get('events') == 'ready'
        if desk['events_ready']:
            self.events_report = None  # A new, empty Home pair supersedes any old report.
            if desk.get('preview', {}).get('state') == 'expired':
                del desk['preview']
        if desk.get('preview') and desk['preview']['state'] != 'expired':
            self._events_presence(msg, result, desk, now)
            return
        job, receipt = desk['job'], msg.get('receipt')
        if not job:
            return
        self._roy_state()
        if receipt:
            if job['state'] == 'opening' and secrets.compare_digest(receipt['id'], job['id']):
                job['state'] = receipt['state']
                if job['state'] == 'opened' and self._roy_state() != 'synced':
                    job['state'] = 'partial'
        elif job['state'] == 'requested':
            # Claim under the broker lock, once. A lost response cannot reopen a desk.
            if desk['available']:
                result['roy'] = job['id']
                # The desktop allows 55 seconds to open and verify a saved
                # board. Leave time for two show receipts and the final reply.
                job.update(state='opening', until=now + 75)
            else:
                job['state'] = 'declined'

    def _current_hosts(self, owner, hosts):
        return bool(hosts) and all(
            (row := self.rows.get(zone)) and row.get('owner') == owner and row.get('host') == host
            and self.clock() - row['hostSeen'] < FRESH_SECONDS
            and self._projection_state(zone) in ('ready', 'busy', 'showing')
            for zone, host in hosts.items())

    def screen_context(self):
        """One local snapshot. No text from frames, identifiers, authority or physical proof."""
        with self.changed:
            self.expire()
            views = {'laptop': 'unknown'}
            if self.desk_view:
                views['laptop'] = self.desk_view[3]
            for zone in ZONES:
                state = self._projection_state(zone)
                row = self.rows.get(zone)
                views[zone] = state
                if state not in ('busy', 'showing'):
                    continue
                if row['receipt'] != row['revision']:
                    views[zone] = 'pending'
                    continue
                frame = row.get('frame')
                if frame == events_sample_v1():
                    views[zone] = 'events-sample'
                elif frame and frame['kind'] == 'campaign':
                    views[zone] = 'campaign'
                else:
                    views[zone] = 'withheld'
            return dict(version=1, observed=int(self.wall()), views=views)

    def review_context(self):
        """Local viewer only. No image bytes, host handles or appointment strings."""
        with self.changed:
            data = self.screen_context()
            now = self.clock()
            samples = {}
            if self.desk_view:
                _, _, seen, view, geometry = self.desk_view
                if geometry and view in DESK_VIEWS[:4]:
                    samples['laptop'] = [int(now - seen), *geometry]
            for zone in ZONES:
                if data['views'][zone] != 'events-sample':
                    continue
                row = self.rows[zone]
                if 'geometry' in row:
                    seen, revision, geometry = row['geometry']
                    if revision == row['revision'] and now - seen < FRESH_SECONDS:
                        samples[zone] = [int(now - seen), *geometry]
            return dict(version=1, observed=data['observed'], samples=samples)

    def _sample_start(self):
        stamp = self.wall()
        return (int(stamp), self.clock() - (stamp - int(stamp)))

    def _roy_state(self):
        """Only count a keyword after every requested screen acknowledges it."""
        job = self.desk['job']
        if job['state'] in ('requested', 'opening') and self.clock() >= job['until']:
            job['state'] = 'expired'
        if job['state'] != 'opened':
            return job['state']
        hosts = self.desk['hosts']
        if any(self.rows[z]['receipt'] != self.rows[z]['revision'] for z in hosts):
            return 'updating'
        right = self.rows['tablet'].get('frame', {})
        if right.get('kind') != 'campaign' or right['title'] != 'Roy Boyd Law':
            return 'partial'
        if 'tv' not in hosts:
            # The tablet owns the plan. Its subtitle keeps the full selected
            # keyword even when a long campaign name must be shortened.
            campaign, _, term = right['subtitle'].partition(' · ')
            if (not campaign.strip() or not term.strip() or not right['sections']
                    or right['sections'][0]['title'] not in ('Next up', 'Top 3 plan', 'Content plan')):
                return 'partial'
            return self._roy_keyword(job, campaign, term)
        top = self.rows['tv'].get('frame', {})
        if (top.get('kind') != 'campaign' or top['title'] != 'Roy Boyd Law' or len(top['sections']) != 6):
            return 'partial'
        term = top['sections'][0]['title']
        # Mirror campaignSpread's UTF-16 budget. A suffix alone can also
        # match a longer keyword containing the separator.
        label = top['subtitle'].encode('utf-16-le')
        suffix = ' · ' + term
        room = 360 - len(suffix.encode('utf-16-le'))
        if not term or not label or room < 2:
            return 'partial'
        prefix = (top['subtitle'] if len(label) <= room else
                  label[:room - 2].decode('utf-16-le', errors='ignore') + '…')
        if right['subtitle'] != prefix + suffix:
            return 'updating'
        return self._roy_keyword(job, top['subtitle'], term)

    @staticmethod
    def _roy_keyword(job, campaign, term):
        if 'campaign' in job and job['campaign'] != campaign:
            return 'partial'
        job['campaign'] = campaign
        if job.get('term') != term:
            job['changes'] += int('term' in job)
            job['term'] = term
        return 'synced'

    def roy(self, op):
        """Signed loopback only. Never queue a request for a future workstation."""
        if op not in ROY_COMMANDS:
            raise ValueError()
        with self.changed:
            self.expire()
            desk, now = self.desk, self.clock()
            tablet_only = op in ('tablet-status', 'expand-tablet')
            if not desk or tablet_only != ('tv' not in desk['hosts']):
                return dict(state='unavailable', changes=0)
            if desk.get('preview') and desk['preview']['state'] != 'expired':
                return dict(state='busy', changes=0)
            idle = desk['available'] and all(self._projection_state(z) == 'ready' for z in desk['hosts'])
            job = desk['job']
            state = self._roy_state() if job else 'ready' if idle else 'busy'
            if op in ('expand', 'expand-tablet') and idle and state in ('ready', 'expired', *ROY_FAILURES):
                job = desk['job'] = dict(id=secrets.token_hex(16), state='requested', changes=0, until=now + 30)
                state = 'requested'
            return dict(state=state, changes=job['changes'] if job else 0)

    def _events_links(self):
        return {z: (self.rows[z]['host'], self.rows[z]['viewer'], self.rows[z]['revision']) for z in ZONES}

    def _events_presence(self, msg, result, desk, now):
        """A fresh signed presence can claim once, then acknowledge the laptop render once."""
        offer = desk['preview']
        if (offer['links'] != self._events_links() or
                any(self._projection_state(z) != 'ready' for z in ZONES)):
            offer['state'] = 'expired'
            return
        if desk['events_ready']:
            if offer['state'] == 'requested':
                result['events'] = offer['id']
                offer['clock'] = self._sample_start()
                result['reviewClock'] = review_clock(offer['clock'], now)
                offer['state'] = 'opening'
            return
        if offer['state'] != 'opening' or not secrets.compare_digest(offer['id'], msg.get('events', '')):
            offer['state'] = 'expired'
            return
        # Under changed: render receipt first, then publish both revisions atomically.
        # Don't wait inside the presence RPC or hold up either receiver's poll.
        until = now + 300
        for zone in ZONES:
            self._project_frame(self.rows[zone], events_sample_v1(), until)
            self.rows[zone]['sampleClock'] = offer['clock']
        self.events_report = dict(links=self._events_links(), until=until, wait_until=now + self.ack)
        self.desk = None
        self.changed.notify_all()

    def events(self, op):
        """Loopback only. Report acknowledgements, never handles, grant IDs or content."""
        if op not in EVENTS_COMMANDS:
            raise ValueError()
        with self.changed:
            self.expire()
            desk, report, now = self.desk, self.events_report, self.clock()
            out = dict(state='unavailable', laptop=False, tv=False, tablet=False)
            if report:
                if now >= report['until']:
                    return dict(out, state='expired')
                out['laptop'] = True
                intact = True
                for zone, (host, viewer, revision) in report['links'].items():
                    row = self.rows.get(zone)
                    if (not row or row['host'] != host or row.get('viewer') != viewer
                            or row['revision'] != revision or row.get('projectUntil') != report['until']
                            or row.get('frame') != events_sample_v1()):
                        intact = False
                        continue
                    out[zone] = self._projection_state(zone) == 'showing'
                if out['tv'] and out['tablet']:
                    return dict(out, state='showing')
                return dict(out, state='opening' if intact and now < report['wait_until'] else 'partial')
            if not desk or set(desk['hosts']) != set(ZONES):
                return out
            offer = desk.get('preview')
            if offer and (offer['state'] != 'expired' or op == 'status'):
                return dict(out, state=offer['state'])
            if (not desk.get('events_ready') or any(self._projection_state(z) != 'ready' for z in ZONES)
                    or (desk['job'] and self._roy_state() not in ('expired', *ROY_FAILURES))):
                return dict(out, state='busy')
            if op == 'preview':
                desk['preview'] = dict(id=secrets.token_hex(16), state='requested', until=now + 30,
                                       links=self._events_links())
                return dict(out, state='requested')
            return dict(out, state='ready')

    def _blank(self, row, *, reset=True):
        if self.desk and row.get('host') in self.desk['hosts'].values():
            self.desk = None
        for field in ('frame', 'frameRevision', 'projectUntil', 'sampleClock', 'geometry'):
            row.pop(field, None)
        row.update(page=0, reset=reset, revision=row['revision'] + 1)

    def _receipt(self, zone, row):
        revision = row['revision']
        self.changed.notify_all()
        self.changed.wait_for(lambda: row['receipt'] >= revision or not self._live(zone, row), self.ack)
        if row['receipt'] < revision or not self._live(zone, row) or row['revision'] != revision:
            if row['revision'] == revision and self.rows.get(zone) is row:
                del self.rows[zone]
                self.changed.notify_all()
            return {'state': 'offline'}
        return {'state': 'ok', 'revision': revision}

    @staticmethod
    def _project_frame(row, frame, until):
        row.pop('tag', None)
        row.pop('tagUntil', None)
        row.update(frame=frame, page=0, revision=row['revision'] + 1,
                   frameRevision=row['revision'] + 1, reset=True, projectUntil=until)

    def project(self, msg, zone='tablet'):
        """Jupiter's local, explicit projection. No claim or content on discovery."""
        if zone not in ZONES:
            raise ValueError()
        with self.changed:
            self.expire()
            state = self._projection_state(zone)
            row = self.rows.get(zone)
            controller = 'none'
            if row and state != 'unavailable':
                controller = 'desktop' if row['host'] else 'jupiter'
            op = msg['op']
            if op == 'status':
                return dict(state=state, controller=controller)
            if op == 'clear' and state == 'showing':
                self._blank(row)
            elif state == 'ready' and op in ('show', 'identify'):
                if op == 'identify':
                    name = 'TV' if zone == 'tv' else 'Tablet'
                    frame = dict(kind='radar', title='Jupiter', subtitle='Home display',
                                 sections=[dict(title=f'{name} connected', subtitle='Projection test',
                                                lines=['Sent directly from Jupiter.', 'Clears in 15 seconds.'])])
                else:
                    frame = msg['frame']
                self._project_frame(row, frame, self.clock() + (15 if op == 'identify' else 300))
                if frame == events_sample_v1():
                    # A direct review may be sent to the other idle receiver a moment later.
                    other = self.rows.get('tablet' if zone == 'tv' else 'tv', {})
                    same = (other.get('frame') == frame and other.get('owner') == row.get('owner')
                            and other.get('projectUntil', 0) > self.clock())
                    row['sampleClock'] = (other.get('sampleClock') if same else None) or self._sample_start()
            else:
                refusal = {'showing': 'busy', 'ready': 'unavailable'}.get(state, state)
                return dict(state=refusal, controller=controller)
            result = self._receipt(zone, row)
            return dict(state=result['state'], controller=controller if result['state'] == 'ok' else 'none')

    def _listen(self, zone, row, after, geometry=None):
        if after > row['revision']:
            return {'state': 'closed'}
        # A receiver restarting from zero has blanked its display. Never replay
        # an acknowledged frame, even if a later page change is still in flight.
        if (after == 0 and row.get('active') and 'frame' in row
                and row['receipt'] >= row['frameRevision']):
            self._blank(row)
        row['seen'] = self.clock()
        row['receipt'] = max(row['receipt'], after)
        if (after == row['revision'] and 'sampleClock' in row and
                row.get('frame') == events_sample_v1() and self._projection_state(zone) == 'showing'):
            if geometry is not None:
                row['geometry'] = (self.clock(), after, geometry)
            else:
                row.pop('geometry', None)
        if self.desk and self.desk['job'] and self.desk['job']['state'] == 'opened':
            self._roy_state()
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
            if 'sampleClock' in row and row['frame'] == events_sample_v1():
                result['reviewClock'] = review_clock(row['sampleClock'], self.clock())
        else:
            result['state'] = 'ready' if row['revision'] == 2 else 'clear'
        return result

    def handle(self, query, origin):
        msg = parse(query)
        op = msg['op']
        with self.changed:
            if self.saved is None and (op == 'hello' or 'owner' in msg):
                try:
                    self.saved = self.trust.load(self.wall())
                except Exception:
                    # No trust actions on an unreadable file. Ordinary pairing
                    # remains available and a visible TV still blocks updates.
                    if op not in ('presence', 'hello'):
                        return {'state': 'expired'}
            self.expire()
            now = self.clock()
            if op == 'presence':
                result = {'state': 'ok', **{zone: self._presence(zone, msg['hosts'].get(zone), now)
                                            for zone in ZONES}}
                if 'owner' in msg:
                    result['home'] = {zone: self._home(zone, msg['owner']) for zone in ZONES}
                if 'desk' in msg:
                    self._desk_presence(msg, result)
                return result
            zone = msg['zone']
            row = self.rows.get(zone)
            if op == 'hello':
                return self._hello(msg, zone, row, now)
            if op in ('remember', 'resume'):
                return self._claim(msg, zone, now)
            if op == 'forget':
                return self._forget(zone, msg['owner'], row)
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
                self.offers.pop(zone, None)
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
                    return self._listen(zone, row, msg['after'], msg.get('geometry'))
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
                if 'owner' in row and row['receipt'] < 2:
                    return {'state': 'ok', 'connected': False}
                if row.get('active'):
                    return {'state': 'ok', 'connected': True, 'reset': row.get('reset', False)}
                return {'state': 'ok', 'verify': row.get('verify')}
            if op == 'approve':
                if not secrets.compare_digest(row.get('verify', ''), msg['verify']):
                    return {'state': 'unconfirmed'}
                del row['verify']
                row.update(active=True, end=now + 8 * 3600)
            elif not row.get('active') or ('owner' in row and row['receipt'] < 2):
                return {'state': 'unconfirmed'}
            elif op == 'show' and row.get('reset') and not msg.get('reviewed'):
                # A periodic refresh or earlier permission must not put the
                # old view back while the host learns about a reconnection.
                return {'state': 'reset'}
            elif op == 'clear':
                self._blank(row, reset=row.get('reset', False))
                return self._receipt(zone, row)
            elif op == 'page':
                if not row.get('frame') or 'projectUntil' in row:
                    return {'state': 'unavailable'}
                row['page'] = max(0, min(100, row['page'] + msg['delta']))
            else:
                row.pop('projectUntil', None)
                row.pop('sampleClock', None)
                row.pop('geometry', None)
                row.update(frame=msg['frame'], frameRevision=row['revision'] + 1, page=0, reset=False)
            row['revision'] += 1
            return self._receipt(zone, row)
