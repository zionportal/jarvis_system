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


class TrustedDisplays(unittest.TestCase):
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

    def call(self, op, zone='tv', **args):
        return self.room.handle(json.dumps(dict(op=op, zone=zone, **args)), 'https://studio.test')

    def presence(self, owner=OWNER):
        msg = dict(op='presence', hosts={'tv': HOST})
        if owner is not None:
            msg['owner'] = owner
        return self.room.handle(json.dumps(msg), 'https://studio.test')

    def hello(self, **kwargs):
        data = dict(device=DEVICE, viewer=VIEWER, until=UNTIL, temporary=False)
        data.update(kwargs)
        return self.call('hello', **data)

    def claim(self, op='remember', zone='tv', **kwargs):
        args = dict(owner=OWNER, host=HOST, tag=self.presence()['home'][zone].get('tag', '0' * 32))
        args.update(kwargs)
        return self.call(op, zone, **args)['state']

    def pending(self, **kwargs):
        self.assertEqual(self.hello(**kwargs)['state'], 'match')
        self.assertEqual(self.claim(zone=kwargs.get('zone', 'tv')), 'ok')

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
        self.assertEqual(self.hello(), {'state': 'remembered'})
        home = self.presence()['home']['tv']
        self.assertEqual(home, {'saved': True, 'tag': home['tag']})
        self.assertEqual(self.presence(OTHER)['home']['tv'], {'saved': False})
        self.assertEqual(self.claim('resume', owner=OTHER), 'expired')
        self.assertEqual(self.claim('remember'), 'expired')
        self.assertEqual(self.call('forget', owner=OTHER)['state'], 'expired')
        self.restart()
        self.assertEqual(self.claim('resume', tag=home['tag']), 'expired')
        self.assertEqual(self.hello(), {'state': 'remembered'})
        self.assertEqual(self.claim('resume'), 'ok')
        self.assertEqual(self.hello(viewer=FRESH), {'state': 'connect'})
        self.assertEqual(self.call('listen', viewer=FRESH, after=0), dict(state='ready', revision=2))
        self.call('forget', owner=OWNER)
        self.restart()
        self.assertEqual(self.hello(zone='tablet', device=OTHER), {'state': 'connect'})
        self.assertEqual(self.hello()['state'], 'match')

    def project(self, op='status'):
        msg = dict(op=op, frame=FRAME) if op == 'show' else dict(op=op)
        return self.room.project(pair.projection(json.dumps(msg)))

    def direct_tablet(self):
        self.pending(zone='tablet')
        self.restart()
        self.assertEqual(self.hello(zone='tablet', device=OTHER), {'state': 'manual'})
        self.assertEqual(self.hello(zone='tablet', temporary=True), {'state': 'manual'})
        self.assertEqual(self.hello(zone='tablet', viewer=FRESH), {'state': 'connect'})
        self.assertEqual(self.project()['state'], 'connecting')
        self.assertEqual(self.call('listen', 'tablet', viewer=FRESH, after=0), dict(state='ready', revision=2))
        self.assertNotIn('tag', self.presence()['home']['tablet'])
        self.assertEqual(self.project('show')['state'], 'connecting')
        self.assertEqual(self.call('listen', 'tablet', viewer=FRESH, after=2)['state'], 'idle')
        self.assertEqual(self.project(), dict(state='ready', controller='jupiter'))

    def tablet_receipt(self, send, after, state='show'):
        with ThreadPoolExecutor(1) as worker:
            sent = worker.submit(send)
            with self.room.changed:
                self.assertTrue(self.room.changed.wait_for(
                    lambda: self.room.rows['tablet']['revision'] > after, 1))
            result = self.call('listen', 'tablet', viewer=FRESH, after=after)
            self.assertEqual(result['state'], state)
            self.assertFalse(sent.done(), 'the following poll must acknowledge the revision')
            self.call('listen', 'tablet', viewer=FRESH, after=result['revision'])
            self.assertEqual(sent.result(timeout=1)['state'], 'ok')
            return result

    def test_tablet_handoff_keeps_viewer_and_protects_desktop_work(self):
        self.direct_tablet()
        presence = self.presence()
        self.assertEqual(presence['tablet'], 'available')
        offer = presence['home']['tablet']
        self.assertEqual(offer, dict(saved=True, tag=offer['tag']))
        self.assertEqual(self.presence(OTHER)['home']['tablet'], dict(saved=False))
        self.assertNotEqual(self.claim('resume', 'tablet', owner=OTHER, tag=offer['tag']), 'ok')
        self.assertEqual(self.claim('resume', 'tablet', tag=offer['tag']), 'ok')
        self.assertEqual(self.call('check', 'tablet', host=HOST), dict(state='ok', connected=True, reset=True))
        self.assertEqual(self.project(), dict(state='ready', controller='desktop'))
        self.assertEqual(self.call('show', 'tablet', host=HOST, frame=FRAME, reviewed=False)['state'], 'reset')
        sent = self.tablet_receipt(lambda: self.call('show', 'tablet', host=HOST, frame=FRAME, reviewed=True), 2)
        self.assertEqual(sent['frame'], FRAME)
        self.assertEqual(self.project(), dict(state='busy', controller='desktop'))
        for op in ('show', 'identify', 'clear'):
            self.assertEqual(self.project(op), dict(state='busy', controller='desktop'))
        self.assertEqual(self.call('listen', 'tablet', viewer=FRESH, after=sent['revision'])['state'], 'idle')

    def test_direct_projection_excludes_competing_claim_until_clear(self):
        self.direct_tablet()
        tag = self.presence()['home']['tablet']['tag']
        sent = self.tablet_receipt(lambda: self.project('show'), 2)
        self.assertEqual(sent['frame'], FRAME)
        self.assertEqual(self.project(), dict(state='showing', controller='jupiter'))
        self.assertNotIn('tag', self.presence()['home']['tablet'])
        self.assertNotEqual(self.claim('resume', 'tablet', tag=tag), 'ok')
        cleared = self.tablet_receipt(lambda: self.project('clear'), sent['revision'], 'clear')
        self.assertNotIn('frame', cleared)
        self.assertEqual(self.project()['state'], 'ready')
        self.assertEqual(self.claim('resume', 'tablet', tag=tag), 'expired')
        self.assertEqual(self.claim('resume', 'tablet'), 'ok')

    def test_identify_on_blank_desktop_link_expires_and_cannot_replay(self):
        self.direct_tablet()
        self.assertEqual(self.claim('resume', 'tablet'), 'ok')
        sent = self.tablet_receipt(lambda: self.project('identify'), 2)
        self.assertEqual(sent['frame']['title'], 'Jupiter')
        self.now = 14
        self.assertEqual(self.project()['state'], 'showing')
        self.now = 15
        blank = self.call('listen', 'tablet', viewer=FRESH, after=sent['revision'])
        self.assertEqual(blank, dict(state='clear', revision=sent['revision'] + 1))
        self.assertEqual(self.call('listen', 'tablet', viewer=FRESH, after=0), blank)
        self.call('listen', 'tablet', viewer=FRESH, after=blank['revision'])
        self.assertEqual(self.project(), dict(state='ready', controller='desktop'))

    def test_direct_status_cannot_keep_a_stale_tablet_alive(self):
        self.direct_tablet()
        tag = self.presence()['home']['tablet']['tag']
        for self.now in (10, 20, 27):
            self.assertEqual(self.project()['state'], 'ready')
        self.now = 28
        self.assertEqual(self.project()['state'], 'quiet')
        self.assertNotIn('tag', self.presence()['home']['tablet'])
        self.assertNotEqual(self.claim('resume', 'tablet', tag=tag), 'ok')
        self.assertEqual(self.project('show')['state'], 'quiet')
        self.now = 45
        self.assertEqual(self.project(), dict(state='offline', controller='none'))
        self.assertEqual(self.call('listen', 'tablet', viewer=FRESH, after=2), {'state': 'closed'})

    def test_direct_view_never_replays_on_leave_or_forget(self):
        self.direct_tablet()
        self.tablet_receipt(lambda: self.project('show'), 2)
        self.call('leave', 'tablet', viewer=FRESH)
        self.assertEqual(self.hello(zone='tablet'), {'state': 'connect'})
        self.assertEqual(self.call('listen', 'tablet', viewer=VIEWER, after=0), dict(state='ready', revision=2))
        self.assertEqual(self.call('listen', 'tablet', viewer=VIEWER, after=2)['state'], 'idle')
        self.assertEqual(self.call('forget', 'tablet', owner=OWNER)['state'], 'ok')
        self.assertEqual(self.call('listen', 'tablet', viewer=VIEWER, after=2), {'state': 'closed'})
        self.assertEqual(self.hello(zone='tablet')['state'], 'match')

    def test_manual_temporary_and_tv_links_never_grant_tablet_projection(self):
        self.pending()
        self.hello()
        self.call('listen', viewer=VIEWER, after=2)
        self.assertEqual(self.project()['state'], 'offline')
        self.pending(zone='tablet', temporary=True)
        self.hello(zone='tablet', temporary=True, viewer=FRESH)
        self.call('listen', 'tablet', viewer=FRESH, after=2)
        self.assertEqual(self.project('show'), dict(state='unavailable', controller='none'))
        self.call('stop', 'tablet', host=HOST)
        self.call('start', 'tablet', host=HOST, code='12345678')
        verify = self.call('join', 'tablet', viewer=FRESH, code='12345678')['verify']
        self.tablet_receipt(lambda: self.call('approve', 'tablet', host=HOST, verify=verify), 1, 'ready')
        self.assertEqual(self.project('show'), dict(state='unavailable', controller='none'))

    def test_temporary_does_not_write_or_survive_disconnect(self):
        self.hello(temporary=True)
        self.assertTrue(self.presence()['home']['tv']['temporary'])
        self.assertEqual(self.claim(), 'ok')
        self.assertEqual(self.hello(), {'state': 'manual'})
        self.assertEqual(self.hello(temporary=True), {'state': 'connect'})
        self.assertEqual(self.call('leave', viewer=VIEWER), {'state': 'closed'})
        self.assertEqual(self.hello(temporary=True)['state'], 'match')
        self.assertEqual(self.claim('resume'), 'expired')
        self.assertFalse(self.seals)
        self.assertFalse(list(self.folder.iterdir()))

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

    def test_eight_hour_ceiling_even_with_fresh_heartbeats(self):
        self.pending()
        self.hello()
        self.room.wait = 0
        for self.now in range(0, 8 * 3600, 40):
            self.call('listen', viewer=VIEWER, after=2)
            self.assertTrue(self.call('check', host=HOST)['connected'])
        self.now = 8 * 3600
        self.assertEqual(self.call('listen', viewer=VIEWER, after=2), {'state': 'closed'})
        self.assertEqual(self.hello(), {'state': 'remembered'})
        self.assertEqual(self.claim('resume'), 'ok')
        self.assertEqual(self.call('forget', owner=OWNER), {'state': 'ok'})
        self.assertEqual(self.hello()['state'], 'match')

    def test_expiry_of_pending_unacknowledged_and_saved_devices(self):
        self.pending(until=1800000200)
        self.now = 60
        self.assertEqual(self.call('check', host=HOST), {'state': 'expired'})
        self.assertEqual(self.hello(), {'state': 'remembered'})
        self.assertEqual(self.claim('resume'), 'ok')
        self.assertEqual(self.hello(), {'state': 'connect'})
        self.now += 30
        self.assertFalse(self.call('check', host=HOST)['connected'])
        self.call('listen', viewer=VIEWER, after=0)
        self.now += 15
        self.assertEqual(self.call('check', host=HOST), {'state': 'expired'})
        self.now = 190
        self.assertEqual(self.hello(), {'state': 'remembered'})
        tag = self.presence()['home']['tv']['tag']
        self.now = 200
        self.assertEqual(self.claim('resume', tag=tag), 'expired')
        self.assertEqual(self.presence()['home']['tv'], {'saved': False})
        self.restart()
        self.assertEqual(self.hello()['state'], 'match')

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


if __name__ == '__main__':
    unittest.main()
