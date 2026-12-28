"""Signed local Events preview with in-memory Home bindings and synthetic receipts."""
from contextlib import redirect_stderr, redirect_stdout
import io
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bridge'))
import screen_pair as pair
import tablet
with patch.dict(os.environ, {'LOCALAPPDATA': '.'}), patch.dict(sys.modules, {
    name: Mock() for name in ('google_consent', 'cabinet_files', 'market_radar', 'roku_updates',
                              'search_console', 'mail_content', 'local_speech', 'account_store', 'cloud_storage')
}):
    import jupiter

OWNER = 'c' * 64
HOSTS = {'tv': 'a' * 32, 'tablet': 'b' * 32}
VIEWERS = {'tv': 'd' * 64, 'tablet': 'e' * 64}
READY = dict(op='presence', owner=OWNER, hosts=HOSTS, desk='ready', events='ready')
EMPTY = dict(laptop=False, tv=False, tablet=False)
SAMPLE = dict(kind='calendar', title='Events', subtitle='Sample data · Design review', sections=[
    dict(title='2:30 PM', subtitle='30 min', lines=['Content planning']),
    dict(title='3:45 PM', subtitle='45 min', lines=['Review the campaign']),
    dict(title='5:00 PM', subtitle='30 min', lines=['Record the podcast'])])


class Events(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.room = pair.Invitations(wait=0, clock=lambda: self.now, wall=lambda: self.now)
        for zone in pair.ZONES:
            device = HOSTS[zone] * 2
            self.room.saved[zone] = dict(device=device, owner=OWNER, until=1000)
            self.assertEqual(self.call(op='hello', zone=zone, device=device, viewer=VIEWERS[zone],
                                       temporary=False, until=1000), {'state': 'connect'})
            self.assertEqual(self.listen(zone, 0), dict(state='ready', revision=2))
            self.assertEqual(self.listen(zone, 2)['state'], 'idle')
            tag = self.call(op='presence', owner=OWNER, hosts={})['home'][zone]['tag']
            self.assertEqual(self.call(op='resume', zone=zone, host=HOSTS[zone],
                                       tag=tag, owner=OWNER), {'state': 'ok'})

    def call(self, **msg):
        return self.room.handle(json.dumps(msg), 'https://studio.test')

    def listen(self, zone, after):
        return self.call(op='listen', zone=zone, viewer=VIEWERS[zone], after=after)

    def claim(self):
        self.assertNotIn('events', self.call(**READY))
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='ready'))
        self.assertEqual(self.room.events('preview'), dict(EMPTY, state='requested'))
        ticket = self.call(**READY)['events']
        self.assertRegex(ticket, r'^[0-9a-f]{32}$')
        self.assertNotIn('events', self.call(**READY))
        self.assertEqual(self.room.events('preview'), dict(EMPTY, state='opening'))
        for zone in pair.ZONES:
            self.assertEqual(self.listen(zone, 2)['state'], 'idle')
        return dict(READY, desk='busy', events=ticket)

    def test_screen_context_is_an_ephemeral_allowlist(self):
        query = dict(op='presence', owner=OWNER, hosts=HOSTS, desk='busy')
        for value in ('private user text', ['campaign'], None):
            with self.assertRaises(ValueError):
                self.call(**query, view=value)
        self.call(**self.claim())
        for zone in pair.ZONES:
            self.listen(zone, 2)
        self.listen('tv', 3)
        self.call(**query, view='events-focus')
        self.assertEqual(self.room.screen_context(), dict(version=1, observed=0,
            views=dict(laptop='events-focus', tv='events-sample', tablet='pending')))
        self.listen('tablet', 3)
        self.call(**query, view='events-columns')
        self.assertEqual(self.room.screen_context()['views'],
                         dict(laptop='events-columns', tv='events-sample', tablet='events-sample'))
        self.room.rows['tv']['frame']=dict(SAMPLE, title='Private appointment')
        self.room.rows['tablet']['frame']=dict(SAMPLE, kind='mail', title='Private sender')
        self.assertEqual(self.room.screen_context()['views'],
                         dict(laptop='events-columns', tv='withheld', tablet='withheld'))
        self.call(**query)
        self.assertEqual(self.room.screen_context()['views']['laptop'], 'busy')
        self.now = pair.FRESH_SECONDS
        self.assertEqual(self.room.screen_context()['views'],
                         dict(laptop='unknown', tv='quiet', tablet='quiet'))
        self.now = 50
        self.assertEqual(self.room.screen_context()['views'],
                         dict(laptop='unknown', tv='offline', tablet='offline'))

    def test_review_clock_and_live_measurements(self):
        self.now = 1.25
        self.call(**READY)
        self.room.events('preview')
        offer = self.call(**READY)
        self.assertEqual(offer['reviewClock'], [1, 250])
        self.now += 2.25
        self.call(**dict(READY, desk='busy', events=offer['events']))
        for zone in pair.ZONES:
            self.assertEqual(self.listen(zone, 2)['reviewClock'], [1, 2500])
        geom = [0, 1, 1280, 800, 21500, 28, 182, 806, 580, 851, 182, 395, 580]
        msg = dict(op='presence', owner=OWNER, hosts=HOSTS, desk='busy', view='events-focus')
        self.call(**msg, geometry=geom)
        for zone in pair.ZONES:
            self.call(op='listen', viewer=VIEWERS[zone], zone=zone, after=3,
                      geometry=[0, 1] if zone == 'tv' else geom)
        self.now += 3
        self.assertEqual(self.room.review_context()['samples'],
                         dict(tv=[3, 0, 1], laptop=[3, *geom], tablet=[3, *geom]))
        self.assertNotIn('geometry', json.dumps(self.room.screen_context()))
        for invalid in [None, [], [0, 1], [1, 1, 320, 160, 15000, 0, 0, 80, 60],
                        [*geom[:-1], 'title'], [*geom[:-1], True], [*geom[:-1], 801], [*geom, 4]]:
            with self.assertRaises(ValueError):
                self.call(**msg, geometry=invalid)
        self.call(**dict(msg, view='campaign'))
        self.assertNotIn('laptop', self.room.review_context()['samples'])
        self.room._blank(self.room.rows['tv'])
        self.assertNotIn('tv', self.room.review_context()['samples'])
        self.now += 28
        self.assertEqual(self.room.review_context()['samples'], {})

    def test_exact_sample_three_distinct_receipts_and_expiry(self):
        ack = self.claim()
        self.call(**ack)
        self.call(**ack)
        for zone in pair.ZONES:
            self.assertEqual(self.listen(zone, 2), dict(state='show', frame=SAMPLE, page=0, revision=3, reviewClock=[0, 0]))
        self.assertEqual(self.room.events('status'), dict(state='opening', laptop=True, tv=False, tablet=False))
        self.listen('tablet', 3)
        self.now = 5
        self.assertEqual(self.room.events('status'), dict(state='partial', laptop=True, tv=False, tablet=True))
        self.listen('tv', 3)
        self.assertEqual(self.room.events('status'), dict(state='showing', laptop=True, tv=True, tablet=True))
        self.assertEqual(self.room.roy('expand')['state'], 'unavailable')
        # Keep the original clients alive without prolonging the preview.
        for self.now in range(20, 300, 20):
            for zone in pair.ZONES:
                self.call(op='check', zone=zone, host=HOSTS[zone])
                self.assertEqual(self.listen(zone, 3)['state'], 'idle')
        self.now = 300
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='expired'))
        self.assertNotIn('links', self.room.events_report)
        for zone in pair.ZONES:
            self.assertEqual(self.listen(zone, 3), dict(state='clear', revision=4))
            self.listen(zone, 4)
        self.call(**ack)
        self.call(**READY)
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='ready'))

    def test_reject_malformed_presence_and_commands(self):
        for updates in (dict(desk='busy'), dict(events='f' * 32), dict(events=1), dict(events=''),
                        dict(hosts={'tablet': HOSTS['tablet']}), dict(events='Z' * 32, desk='busy'),
                        dict(desk='busy', events='d' * 32, receipt=dict(id='c' * 32, state='opened')),
                        dict(frame=SAMPLE)):
            with self.assertRaises(ValueError):
                self.call(**dict(READY, **updates))
        for missing in ('owner', 'desk'):
            with self.assertRaises(ValueError):
                self.call(**{k: v for k, v in READY.items() if k != missing})
        with self.assertRaises(ValueError):
            self.room.events('preview ')

    def test_legacy_desk_and_roy_are_exclusive(self):
        self.assertEqual(self.room.events('preview')['state'], 'unavailable')
        self.call(**{k: v for k, v in READY.items() if k != 'events'})
        self.assertEqual(self.room.events('preview')['state'], 'busy')
        self.call(**READY)
        self.assertEqual(self.room.roy('expand')['state'], 'requested')
        self.assertEqual(self.room.events('preview')['state'], 'busy')
        result = self.call(**READY)
        self.assertIn('roy', result)
        self.assertNotIn('events', result)
        self.assertEqual(self.room.events('preview')['state'], 'busy')

    def test_idle_eligibility_timeout_and_wrong_handles(self):
        ack = self.claim()
        self.assertEqual(self.room.roy('expand')['state'], 'busy')
        self.call(**dict(ack, owner='1' * 64))
        self.call(**dict(ack, hosts=dict(HOSTS, tv='2' * 32)))
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='opening'))
        self.now = 20
        for zone in pair.ZONES:
            self.call(op='check', zone=zone, host=HOSTS[zone])
            self.listen(zone, 2)
        self.assertNotIn('events', self.call(**READY))
        self.now = 30
        self.call(**ack)
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='expired'))
        self.assertTrue(all('frame' not in row for row in self.room.rows.values()))

    def test_receipt_fails_closed_on_mismatch_and_revocation(self):
        ack = self.claim()
        self.call(**dict(ack, events='0' * 32 if ack['events'] != '0' * 32 else '1' * 32))
        self.call(**ack)
        self.assertTrue(all('frame' not in row for row in self.room.rows.values()))
        ack = self.claim()
        self.call(op='stop', zone='tv', host=HOSTS['tv'])
        self.call(**ack)
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='unavailable'))
        self.assertNotIn('frame', self.room.rows['tablet'])

    def test_new_content_before_ack_is_never_replaced(self):
        ack = self.claim()
        other = dict(kind='day', title='Another view', subtitle='', sections=[dict(title='One', lines=['Private'])])
        row = self.room.rows['tv']
        row.update(revision=3, receipt=3, frame=other)
        self.call(**ack)
        self.assertEqual(row['frame'], other)
        self.assertNotIn('frame', self.room.rows['tablet'])
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='expired'))

    def test_same_sample_from_another_revision_is_not_our_receipt(self):
        self.call(**self.claim())
        for zone in pair.ZONES:
            self.listen(zone, 3)
        self.room.rows['tv'].update(revision=4, receipt=4)
        self.assertEqual(self.room.events('status'), dict(state='partial', laptop=True, tv=False, tablet=True))

    def test_stale_desktop_cannot_queue_work(self):
        self.call(**READY)
        self.now = pair.FRESH_SECONDS
        self.assertEqual(self.room.events('preview'), dict(EMPTY, state='unavailable'))
        for zone in pair.ZONES:
            self.listen(zone, 2)
            self.call(op='check', zone=zone, host=HOSTS[zone])
        self.assertNotIn('events', self.call(**READY))

    def test_activity_withdraws_an_offer_before_claim_or_render(self):
        self.call(**READY)
        self.assertEqual(self.room.events('preview')['state'], 'requested')
        busy = dict(op='presence', owner=OWNER, hosts=HOSTS, desk='busy')
        self.assertNotIn('events', self.call(**busy))
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='expired'))
        ack = self.claim()
        self.call(**busy)
        self.call(**ack)
        self.assertEqual(self.room.events('status'), dict(EMPTY, state='expired'))
        self.assertTrue(all('frame' not in row for row in self.room.rows.values()))

    def test_an_unacknowledged_blank_or_temporary_link_cannot_be_used(self):
        for field, bad, good in (('temporary', True, False), ('receipt', 1, 2), ('revision', 3, 2)):
            self.room.rows['tablet'][field] = bad
            self.assertNotIn('events', self.call(**READY))
            self.assertIn(self.room.events('preview')['state'], ('busy', 'unavailable'))
            self.room.rows['tablet'][field] = good
            self.assertNotIn('events', self.call(**READY))


class Console(unittest.TestCase):
    def setUp(self):
        self.key = b'synthetic test input'
        self.enterContext(patch.object(tablet, '_bridge_key', return_value=self.key))
        self.conn = self.enterContext(patch.object(tablet, 'HTTPConnection')).return_value
        self.reply = self.conn.getresponse.return_value
        self.reply.status = 200

    def cli(self, *args):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err), patch.object(sys, 'stdin') as stdin:
            code = tablet.main(list(args))
            stdin.buffer.read.assert_not_called()
        self.assertNotIn('private', out.getvalue() + err.getvalue())
        return code, out.getvalue()

    def test_exact_signed_operations_loopback_and_replay(self):
        self.assertNotIn('desk-events', jupiter.ALLOWED)
        for cmd, op, state in (('events-status', 'status', 'ready'), ('preview-events', 'preview', 'requested')):
            result = dict(EMPTY, state=state)
            self.reply.read.return_value = json.dumps(result).encode()
            code, out = self.cli(cmd)
            self.assertEqual((code, json.loads(out)), (0, result))
            _, path, raw, headers = self.conn.request.call_args.args
            handler = object.__new__(jupiter.Handler)
            handler.server, handler.reply = Mock(key=self.key), Mock()
            handler.path, handler.headers = path, dict(headers, **{'Content-Length': str(len(raw))})
            with patch.object(jupiter, 'used', {}), patch.object(jupiter, 'screens') as screens:
                screens.events.return_value = result
                with self.assertRaises(ValueError):
                    jupiter.authorize(json.loads(raw), self.key)
                for ip, expected in (('192.0.2.1', 403), ('127.0.0.1', 200), ('127.0.0.1', 403)):
                    handler.client_address = (ip, 1)
                    handler.rfile = io.BytesIO(raw)
                    handler.do_POST()
                    self.assertEqual(handler.reply.call_args.args, (expected,))
                screens.events.assert_called_once_with(op)
                screens.roy.assert_not_called()

    def test_context_is_local_only_and_rejects_stale_or_arbitrary_labels(self):
        import time
        self.assertNotIn('desk-context', jupiter.ALLOWED)
        observed = int(time.time())
        labels = dict(tv='events-sample', tablet='withheld', laptop='events-columns')
        valid = dict(version=1, observed=observed, views=labels)
        self.reply.read.return_value = json.dumps(valid).encode()
        self.assertEqual(self.cli('screen-context')[0], 0)
        _, _, raw, _ = self.conn.request.call_args.args
        with patch.object(jupiter, 'used', {}):
            with self.assertRaises(ValueError):
                jupiter.authorize(json.loads(raw), self.key)
            self.assertEqual(jupiter.authorize(json.loads(raw), self.key, loopback=True),
                             ('desk-context', 'local', 'status'))
        for bad in [dict(valid, observed=observed-60), dict(valid, observed=observed+60),
                    dict(valid, views=dict(labels, tv='free form')), dict(valid, other='anything')]:
            self.reply.read.return_value = json.dumps(bad).encode()
            self.assertEqual(self.cli('screen-context'), (1, ''))

    def test_no_arguments_custom_messages_or_untrusted_output(self):
        for cmd in ('events-status', 'preview-events'):
            self.assertEqual(self.cli(cmd, 'private')[0], 2)
        self.conn.request.assert_not_called()
        for reply in (dict(EMPTY, state='showing'), dict(EMPTY, state='ready', data='private'),
                      dict(EMPTY, state='private'), dict(EMPTY, state='busy', laptop=1)):
            self.reply.read.return_value = json.dumps(reply).encode()
            self.assertEqual(self.cli('events-status'), (1, ''))


if __name__ == '__main__':
    unittest.main()
