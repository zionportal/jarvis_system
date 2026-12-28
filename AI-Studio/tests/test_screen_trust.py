"""Offline remembered-screen protocol. Synthetic identities and a fake DPAPI boundary only."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import screen_pair as pair

HOST, OWNER, DEVICE, VIEWER = 'a' * 32, 'b' * 64, 'c' * 64, 'd' * 64
OTHER, FRESH = 'e' * 64, 'f' * 64
UNTIL = 1800000000 + pair.MAX_TRUST
FRAME = dict(kind='day', title='Today', subtitle='', sections=[dict(title='One', lines=['Private'])])


class ScreenFixture(unittest.TestCase):
    zone = 'tv'

    def setUp(self):
        self.now = 0
        self.seals = {}
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = pair.TrustStore(self.folder, self.protect)
        self.restart()

    def protect(self, raw, decrypt=False):
        if decrypt:
            return self.seals[raw]
        key = f'synthetic seal {len(self.seals)}'.encode()
        self.seals[key] = raw
        return key

    def restart(self):
        self.room = pair.Invitations(clock=lambda: self.now, wall=lambda: 1800000000 + self.now,
                                     wait=.01, ack=.5, trust=self.store)

    def call(self, op, zone=None, **args):
        msg = dict(op=op, zone=zone or self.zone, **args)
        return self.room.handle(json.dumps(msg), 'https://studio.test')

    def presence(self, owner=OWNER):
        msg = dict(op='presence', hosts={self.zone: HOST})
        if owner is not None:
            msg['owner'] = owner
        return self.room.handle(json.dumps(msg), 'https://studio.test')

    def hello(self, **kwargs):
        data = dict(device=DEVICE, viewer=VIEWER, until=UNTIL, temporary=False)
        data.update(kwargs)
        return self.call('hello', **data)

    def claim(self, op='remember', zone=None, **kwargs):
        zone = zone or self.zone
        args = dict(owner=OWNER, host=HOST, tag=self.presence()['home'][zone].get('tag', '0' * 32))
        args.update(kwargs)
        return self.call(op, zone, **args)['state']

    def pending(self, **kwargs):
        self.assertEqual(self.hello(**kwargs)['state'], 'match')
        self.assertEqual(self.claim(zone=kwargs.get('zone')), 'ok')

    def project(self, op='status', zone=None):
        msg = dict(op=op, frame=FRAME) if op == 'show' else dict(op=op)
        return self.room.project(pair.projection(json.dumps(msg)), zone=zone or self.zone)

    def connect_saved(self, zone=None, device=DEVICE, viewer=FRESH):
        zone = zone or self.zone
        self.assertEqual(self.hello(zone=zone, device=device, viewer=viewer), {'state': 'connect'})
        self.assertEqual(self.project(zone=zone)['state'], 'connecting')
        self.assertEqual(self.call('listen', zone, viewer=viewer, after=0), dict(state='ready', revision=2))
        self.assertNotIn('tag', self.presence()['home'][zone])
        self.assertEqual(self.project('show', zone)['state'], 'connecting')
        self.assertEqual(self.call('listen', zone, viewer=viewer, after=2)['state'], 'idle')
        self.assertEqual(self.project(zone=zone), dict(state='ready', controller='jupiter'))

    def receipt(self, send, after, state='show', zone=None, viewer=FRESH):
        zone = zone or self.zone
        with ThreadPoolExecutor(1) as worker:
            sent = worker.submit(send)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(
                    lambda: self.room.rows[zone]['revision'] > after, 1))
            result = self.call('listen', zone, viewer=viewer, after=after)
            self.assertEqual(result['state'], state)
            self.assertFalse(sent.done(), 'the following poll must acknowledge the revision')
            self.call('listen', zone, viewer=viewer, after=result['revision'])
            self.assertEqual(sent.result(timeout=1)['state'], 'ok')
            return result


class TrustedDisplays(ScreenFixture):
    def test_release_window_keeps_reader_on_jupiter_until_desktop_can_resume(self):
        self.pending()
        self.restart()
        self.room.resume_after = self.now + 20
        self.connect_saved()
        self.assertEqual(self.presence()['home'][self.zone], {'saved': True})
        self.assertEqual(self.claim('resume'), 'expired')
        self.assertEqual(self.project(), dict(state='ready', controller='jupiter'))
        self.now += 20
        self.assertEqual(self.claim('resume'), 'ok')
        self.assertEqual(self.project(), dict(state='ready', controller='desktop'))

    def test_fresh_single_offer_rotation_and_no_legacy_data(self):
        matched = self.hello()
        self.assertEqual(set(matched), {'state', 'phrase'})
        self.assertRegex(matched['phrase'], r'^[A-Z][a-z]{2,6}( [A-Z][a-z]{2,6}){2}$')
        self.assertEqual(self.presence(None), dict(state='ok', tv='available', tablet='offline'))
        home = self.presence()['home']
        tag = home['tv']['tag']
        self.assertRegex(tag, r'^[a-f0-9]{32}$')
        self.assertEqual(home, dict(tv=dict(saved=False, tag=tag, phrase=matched['phrase']),
                                    tablet=dict(saved=False)))
        self.assertFalse(self.room.tv_idle())
        self.assertEqual(self.hello(device=OTHER), {'state': 'manual'})
        self.assertEqual(self.hello(temporary=True), {'state': 'manual'})
        self.assertEqual(self.claim('resume'), 'expired')
        for self.now in range(20, 180, 20):
            self.assertEqual(self.hello(), matched)
            self.assertEqual(self.presence()['home'], home)
        self.now = 180
        self.hello()
        self.assertNotEqual(self.presence()['home']['tv']['tag'], tag)
        self.assertEqual(self.claim(tag=tag), 'expired')
        self.now += 40
        self.assertEqual(self.presence()['home']['tv'], {'saved': False})
        self.assertTrue(self.room.tv_idle())
        self.assertFalse(self.room.rows)
        self.assertFalse(self.seals)

    def test_blank_until_acknowledged_and_reviewed(self):
        self.pending()
        self.assertEqual(self.claim(), 'busy')
        self.assertEqual(self.hello(device=OTHER), {'state': 'manual'})
        self.assertFalse(self.call('check', host=HOST)['connected'])
        self.assertEqual(self.hello(viewer=FRESH), {'state': 'connect'})
        self.assertEqual(self.hello(), {'state': 'manual'})
        self.assertEqual(self.call('listen', viewer=VIEWER, after=0), {'state': 'closed'})
        self.assertEqual(self.call('listen', viewer=FRESH, after=0), {'state': 'ready', 'revision': 2})
        self.assertFalse(self.call('check', host=HOST)['connected'])
        self.assertEqual(self.call('show', host=HOST, reviewed=True, frame=FRAME)['state'], 'unconfirmed')
        self.assertEqual(self.call('clear', host=HOST)['state'], 'unconfirmed')
        self.call('listen', viewer=FRESH, after=2)
        self.assertEqual(self.call('check', host=HOST), dict(state='ok', connected=True, reset=True))
        for extra in ({}, {'reviewed': False}):
            self.assertEqual(self.call('show', host=HOST, frame=FRAME, **extra), {'state': 'reset'})
        with ThreadPoolExecutor(1) as worker:
            sent = worker.submit(self.call, 'show', host=HOST, reviewed=True, frame=FRAME)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(lambda: self.room.rows['tv']['revision'] == 3, 1))
            self.assertEqual(self.call('listen', viewer=FRESH, after=2)['frame'], FRAME)
            self.call('listen', viewer=FRESH, after=3)
            self.assertEqual(sent.result()['state'], 'ok')
        self.assertFalse(self.call('check', host=HOST)['reset'])
        self.assertEqual(self.call('forget', owner=OTHER), {'state': 'expired'})
        self.assertTrue(self.call('check', host=HOST)['connected'])
        self.assertEqual(self.call('forget', owner=OWNER), {'state': 'ok'})
        self.assertEqual(self.call('listen', viewer=FRESH, after=3), {'state': 'closed'})
        self.assertEqual(self.call('check', host=HOST), {'state': 'expired'})
        self.restart()
        self.assertEqual(self.hello()['state'], 'match')

    def test_old_home_leave_cannot_close_new_tablet_join(self):
        self.pending(zone='tablet')
        self.assertEqual(self.hello(zone='tablet', viewer=FRESH), {'state': 'connect'})
        self.assertEqual(self.call('listen', zone='tablet', viewer=FRESH, after=0)['state'], 'ready')
        self.assertEqual(self.call('stop', zone='tablet', host=HOST)['state'], 'ok')
        # A newer manual QR grant owns the slot when the previous leave arrives.
        code = '12345678'
        self.assertEqual(self.call('start', zone='tablet', host=HOST, code=code)['state'], 'ok')
        joined = self.call('join', zone='tablet', viewer=VIEWER, code=code)
        self.assertEqual(joined['state'], 'ok')
        self.assertEqual(self.call('leave', zone='tablet', viewer=FRESH), {'state': 'closed'})
        self.assertEqual(self.call('check', zone='tablet', host=HOST)['verify'], joined['verify'])
        self.assertEqual(self.call('listen', zone='tablet', viewer=VIEWER, after=0)['state'], 'waiting')

    def test_durable_records_contain_only_fingerprints_and_expiration(self):
        self.pending()
        self.pending(zone='tablet', device=OTHER)
        self.assertEqual(list(self.folder.iterdir()), [self.store.path])
        records = json.loads(self.seals[self.store.path.read_bytes()])
        self.assertEqual(records, dict(tv=dict(owner=OWNER, device=DEVICE, until=UNTIL),
                                       tablet=dict(owner=OWNER, device=OTHER, until=UNTIL)))
        self.restart()
        self.assertFalse(self.room.rows)
        self.assertEqual(self.hello(device=OTHER), {'state': 'manual'})
        self.connect_saved()
        home = self.presence()['home']['tv']
        self.assertEqual(home, {'saved': True, 'tag': home['tag']})
        self.assertEqual(self.presence(OTHER)['home']['tv'], {'saved': False})
        self.assertEqual(self.claim('resume', owner=OTHER), 'expired')
        self.assertEqual(self.claim('remember'), 'expired')
        self.assertEqual(self.call('forget', owner=OTHER)['state'], 'expired')
        self.restart()
        self.assertEqual(self.claim('resume', tag=home['tag']), 'expired')
        self.connect_saved(viewer=VIEWER)
        self.assertEqual(self.claim('resume', tag=home['tag']), 'expired')
        self.assertEqual(self.claim('resume'), 'ok')
        self.call('forget', owner=OWNER)
        self.restart()
        self.assertEqual(self.hello(zone='tablet', device=OTHER), {'state': 'connect'})
        self.assertEqual(self.hello()['state'], 'match')

    def test_tv_alone_cannot_receive_default_or_arbitrary_zone_requests(self):
        self.pending()
        self.restart()
        self.connect_saved()
        self.assertEqual(self.room.project(dict(op='show', frame=FRAME)),
                         dict(state='offline', controller='none'))
        with self.assertRaises(ValueError):
            self.room.project(dict(op='identify'), zone='other')
        self.assertEqual(self.call('listen', viewer=FRESH, after=2)['state'], 'idle')
        self.assertEqual(self.receipt(lambda: self.project('show'), 2)['frame'], FRAME)
        self.assertEqual(self.room.project(dict(op='clear'))['state'], 'offline')
        self.assertEqual(self.project()['state'], 'showing')

    def test_saved_screens_keep_views_tags_and_update_reservations_separate(self):
        self.pending()
        self.pending(zone='tablet', device=OTHER)
        self.restart()
        with self.room.reserve_tv_update() as reserved:
            self.assertTrue(reserved)
            self.assertEqual(self.hello(), {'state': 'manual'})
            self.assertEqual(self.project()['state'], 'unavailable')
            self.connect_saved('tablet', device=OTHER, viewer=VIEWER)
        self.connect_saved()
        with self.room.reserve_tv_update() as reserved:
            self.assertFalse(reserved)
        home = self.presence()['home']
        self.assertEqual(self.claim('resume', tag=home['tablet']['tag']), 'expired')
        self.assertEqual(self.claim('resume', 'tablet', tag=home['tv']['tag']), 'expired')
        self.assertEqual(self.call('listen', viewer=VIEWER, after=0)['state'], 'closed')
        self.assertEqual(self.call('listen', 'tablet', viewer=FRESH, after=0)['state'], 'closed')
        sent = self.receipt(lambda: self.project('show'), 2)
        self.assertEqual(self.room.project(dict(op='status'))['state'], 'ready')
        self.assertEqual(self.call('listen', 'tablet', viewer=VIEWER, after=2)['state'], 'idle')
        tablet = self.receipt(lambda: self.room.project(dict(op='identify')), 2, zone='tablet', viewer=VIEWER)
        self.assertNotEqual(tablet['frame'], sent['frame'])
        self.receipt(lambda: self.room.project(dict(op='clear')), tablet['revision'], 'clear',
                     zone='tablet', viewer=VIEWER)
        self.assertEqual(self.call('forget', 'tablet', owner=OWNER)['state'], 'ok')
        self.assertEqual(self.project()['state'], 'showing')
        self.assertEqual(self.call('listen', viewer=FRESH, after=sent['revision'])['state'], 'idle')

    def test_one_controller_wins_and_forget_wakes_waiting_receiver(self):
        self.hello()
        tag = self.presence()['home']['tv']['tag']
        with ThreadPoolExecutor(2) as pool:
            claims = [pool.submit(self.call, 'remember', host=host, owner=OWNER, tag=tag)
                      for host in (HOST, 'e' * 32)]
            self.assertCountEqual([f.result()['state'] for f in claims], ['ok', 'busy'])
            self.assertEqual(self.hello(), {'state': 'connect'})
            self.room.wait = 2
            pending = pool.submit(self.call, 'listen', viewer=VIEWER, after=2)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(lambda: self.room.rows['tv']['receipt'] == 2, 1))
            self.assertEqual(self.call('forget', owner=OWNER), {'state': 'ok'})
            self.assertEqual(pending.result(timeout=1), {'state': 'closed'})
        self.assertEqual(self.claim('resume', tag=tag), 'expired')

    def test_manual_and_update_reservations_are_exclusive(self):
        with self.room.reserve_tv_update() as reserved:
            self.assertTrue(reserved)
            self.assertEqual(self.hello(), {'state': 'manual'})
            self.assertEqual(self.claim(), 'busy')
            self.assertEqual(self.hello(zone='tablet')['state'], 'match')
        self.hello()
        tag = self.presence()['home']['tv']['tag']
        self.call('start', host=HOST, code='12345678')
        self.assertEqual(self.hello(), {'state': 'manual'})
        self.assertEqual(self.claim(tag=tag), 'busy')
        self.call('forget', owner=OWNER)
        self.assertEqual(self.call('join', viewer=VIEWER, code='12345678')['state'], 'ok')
        self.call('stop', host=HOST)
        self.assertEqual(self.claim(tag=tag), 'expired')

    def test_corruption_and_failed_writes_do_not_enable_auto_connect(self):
        self.hello()
        with patch.object(self.store, 'protect', side_effect=lambda raw: raw):
            self.assertEqual(self.claim(), 'expired')
        self.assertFalse(list(self.folder.iterdir()))
        self.assertEqual(self.claim(), 'ok')
        self.assertEqual(self.hello(), {'state': 'connect'})
        sealed = self.store.path.read_bytes()
        with patch.object(Path, 'replace', side_effect=OSError()):
            self.assertEqual(self.call('forget', owner=OWNER)['state'], 'expired')
        self.assertEqual(list(self.folder.iterdir()), [self.store.path])
        self.assertEqual(self.store.path.read_bytes(), sealed)
        self.assertFalse(self.room.rows)
        self.assertEqual(self.hello(), {'state': 'manual'})
        self.assertEqual(self.call('forget', owner=OWNER)['state'], 'ok')
        for data in (b'x' * 4097, b'unknown', self.protect(b'{"tv":{},"tv":{}}'),
                     self.protect(b'{"tv":{"owner":"bad"}}')):
            self.store.path.write_bytes(data)
            self.restart()
            self.assertEqual(self.hello(), {'state': 'manual'})
            self.assertFalse(self.room.tv_idle())
            self.assertEqual(self.presence()['home']['tv'], {'saved': False})
            self.assertEqual(self.store.path.read_bytes(), data)
            self.assertEqual(self.call('start', host=HOST, code='12345678')['state'], 'ok')

    def test_strict_message_fields_and_time_bounds(self):
        hello = dict(op='hello', zone='tv', device=DEVICE, viewer=VIEWER, until=UNTIL, temporary=False)
        for wrong in (dict(device='x' * 64), dict(temporary=1), dict(until=True), dict(until=1.5),
                      dict(owner=OWNER), dict(code='12345678'), dict(viewer=DEVICE.upper())):
            with self.assertRaises(ValueError):
                pair.parse(json.dumps({**hello, **wrong}))
        for msg in (dict(op='presence', hosts={}, owner='a'), dict(op='remember', zone='tv', owner=OWNER),
                    dict(op='resume', zone='tv', owner=OWNER, host=HOST, tag=VIEWER),
                    dict(op='forget', zone='tv', owner=OWNER, device=DEVICE)):
            with self.assertRaises(ValueError):
                pair.parse(json.dumps(msg))
        for until in (UNTIL + 1, 1800000000):
            self.assertEqual(self.hello(until=until), {'state': 'manual'})
        self.assertFalse(self.room.offers)


class DirectHomeChecks:
    """Run the same protocol against each reader with a fresh trust store."""

    def direct(self):
        self.pending()
        self.restart()
        self.assertEqual(self.hello(device=OTHER), {'state': 'manual'})
        self.assertEqual(self.hello(temporary=True), {'state': 'manual'})
        self.connect_saved()

    def test_handoff_keeps_viewer_and_protects_desktop_work(self):
        self.direct()
        presence = self.presence()
        self.assertEqual(presence[self.zone], 'available')
        offer = presence['home'][self.zone]
        self.assertEqual(offer, dict(saved=True, tag=offer['tag']))
        self.assertEqual(self.presence(OTHER)['home'][self.zone], dict(saved=False))
        self.assertNotEqual(self.claim('resume', owner=OTHER, tag=offer['tag']), 'ok')
        self.assertEqual(self.claim('resume', tag=offer['tag']), 'ok')
        self.assertEqual(self.call('check', host=HOST), dict(state='ok', connected=True, reset=True))
        self.assertEqual(self.project(), dict(state='ready', controller='desktop'))
        self.assertEqual(self.call('show', host=HOST, frame=FRAME, reviewed=False)['state'], 'reset')
        sent = self.receipt(lambda: self.call('show', host=HOST, frame=FRAME, reviewed=True), 2)
        self.assertEqual(sent['frame'], FRAME)
        self.assertEqual(self.project(), dict(state='busy', controller='desktop'))
        for op in ('show', 'identify', 'clear'):
            self.assertEqual(self.project(op), dict(state='busy', controller='desktop'))
        self.assertEqual(self.call('listen', viewer=FRESH, after=sent['revision'])['state'], 'idle')

    def test_direct_projection_excludes_competing_claim_until_clear(self):
        self.direct()
        tag = self.presence()['home'][self.zone]['tag']
        sent = self.receipt(lambda: self.project('show'), 2)
        self.assertEqual(sent['frame'], FRAME)
        self.assertEqual(self.project(), dict(state='showing', controller='jupiter'))
        self.assertNotIn('tag', self.presence()['home'][self.zone])
        self.assertNotEqual(self.claim('resume', tag=tag), 'ok')
        cleared = self.receipt(lambda: self.project('clear'), sent['revision'], 'clear')
        self.assertNotIn('frame', cleared)
        self.assertEqual(self.project()['state'], 'ready')
        self.assertEqual(self.claim('resume', tag=tag), 'expired')
        self.assertEqual(self.claim('resume'), 'ok')

    def test_identify_on_blank_desktop_link_expires_and_cannot_replay(self):
        self.direct()
        self.assertEqual(self.claim('resume'), 'ok')
        sent = self.receipt(lambda: self.project('identify'), 2)
        self.assertEqual(sent['frame']['title'], 'Jupiter')
        label = 'TV' if self.zone == 'tv' else 'Tablet'
        self.assertEqual(sent['frame']['sections'][0]['title'], f'{label} connected')
        self.now = 14
        self.assertEqual(self.project()['state'], 'showing')
        self.now = 15
        blank = self.call('listen', viewer=FRESH, after=sent['revision'])
        self.assertEqual(blank, dict(state='clear', revision=sent['revision'] + 1))
        self.assertEqual(self.call('listen', viewer=FRESH, after=0), blank)
        self.call('listen', viewer=FRESH, after=blank['revision'])
        self.assertEqual(self.project(), dict(state='ready', controller='desktop'))

    def test_status_cannot_keep_a_stale_display_alive(self):
        self.direct()
        tag = self.presence()['home'][self.zone]['tag']
        for self.now in (10, 20, 27):
            self.assertEqual(self.project()['state'], 'ready')
        self.now = 28
        self.assertEqual(self.project()['state'], 'quiet')
        self.assertNotIn('tag', self.presence()['home'][self.zone])
        self.assertNotEqual(self.claim('resume', tag=tag), 'ok')
        self.assertEqual(self.project('show')['state'], 'quiet')
        self.now = 45
        self.assertEqual(self.project(), dict(state='offline', controller='none'))
        self.assertEqual(self.call('listen', viewer=FRESH, after=2), {'state': 'closed'})

    def test_failed_forget_closes_reader_and_blocks_saved_handoff(self):
        self.direct()
        tag = self.presence()['home'][self.zone]['tag']
        with patch.object(self.store, 'save', side_effect=OSError()):
            self.assertEqual(self.call('forget', owner=OWNER)['state'], 'expired')
        self.assertEqual(self.call('listen', viewer=FRESH, after=2)['state'], 'closed')
        self.assertEqual(self.hello(), {'state': 'manual'})
        self.assertEqual(self.claim('resume', tag=tag), 'expired')
        self.assertEqual(self.project('show')['state'], 'offline')
        self.assertEqual(self.call('forget', owner=OWNER)['state'], 'ok')
        self.assertEqual(self.hello()['state'], 'match')

    def test_direct_view_never_replays_on_leave_or_forget(self):
        self.direct()
        self.receipt(lambda: self.project('show'), 2)
        self.call('leave', viewer=FRESH)
        self.assertEqual(self.hello(), {'state': 'connect'})
        self.assertEqual(self.call('listen', viewer=VIEWER, after=0), dict(state='ready', revision=2))
        self.assertEqual(self.call('listen', viewer=VIEWER, after=2)['state'], 'idle')
        self.assertEqual(self.call('forget', owner=OWNER)['state'], 'ok')
        self.assertEqual(self.call('listen', viewer=VIEWER, after=2), {'state': 'closed'})
        self.assertEqual(self.hello()['state'], 'match')

    def test_manual_and_temporary_links_never_grant_projection(self):
        self.pending(temporary=True)
        self.assertEqual(self.hello(temporary=True, viewer=FRESH), {'state': 'connect'})
        self.call('listen', viewer=FRESH, after=2)
        self.assertEqual(self.project('show'), dict(state='unavailable', controller='none'))
        self.call('stop', host=HOST)
        self.call('start', host=HOST, code='12345678')
        verify = self.call('join', viewer=FRESH, code='12345678')['verify']
        self.receipt(lambda: self.call('approve', host=HOST, verify=verify), 1, 'ready')
        self.assertEqual(self.project('show'), dict(state='unavailable', controller='none'))

    def test_temporary_does_not_write_or_survive_disconnect(self):
        self.hello(temporary=True)
        self.assertTrue(self.presence()['home'][self.zone]['temporary'])
        self.assertEqual(self.claim(), 'ok')
        self.assertEqual(self.hello(), {'state': 'manual'})
        self.assertEqual(self.hello(temporary=True), {'state': 'connect'})
        self.assertEqual(self.call('leave', viewer=VIEWER), {'state': 'closed'})
        self.assertEqual(self.hello(temporary=True)['state'], 'match')
        self.assertEqual(self.claim('resume'), 'expired')
        self.assertFalse(self.seals)
        self.assertFalse(list(self.folder.iterdir()))

    def test_eight_hour_ceiling_even_with_fresh_heartbeats(self):
        self.pending()
        self.hello()
        self.room.wait = 0
        for self.now in range(0, 8 * 3600, 40):
            self.call('listen', viewer=VIEWER, after=2)
            self.assertTrue(self.call('check', host=HOST)['connected'])
        self.now = 8 * 3600
        self.assertEqual(self.call('listen', viewer=VIEWER, after=2), {'state': 'closed'})
        self.connect_saved()
        self.assertEqual(self.claim('resume'), 'ok')
        self.assertEqual(self.call('forget', owner=OWNER), {'state': 'ok'})
        self.assertEqual(self.hello()['state'], 'match')

    def test_unacknowledged_desktop_link_expires_before_direct_rejoin(self):
        self.pending()
        self.assertEqual(self.hello(), {'state': 'connect'})
        self.now = 30
        self.assertFalse(self.call('check', host=HOST)['connected'])
        self.assertEqual(self.call('listen', viewer=VIEWER, after=0)['state'], 'ready')
        self.now = 45
        self.assertEqual(self.call('check', host=HOST), {'state': 'expired'})
        self.connect_saved()

    def test_expiry_of_pending_unacknowledged_and_saved_devices(self):
        self.pending(until=1800000200)
        self.now = 60
        self.assertEqual(self.call('check', host=HOST), {'state': 'expired'})
        self.assertEqual(self.hello(), {'state': 'connect'})
        self.now += 30
        self.assertEqual(self.project()['state'], 'connecting')
        self.assertEqual(self.call('listen', viewer=VIEWER, after=0), dict(state='ready', revision=2))
        self.now += 15
        self.assertEqual(self.call('listen', viewer=VIEWER, after=2), {'state': 'closed'})
        self.now = 190
        self.connect_saved()
        tag = self.presence()['home'][self.zone]['tag']
        self.now = 200
        self.assertEqual(self.claim('resume', tag=tag), 'expired')
        self.assertEqual(self.presence()['home'][self.zone], {'saved': False})
        self.assertEqual(self.project()['state'], 'offline')
        self.restart()
        self.assertEqual(self.hello()['state'], 'match')


class TVHome(DirectHomeChecks, ScreenFixture):
    zone = 'tv'


class TabletHome(DirectHomeChecks, ScreenFixture):
    zone = 'tablet'


class RoyLaunch(ScreenFixture):
    """Synthetic two-screen launch gate and one-shot desktop receipt."""
    hosts = {'tv': HOST, 'tablet': '1' * 32}
    devices = {'tv': DEVICE, 'tablet': OTHER}
    viewers = {'tv': FRESH, 'tablet': '2' * 64}

    def query(self, **msg):
        return self.room.handle(json.dumps(msg), 'https://studio.test')

    def call_zone(self, op, zone, **args):
        return self.query(op=op, zone=zone, **args)

    def launch_presence(self, *, owner=OWNER, hosts=None, desk='ready', receipt=None):
        msg = dict(op='presence', hosts=dict(self.hosts if hosts is None else hosts),
                   owner=owner, desk=desk)
        if receipt is not None:
            msg['receipt'] = receipt
        return self.query(**msg)

    def restart_clean(self):
        self.store.save({})
        self.restart()

    def ready_pair(self):
        for zone in pair.ZONES:
            device, viewer, host = self.devices[zone], self.viewers[zone], self.hosts[zone]
            self.assertEqual(self.call_zone('hello', zone, device=device, viewer=viewer,
                                            until=UNTIL, temporary=False)['state'], 'match')
            offer = self.query(op='presence', hosts={}, owner=OWNER)['home'][zone]
            self.assertEqual(offer['saved'], False)
            self.assertEqual(self.call_zone('remember', zone, owner=OWNER, host=host,
                                            tag=offer['tag'])['state'], 'ok')
            self.assertEqual(self.call_zone('hello', zone, device=device, viewer=viewer,
                                            until=UNTIL, temporary=False)['state'], 'connect')
            self.assertEqual(self.call_zone('listen', zone, viewer=viewer, after=0),
                             dict(state='ready', revision=2))
            self.assertEqual(self.call_zone('listen', zone, viewer=viewer, after=2)['state'], 'idle')
        return self.launch_presence()

    def frame(self, term, *, tv):
        if tv:
            sections = [dict(title=term, lines=['#4'])]
            sections.extend(dict(title=f'Section {i}', lines=['Synthetic']) for i in range(2, 7))
            return dict(kind='campaign', title='Roy Boyd Law', subtitle='Roy Boyd Law', sections=sections)
        return dict(kind='campaign', title='Roy Boyd Law', subtitle='Roy Boyd Law · ' + term,
                    sections=[dict(title='Next up', subtitle='1 of 3 planned',
                                   lines=['Article · Planned · Unscheduled'])])

    def show(self, zone, term):
        row = self.room.rows[zone]
        before = row['revision']
        with ThreadPoolExecutor(1) as worker:
            sent = worker.submit(self.call_zone, 'show', zone, host=self.hosts[zone],
                                 frame=self.frame(term, tv=zone == 'tv'), reviewed=True)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(
                    lambda: self.room.rows[zone]['revision'] > before, 1))
            received = self.call_zone('listen', zone, viewer=self.viewers[zone], after=before)
            self.assertEqual(received['state'], 'show')
            self.call_zone('listen', zone, viewer=self.viewers[zone], after=received['revision'])
            self.assertEqual(sent.result(timeout=1)['state'], 'ok')

    def test_roy_presence_schema_requires_owner_pair_and_valid_receipt(self):
        good = dict(op='presence', hosts=self.hosts, owner=OWNER, desk='ready')
        self.assertEqual(pair.parse(json.dumps(good)), good)
        tablet = dict(op='presence', hosts={'tablet': self.hosts['tablet']},
                      owner=OWNER, desk='ready')
        self.assertEqual(pair.parse(json.dumps(tablet)), tablet)
        receipt = dict(id='3' * 32, state='opened')
        self.assertEqual(pair.parse(json.dumps(dict(good, desk='busy', receipt=receipt))),
                         dict(good, desk='busy', receipt=receipt))
        self.assertEqual(pair.parse(json.dumps(dict(tablet, desk='busy', receipt=receipt))),
                         dict(tablet, desk='busy', receipt=receipt))
        invalid = [
            dict(good, hosts={'tv': HOST}),
            dict(tablet, hosts={}),
            dict(tablet, hosts={'tv': HOST}),
            dict(good, owner=None),
            dict(good, desk='opening'),
            dict(good, receipt=receipt),
            dict(good, desk='busy', receipt=dict(id='A' * 32, state='opened')),
            dict(good, desk='busy', receipt=dict(id='3' * 32, state='unknown')),
            dict(good, desk='busy', receipt=dict(id='3' * 32, state='opened', extra=True)),
        ]
        for msg in invalid:
            with self.subTest(msg=msg), self.assertRaises(ValueError):
                pair.parse(json.dumps(msg))

    def test_board_failures_are_bounded_receipts_and_do_not_replay(self):
        self.ready_pair()
        for reason in pair.ROY_FAILURES:
            with self.subTest(reason=reason):
                self.assertEqual(self.room.roy('expand')['state'], 'requested')
                ticket = self.launch_presence()['roy']
                self.launch_presence(desk='busy', receipt=dict(id=ticket, state=reason))
                self.assertEqual(self.room.roy('status'), dict(state=reason, changes=0))
                self.assertNotIn('roy', self.launch_presence())
                self.assertTrue(all('frame' not in row for row in self.room.rows.values()))

    def test_launch_needs_same_owner_fresh_host_pair_and_blank_ready_rows(self):
        self.ready_pair()
        self.assertEqual(self.room.roy('status'), dict(state='ready', changes=0))
        self.assertEqual(self.room.roy('expand'), dict(state='requested', changes=0))

        self.restart_clean()
        self.ready_pair()
        wrong_owner = self.launch_presence(owner=OTHER)
        self.assertNotIn('roy', wrong_owner)
        # A mismatched observation cannot replace or erase the last valid desk.
        self.assertEqual(self.room.roy('status'), dict(state='ready', changes=0))

        self.restart_clean()
        self.ready_pair()
        wrong_hosts = dict(self.hosts, tablet='f' * 32)
        self.assertNotIn('roy', self.launch_presence(hosts=wrong_hosts))
        self.assertEqual(self.room.roy('status'), dict(state='ready', changes=0))

        self.restart_clean()
        self.ready_pair()
        self.show('tv', 'A current term')
        # Ordinary presence describes the authenticated live host. The launch
        # gate independently rejects the nonblank row as busy.
        self.assertEqual(self.launch_presence()['tv'], 'ready')
        self.assertEqual(self.room.roy('status'), dict(state='busy', changes=0))
        self.assertEqual(self.room.roy('expand'), dict(state='busy', changes=0))

    def test_one_shot_claim_receipt_and_keyword_change_count(self):
        ready = self.ready_pair()
        self.assertEqual((ready['tv'], ready['tablet']), ('ready', 'ready'))
        self.assertEqual(self.room.roy('status'), dict(state='ready', changes=0))
        self.assertEqual(self.room.roy('expand'), dict(state='requested', changes=0))

        claimed = self.launch_presence()
        self.assertRegex(claimed.get('roy', ''), r'^[a-f0-9]{32}$')
        ticket = claimed['roy']
        self.assertNotIn('roy', self.launch_presence())
        self.assertEqual(self.room.roy('status'), dict(state='opening', changes=0))

        for zone in pair.ZONES:
            self.show(zone, 'Estate planning attorney')
        self.launch_presence(desk='busy', receipt=dict(id=ticket, state='opened'))
        self.assertEqual(self.room.roy('status'), dict(state='synced', changes=0))

        self.show('tv', 'Probate lawyer')
        self.show('tablet', 'Another term · Probate lawyer')
        self.assertEqual(self.room.roy('status'), dict(state='updating', changes=0))
        self.show('tablet', 'Probate lawyer')
        self.assertEqual(self.room.roy('status'), dict(state='synced', changes=1))
        self.assertEqual(self.room.roy('status'), dict(state='synced', changes=1))
        self.launch_presence(desk='busy', receipt=dict(id='9' * 32, state='partial'))
        self.assertEqual(self.room.roy('status'), dict(state='synced', changes=1))
        self.assertNotIn('roy', self.launch_presence())

    def test_unclaimed_request_expires_and_is_not_replayed(self):
        self.ready_pair()
        self.assertEqual(self.room.roy('expand'), dict(state='requested', changes=0))
        self.now = 31
        self.assertEqual(self.room.roy('status'), dict(state='unavailable', changes=0))
        self.assertNotIn('roy', self.launch_presence())
        self.assertEqual(self.room.roy('status'), dict(state='unavailable', changes=0))

    def test_opened_receipt_without_display_frames_is_terminal_partial(self):
        self.ready_pair()
        self.assertEqual(self.room.roy('expand'), dict(state='requested', changes=0))
        ticket = self.launch_presence()['roy']
        self.launch_presence(desk='busy', receipt=dict(id=ticket, state='opened'))
        self.assertEqual(self.room.roy('status'), dict(state='partial', changes=0))
        for zone in pair.ZONES:
            self.show(zone, 'Estate planning attorney')
        self.assertEqual(self.room.roy('status'), dict(state='partial', changes=0))

    def make_tv_home_only(self):
        """Keep the trusted TV receiver online without a desktop host binding."""
        self.assertEqual(self.call_zone('stop', 'tv', host=self.hosts['tv'])['state'], 'ok')
        viewer = '3' * 64
        self.assertEqual(self.call_zone('hello', 'tv', device=self.devices['tv'], viewer=viewer,
                                        until=UNTIL, temporary=False)['state'], 'connect')
        self.assertEqual(self.call_zone('listen', 'tv', viewer=viewer, after=0),
                         dict(state='ready', revision=2))
        self.assertEqual(self.call_zone('listen', 'tv', viewer=viewer, after=2)['state'], 'idle')
        self.assertEqual(self.room.rows['tv']['host'], '')

    def test_tablet_only_launch_counts_acknowledged_keywords(self):
        self.ready_pair()
        self.make_tv_home_only()
        hosts = {'tablet': self.hosts['tablet']}
        presence = self.launch_presence(hosts=hosts)
        self.assertEqual(presence['tablet'], 'ready')
        self.assertNotIn('roy', presence)
        self.assertEqual(self.room.roy('tablet-status'), dict(state='ready', changes=0))

        # Tablet-only presence cannot satisfy the normal two-screen contract.
        dual = self.room.roy('status')
        self.assertNotIn(dual['state'], ('ready', 'requested', 'opening', 'synced'))
        self.assertEqual(dual['changes'], 0)
        dual_expand = self.room.roy('expand')
        self.assertNotEqual(dual_expand['state'], 'requested')

        self.assertEqual(self.room.roy('expand-tablet'), dict(state='requested', changes=0))
        claimed = self.launch_presence(hosts=hosts)
        self.assertRegex(claimed.get('roy', ''), r'^[a-f0-9]{32}$')
        ticket = claimed['roy']
        self.assertNotIn('roy', self.launch_presence(hosts=hosts))

        self.show('tablet', 'Estate planning attorney')
        self.assertNotIn('frame', self.room.rows['tv'])
        self.launch_presence(hosts=hosts, desk='busy', receipt=dict(id=ticket, state='opened'))
        self.assertEqual(self.room.roy('tablet-status'), dict(state='synced', changes=0))
        self.assertNotIn(self.room.roy('status')['state'], ('synced', 'ready'))

        self.show('tablet', 'Probate lawyer')
        self.assertEqual(self.room.roy('tablet-status'), dict(state='synced', changes=1))
        self.assertEqual(self.room.roy('tablet-status'), dict(state='synced', changes=1))

    def test_tablet_only_refuses_live_desktop_tv_and_stale_binding(self):
        self.ready_pair()
        tablet_hosts = {'tablet': self.hosts['tablet']}
        live_tv = self.launch_presence(hosts=tablet_hosts)
        self.assertNotIn('roy', live_tv)
        blocked = self.room.roy('expand-tablet')
        self.assertNotEqual(blocked['state'], 'requested')

        self.make_tv_home_only()
        self.launch_presence(hosts=tablet_hosts)
        self.now = 29
        stale = self.room.roy('tablet-status')
        self.assertNotEqual(stale['state'], 'ready')
        self.assertEqual(stale['changes'], 0)
        self.assertNotIn('roy', self.launch_presence(hosts={'tablet': 'f' * 32}))


if __name__ == '__main__':
    unittest.main()
