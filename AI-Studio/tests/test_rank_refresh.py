"""Synthetic refresh tests: no provider network, keys, or real private data."""
import copy
import datetime as dt
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bridge'))
import rank_refresh as rr
import search_console as sc

DAY = dt.date(2026, 12, 26)
SITE = 'https://example.com/'
MARKET = 'River City, Georgia, United States'
TERMS = {'coastal guide': 'coastal guide', 'beach photos': 'beach photos'}
TOP = ['news.example.net', 'www.example.com', 'docs.example.org', 'forum.example.co', 'papers.example.edu']
CROSS_TOP = ['news.example.net', 'docs.example.org', 'archive.example.info', 'forum.example.co', 'papers.example.edu']


def seed(day='2026-12-19'):
    rows = [dict(term=term, position=2, title='Example result', second=None, depth=20,
                 top=TOP[:], history=[dict(day='2026-12-01', position=5, source='serpclean')])
            for term in TERMS.values()]
    rows[0]['crossCheck'] = dict(source='serpapi', day=day, depth=8, position=None, top=CROSS_TOP[:])
    return dict(source='serpclean', site=SITE, market=MARKET, device='desktop', day=day, rows=rows)


def protect(data, decrypt=False):
    # A reversible test double demonstrates every disk read/write goes through
    # the injected protector; it is not real Windows DPAPI encryption.
    if decrypt:
        if not data.startswith(b'protected:'):
            raise ValueError('not protected')
        return data[len(b'protected:'):][::-1]
    return b'protected:' + data[::-1]


class FakeDate(dt.date):
    @classmethod
    def today(cls):
        return cls(DAY.year, DAY.month, DAY.day)


class FakeDateTime(dt.datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 26, 12, 0, tzinfo=tz)


class DeferredThread:
    pending = []

    def __init__(self, target, args, **kwargs):
        self.target, self.args = target, args

    def start(self):
        self.pending.append((self.target, self.args))

    @classmethod
    def run_one(cls):
        target, args = cls.pending.pop(0)
        target(*args)


class RankRefreshTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.seed = seed()
        self.info = {'site': SITE}
        self.requests = []
        self.account = dict(plan_name='Free', plan_monthly_price=0, plan_searches_left=100,
                            total_searches_left=100, searches_per_month=100)
        self.fail_second = False
        self.fake_dt = types.SimpleNamespace(date=FakeDate, datetime=FakeDateTime,
                                             timedelta=dt.timedelta, timezone=dt.timezone)
        self.patchers = [mock.patch.object(rr, 'dt', self.fake_dt),
                         mock.patch.object(rr.threading, 'Thread', DeferredThread),
                         mock.patch.object(rr, '_key', return_value='synthetic-key'),
                         mock.patch.object(rr, '_get', side_effect=self.provider)]
        for patcher in self.patchers:
            patcher.start()
            self.addCleanup(patcher.stop)
        DeferredThread.pending.clear()
        rr._RUNNING.clear()
        self.addCleanup(rr._RUNNING.clear)
        self.addCleanup(DeferredThread.pending.clear)

    def provider(self, key, operation, **params):
        self.assertEqual(key, 'synthetic-key')
        self.requests.append((operation, params))
        if operation == 'account':
            return copy.deepcopy(self.account)
        if self.fail_second and params['q'] == 'beach photos':
            raise TimeoutError('simulated provider failure')
        expected = dict(engine='google', device='desktop', google_domain='google.com',
                        gl='us', hl='en', location=MARKET, q=params['q'])
        self.assertEqual(params, expected)
        hosts = TOP if params['q'] in TERMS.values() else [TOP[0], 'example.com', *TOP[2:]]
        return dict(search_metadata={'status': 'Success', 'created_at': '2026-12-26 12:00:00 UTC'},
                    search_parameters={**expected, 'location_used': MARKET},
                    related_searches=[
                        {'query': params['q']}, {'query': 'Coastal  trail access', 'link': 'https://example.org'},
                        {'query': 'Coastal trail access'}, {'query': 'name@example.org'}, {'query': '<script>'},
                        {'query': 'https://example.org'}, {'query': None}, {}, 'malformed'],
                    organic_results=[dict(position=i, link='https://' + host + '/', title='Result')
                                     for i, host in enumerate(hosts, 1)])

    def latest(self, current=None):
        return rr.latest(self.home, 'synthetic_root', current or self.seed, self.info, TERMS, protect, sc.organic)

    def cache(self):
        path, = self.home.glob('organic-*.dpapi')
        raw = path.read_bytes()
        self.assertTrue(raw.startswith(b'protected:'))
        self.assertNotIn(b'coastal guide', raw)
        return json.loads(protect(raw, decrypt=True))

    def test_fresh_never_calls_provider(self):
        current = seed('2026-12-20')
        result = self.latest(current)
        self.assertEqual(result['update'], {'state': 'current', 'due': '2026-12-27'})
        self.assertEqual(result['rows'][0]['crossCheck'], current['rows'][0]['crossCheck'])
        self.assertFalse(self.requests)
        self.assertFalse(DeferredThread.pending)
        self.assertFalse(list(self.home.iterdir()))

    def test_due_batch_coalesces_and_survives_restart(self):
        first = self.latest()
        second = self.latest()
        self.assertEqual(first['update']['state'], 'checking')
        self.assertEqual(second['update']['state'], 'checking')
        self.assertEqual(len(DeferredThread.pending), 1)
        self.assertFalse(self.requests)
        DeferredThread.run_one()
        stored = self.cache()
        self.assertEqual(stored['state'], 'current')
        self.assertEqual(stored['report']['source'], 'serpapi')
        self.assertEqual(stored['report']['day'], DAY.isoformat())
        self.assertEqual([x[0] for x in self.requests], ['account', 'search', 'search'])
        for row in stored['report']['rows']:
            self.assertEqual(row['history'][-1], dict(day='2026-12-19', position=2, depth=20, source='serpclean'))
        # New invocation simulates a restarted process using only the encrypted cache.
        rr._RUNNING.clear()
        self.requests.clear()
        again = self.latest()
        self.assertEqual(again['source'], 'serpapi')
        self.assertEqual(again['relatedSearches'],
                         [dict(term=t, queries=['Coastal trail access']) for t in TERMS.values()])
        self.assertNotIn('relatedSearches', stored['report'])  # older readers keep their rank history
        self.assertEqual(again['update'], {'state': 'current', 'due': '2027-01-02'})
        self.assertFalse(self.requests)
        self.assertFalse(DeferredThread.pending)

    def test_partial_failure_keeps_the_complete_prior_report(self):
        self.fail_second = True
        self.latest()
        DeferredThread.run_one()
        stored = self.cache()
        self.assertEqual(stored['state'], 'unavailable')
        self.assertEqual(stored['report'], self.seed)
        self.assertFalse(stored.get('related'))
        self.assertEqual(stored['report']['rows'][0]['crossCheck'], self.seed['rows'][0]['crossCheck'])
        self.assertEqual(stored['due'], '2027-01-02')
        self.assertEqual([x[0] for x in self.requests], ['account', 'search', 'search'])
        self.requests.clear()
        recovered = self.latest()
        self.assertEqual(recovered['rows'], sc.organic(self.seed, self.info, TERMS)['rows'])
        self.assertEqual(recovered['update']['state'], 'unavailable')
        self.assertFalse(self.requests)

    def test_paid_and_reserve_guard_before_any_search(self):
        for changes, expected in [({'plan_name': 'Paid', 'plan_monthly_price': 10}, 'paused'),
                                  ({'plan_searches_left': 51, 'total_searches_left': 51}, 'limited'),
                                  ({'plan_searches_left': 52, 'total_searches_left': 52}, 'current')]:
            with self.subTest(changes=changes):
                for path in self.home.glob('*.dpapi'):
                    path.unlink()
                self.requests.clear()
                self.account.update(dict(plan_name='Free', plan_monthly_price=0, plan_searches_left=100,
                                         total_searches_left=100, searches_per_month=100))
                self.account.update(changes)
                self.latest()
                DeferredThread.run_one()
                self.assertEqual(self.cache()['state'], expected)
                self.assertEqual([x[0] for x in self.requests],
                                 ['account', 'search', 'search'] if expected == 'current' else ['account'])

    def test_corrupt_protected_cache_fails_closed(self):
        path = rr._cache_path(self.home, 'synthetic_root', self.seed)
        path.write_bytes(b'not a protected cache')
        result = self.latest()
        self.assertEqual(result['update']['state'], 'unavailable')
        self.assertFalse(self.requests)
        self.assertFalse(DeferredThread.pending)

    def project(self):
        item = dict(term='City trail in River City, GA', position=1, url=SITE+'old/',
                    depth=8, top=[TOP[1], TOP[0], *TOP[2:]], monthly=0)
        item['local'] = dict(term='City trail', position=None, url='', depth=7,
                             top=CROSS_TOP, monthly=15)
        review = dict(source='serpapi', site=SITE, market=MARKET, device='desktop',
                      day='2026-12-19', rows=[item],
                      volume=dict(source='google-ads', provider='itseo', months=12,
                                  market=MARKET, checkedAt='2026-12-17'))
        return dict(account='workspace', site=SITE, checkedAt='2026-12-03',
                    start='2026-11-01', end='2026-11-28', pages=[],
                    matches=[dict(term=t, url='') for t in TERMS.values()],
                    organic=self.seed, opportunityReview=review,
                    refreshOrganic=True, refreshOpportunities=True, backgroundRanks=True)

    def configure(self, **projects):
        (self.home / 'search-projects.json').write_text(json.dumps(projects))

    def maintain(self):
        sc.maintain_ranks(self.home, lambda root, data: root.startswith('ok_'), protect)

    def status(self):
        return json.loads(protect((self.home / 'rank-status.dpapi').read_bytes(), decrypt=True))['projects']

    def observe(self):
        def offline(_):
            raise PermissionError()
        return sc.read(self.home, 'ok_one', offline, protect)

    def test_briefing_reads_due_and_updated_groups_without_provider_or_queue(self):
        self.configure(ok_one=self.project())
        def brief():
            return sc.read(self.home, 'ok_one', lambda _: self.fail('Unexpected Google request'),
                           protect, saved_only=True)
        initial = brief()
        self.assertNotIn('savedAt', initial['organic']['update'])
        self.assertEqual(initial['organic']['day'], '2026-12-19')
        self.assertEqual(initial['opportunityReview']['day'], '2026-12-19')
        self.assertFalse(self.requests)
        self.assertFalse(DeferredThread.pending)
        self.assertFalse((self.home / 'rank-budget.dpapi').exists())
        self.maintain()
        self.assertEqual(brief()['organic']['update']['state'], 'checking')
        self.assertEqual(len(DeferredThread.pending), 2)
        DeferredThread.run_one()
        DeferredThread.run_one()
        self.requests.clear()
        updated = brief()
        for group in ('organic', 'opportunityReview'):
            self.assertEqual(updated[group]['day'], DAY.isoformat())
            self.assertEqual(updated[group]['update']['savedAt'], '2026-12-26T12:00:00Z')
            self.assertEqual(brief()[group]['update'], updated[group]['update'])
            self.assertEqual(updated[group]['rows'][0]['history'][-1]['day'], '2026-12-19')
        self.assertFalse(self.requests)
        self.assertFalse(DeferredThread.pending)

    def test_unattended_comparison_coalesces_with_live_read_and_preserves_volume(self):
        project = self.project()
        both = project['organic']['rows']
        both[1]['crossCheck'] = dict(both[0]['crossCheck'], position=3, depth=9,
                                     top=[TOP[0], TOP[2], TOP[1], *TOP[3:]])
        self.configure(ok_one=project)
        self.maintain()
        self.maintain()
        self.assertEqual(self.observe()['opportunityReview']['update']['state'], 'checking')
        self.assertEqual(len(DeferredThread.pending), 2)
        self.assertEqual(len(self.requests), 0)
        DeferredThread.run_one()
        DeferredThread.run_one()
        after = self.observe()
        tracked = after['organic']
        self.assertEqual(tracked['source'], 'serpapi')
        self.assertEqual(tracked['rows'][1]['history'][-1],
                         dict(day='2026-12-19', position=3, depth=9, source='serpapi'))
        self.assertIsNone(tracked['rows'][0]['history'][-1]['position'])
        new = after['opportunityReview']
        self.assertEqual(new['volume'], project['opportunityReview']['volume'])
        self.assertEqual(new['day'], DAY.isoformat())
        self.assertEqual(new['update'], dict(state='current', due='2027-01-02'))
        phrase = new['rows'][0]
        self.assertEqual(phrase['history'][0]['position'], 1)
        self.assertEqual(phrase['position'], 2)
        self.assertEqual(phrase['url'], SITE)
        self.assertEqual(phrase['monthly'], 0)
        self.assertEqual(phrase['local']['monthly'], 15)
        self.assertIsNone(phrase['local']['history'][0]['position'])
        self.assertEqual(phrase['local']['history'][0]['depth'], 7)
        self.assertEqual([p['q'] for k, p in self.requests if k == 'search'],
                         [*TERMS.values(), phrase['term'], phrase['local']['term']])
        self.requests.clear()
        self.maintain()
        self.assertFalse(self.requests or DeferredThread.pending)
        status, = self.status().values()
        self.assertEqual(status['opportunityReview']['count'], 2)
        self.assertEqual(status['organic']['due'], '2027-01-02')
        project['opportunityReview']['rows'][0]['local']['monthly'] = 25
        self.configure(ok_one=project)
        refreshed = self.observe()['opportunityReview']['rows'][0]['local']
        self.assertEqual(refreshed['monthly'], 25)
        self.assertEqual(refreshed['position'], 2)

    def test_opt_in_is_per_project_and_rechecked_before_use(self):
        project = self.project()
        self.configure(ok_disabled=dict(project, backgroundRanks=False), denied=project,
                       ok_bad={'backgroundRanks': True, 'refreshOrganic': True},
                       ok_one=dict(project, refreshOpportunities=False))
        self.maintain()
        self.assertEqual(len(self.status()), 3)
        self.assertEqual(len(DeferredThread.pending), 1)
        self.configure(ok_one=dict(project, backgroundRanks=False))
        DeferredThread.run_one()
        self.assertEqual(self.requests, [])
        self.maintain()
        self.assertFalse(DeferredThread.pending)

    def test_shared_meter_lag_cannot_spend_the_reserve(self):
        self.account.update(plan_searches_left=53, total_searches_left=53,
                            plan_renewal_date='2027-01-05')
        first = dict(self.project(), refreshOpportunities=False)
        self.configure(ok_one=first, ok_two=first)
        self.maintain()
        DeferredThread.run_one()
        DeferredThread.run_one()
        self.maintain()
        self.assertEqual(sum(k == 'search' for k, _ in self.requests), 2)
        self.assertEqual({s['organic']['state'] for s in self.status().values()}, {'limited', 'current'})
        self.assertFalse(DeferredThread.pending)

    def test_bad_result_never_partially_replaces_a_pair(self):
        project = dict(self.project(), refreshOrganic=False)
        self.configure(ok_one=project)
        def wrong(key, operation, **params):
            value = self.provider(key, operation, **params)
            if params.get('q') == 'City trail':
                value['organic_results'][1]['link'] = SITE+'private/?token=fixture'
            return value
        with mock.patch.object(rr, '_get', side_effect=wrong):
            self.maintain()
            DeferredThread.run_one()
        previous = self.observe()['opportunityReview']
        self.assertEqual(previous['rows'], project['opportunityReview']['rows'])
        self.assertEqual(previous['update'], dict(state='unavailable', due='2027-01-02'))
        self.assertFalse(DeferredThread.pending)
        for path in self.home.glob('*.dpapi'):
            self.assertNotIn(b'token=fixture', protect(path.read_bytes(), decrypt=True))

    def test_invalid_history_and_duplicate_tracked_phrase_do_not_queue(self):
        project = dict(self.project(), refreshOrganic=False)
        item = project['opportunityReview']['rows'][0]
        item['history'] = [dict(source='serpapi', day='2026-12-01', position=22, depth=8)]
        self.configure(ok_one=project)
        self.maintain()
        self.assertNotIn('opportunityReview', self.observe())
        del item['history']
        item['term'] = 'Beach photos in River City, GA'
        item['local']['term'] = 'Beach photos'
        self.configure(ok_one=project)
        self.maintain()
        self.assertEqual(self.observe()['opportunityReview']['update']['state'], 'paused')
        self.assertFalse(DeferredThread.pending or self.requests)


if __name__ == '__main__':
    unittest.main()
