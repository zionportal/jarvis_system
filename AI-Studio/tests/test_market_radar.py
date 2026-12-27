"""Offline checks of the market cache, retries, privacy, scheduling and relay size."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bridge'))
import market_radar as mr


class RadarTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.now = 1798322000
        self.seen = []
        self.bad = set()
        self.service = self.open()

    def open(self):
        def protect(raw, decrypt=False):
            if decrypt:
                self.assertTrue(raw.startswith(b'locked'))
                return raw[6:][::-1]
            return b'locked' + raw[::-1]
        obj = mr.Radar(self.temp.name, protect, self.collect, lambda: self.now)
        self.addCleanup(obj.workers.shutdown)
        return obj

    def collect(self, source):
        self.seen.append(source)
        if source in self.bad:
            raise ValueError('irrelevant provider failure')
        return [dict(title=t, url='https://trends.google.com/'+str(i), detail='report',
                     publishedAt=mr.stamp(self.now)) for i, t in enumerate(('Shoes', 'Tool kits'))]

    def query(self, op='read', **kwargs):
        return self.service.handle(json.dumps(dict(op=op, **kwargs)))

    def settle(self):
        # A queued barrier for each in-flight lookup, without any provider or wall-clock waits.
        self.service.workers.shutdown()
        self.service = self.open()
        return self.query()['sources']

    def start(self):
        self.assertEqual(sum(s['pending'] for s in self.query()['sources']), 7)
        return self.settle()

    def test_initial_idle_restore_and_ttl(self):
        self.service.maintain()
        self.assertFalse(self.seen)
        data = self.start()
        self.assertEqual(len(data), 8)
        self.assertNotIn('x', self.seen)
        self.assertEqual(len(self.seen), 7)
        self.assertNotIn(b'Tool kits', self.service.path.read_bytes())
        self.assertEqual(self.query('refresh', id='trends')['notice'], 'recent')
        self.now += 12 * 3600
        self.service.maintain()
        self.service.maintain()
        self.assertEqual(self.settle()[0]['lastCheck'], mr.stamp(self.now))
        self.assertEqual(len(self.seen), 8)

    def test_failure_preserves_snapshot_without_erasing_last_check(self):
        first = self.start()[0]
        self.bad.add('trends')
        self.now += 601
        self.query('refresh', id='trends')
        row = self.settle()[0]
        self.assertTrue(row['failed'])
        self.assertEqual(row['lastCheck'], first['lastCheck'])
        self.assertEqual(row['signals'], first['signals'])
        self.assertEqual(row['nextCheck'], mr.stamp(self.now + 900))
        self.now += 900
        self.bad.clear()
        self.service.maintain()
        self.assertFalse(self.settle()[0]['failed'])
        self.now += 3 * 86400
        self.assertFalse(self.query()['sources'][0]['signals'])

    def test_highlight_only_new_arrivals_after_a_baseline(self):
        first = self.start()[0]
        self.assertFalse(any(s['fresh'] for s in first['signals']))
        self.now += 601
        self.service.collect = lambda source: self.collect(source) + [
            dict(title='New', url='https://trends.google.com/3', detail='report', publishedAt=mr.stamp(self.now))]
        self.query('refresh', id='trends')
        new = self.settle()[0]
        self.assertEqual([s['title'] for s in new['signals'] if s['fresh']], ['New'])
        self.assertEqual(new, self.query()['sources'][0])

    def test_edit_and_stale_device_protection(self):
        self.start()
        data = dict(id='trends', revision=1, watchlist=['tool kits'], hours=72, enabled=True, next=self.now + 1800)
        row = self.query('configure', **data)['sources'][0]
        self.assertTrue(row['signals'][0]['match'])
        self.assertEqual(row['signals'][0]['title'], 'Tool kits')
        self.assertEqual(row['nextCheck'], mr.stamp(self.now+1800))
        self.assertEqual(self.query('configure', **data), {'conflict': True})
        self.assertEqual(len(self.seen), 7)
        with self.assertRaises(ValueError):
            self.query('configure', **dict(data, revision=2, next=self.now - 1))
        self.query('configure', **dict(data, revision=2, enabled=False, next=None))
        self.now += 10000
        self.assertEqual(self.query('refresh', id='trends')['notice'], 'paused')
        self.assertIsNone(self.settle()[0]['nextCheck'])
        self.assertEqual(len(self.seen), 7)

    def test_review_capture_is_local_and_idempotent(self):
        self.start()
        data = dict(id='x', revision=1, title='Question', detail='Unverified', url='https://x.com/explore')
        first = self.query('capture', **data)['sources'][6]
        self.assertEqual(first['lastCheck'], mr.stamp(self.now))
        self.assertTrue(first['signals'][0]['manual'])
        self.assertTrue(self.query('capture', **data)['conflict'])
        self.query('capture', **dict(data, revision=2))
        self.now += 70
        reviewed = self.query('review', id='x', revision=3)['sources'][6]
        self.assertEqual(reviewed['lastCheck'], mr.stamp(self.now))
        self.assertEqual(len(reviewed['signals']), 1)
        self.assertEqual(len(self.seen), 7)

    def test_strict_action_allowlist(self):
        for obj in [None, [], {}, {'op':'read','url':'https://example.com'}, {'op':'refresh','id':'x'},
                    {'op':'refresh','id':'foo'}, {'op':'configure','id':'bing','revision':1,'enabled':True,
                    'next':None,'hours':1,'watchlist':[]}, {'op':'review','id':'x','revision':True}]:
            with self.assertRaises(ValueError):
                mr.parse(json.dumps(obj))
        for bad in ('https://x.com.evil.org/', 'https://user@x.com/', 'http://x.com/', 'https://x.com/?token=private',
                    'https://evil.org/', 'https://twitter.com\\@evil.org/'):
            with self.assertRaises(ValueError):
                self.query('capture', id='x', revision=1, title='Test', detail='', url=bad)
        self.assertFalse(self.service.path.exists())

    def test_bounded_transport(self):
        rows = mr.initial(self.now)
        for row in rows.values():
            row['watchlist'] = ['雪'*38+str(n) for n in range(8)]
            row['feed'] = [dict(title='雪'*200, url='https://example.org/'+'a'*990, detail='雪'*160,
                                publishedAt=mr.stamp(self.now)) for _ in range(10)]
        result = dict(sources=[mr.project(key, row, self.now, False) for key, row in rows.items()])
        self.assertLess(len(json.dumps(result, ensure_ascii=False).encode()), 47000)


if __name__ == '__main__':
    unittest.main()
