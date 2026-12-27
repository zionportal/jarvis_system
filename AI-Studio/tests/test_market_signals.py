"""Offline Radar feed tests. No contacts with publishers or owner data."""
import io
import sys
import unittest
from datetime import datetime, timezone
from email.message import Message
from pathlib import Path
from unittest.mock import patch
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bridge'))
import market_signals as signals


NOW = datetime(2026, 12, 27, 3, 30, tzinfo=timezone.utc)
US = 'https://trends.google.com/trending/rss?geo=US'
PIN = 'https://newsroom.pinterest.com/en-us/news/test-report'


def rss(*items, channel=US):
    return (f'<rss xmlns:ht="https://trends.google.com/trending/rss"><channel>'
            f'<link>{channel}</link>{"".join(items)}</channel></rss>').encode()


def item(title='New report', url=PIN, date='Sat, 26 Dec 2026 19:20:00 -0800',
         traffic='2,000+', extra=''):
    return (f'<item><title>{escape(title)}</title><link>{escape(url)}</link>'
            f'<pubDate>{date}</pubDate><ht:approx_traffic>{escape(traffic)}</ht:approx_traffic>'
            f'{extra}</item>')


class FeedTest(unittest.TestCase):
    def test_trending_queries_use_publisher_traffic_and_never_follow_news(self):
        data = rss(item('  C++   & tea? ', url='http://example.org/',
                        extra='<ht:news_item_url>https://example.org/</ht:news_item_url>'),
                   item('c++ & tea?'), item('Other', traffic='estimated monthly sales: 42'))
        rows = signals._parse('trends', data, NOW)
        self.assertEqual(rows[0], {
            'title': 'C++ & tea?',
            'url': 'https://trends.google.com/trends/explore?geo=US&q=C%2B%2B+%26+tea%3F',
            'detail': 'Google Trends · US trending searches · Approximate traffic 2,000+',
            'publishedAt': '2026-12-27T03:20:00Z',
        })
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1]['detail'], 'Google Trends · US trending searches')

    def test_editorial_sources_are_distinct_from_search_traffic(self):
        cases = {
            'pinterest': (PIN, 'Pinterest Newsroom'),
            'google': ('https://blog.google/products-and-platforms/products/search/sample/', 'Google Search'),
            'bing': ('https://blogs.bing.com/search/2026/6/New-Search/', 'Bing Search'),
            'youtube': ('https://blog.youtube/culture-and-trends/example/', 'YouTube Insider'),
            'instagram': ('https://about.fb.com/news/2026/12/new-feature/', 'Meta Newsroom'),
            'amazon': ('https://www.aboutamazon.com/news/retail/new-gifts?utm_source=rss', 'Amazon Retail'),
        }
        for source, (url, label) in cases.items():
            with self.subTest(source=source):
                date = 'Fri, 25 Dec 2026 00:00:00 ' + ('Z' if source == 'bing' else '-0000')
                data = rss(item('Gift trends', url, date), item('New name for same story', url, date))
                row, = signals._parse(source, data, NOW)
                self.assertEqual(row['publishedAt'], '2026-12-25T00:00:00Z')
                self.assertEqual(row['url'], url.split('?')[0])
                self.assertIn(label, row['detail'])
                self.assertNotIn('2,000+', row['detail'])
                self.assertNotIn('traffic', row['detail'])

    def test_amazon_excludes_unrelated_company_news(self):
        url = 'https://www.aboutamazon.com/news/retail/company'
        data = rss(item('New office', url), item('Best-selling gifts', url + '-two'))
        row, = signals._parse('amazon', data, NOW)
        self.assertEqual(row['title'], 'Best-selling gifts')
        self.assertIn('separate from Best Sellers', row['detail'])

    def test_only_fresh_timezone_aware_dates(self):
        data = rss(*(item(date=date) for date in (
            'Sun, 27 Dec 2026 04:00:00 GMT', 'Sat, 26 Dec 2026 20:30:00',
            'not a date', 'Thu, 24 Dec 2026 03:30:00 +0000')))
        self.assertEqual(signals._parse('trends', data, NOW), [])
        row, = signals._parse('pinterest', data, NOW)
        self.assertEqual(row['publishedAt'], '2026-12-24T03:30:00Z')
        old = rss(item(date='Mon, 01 Jun 2026 00:00:00 GMT'))
        self.assertEqual(signals._parse('pinterest', old, NOW), [])

    def test_priority_and_item_limit(self):
        data = rss(*(item(f'Update {n}', PIN + str(n)) for n in range(17)),
                   item('Pinterest Predicts', PIN, 'Thu, 24 Dec 2026 03:00:00 GMT'))
        rows = signals._parse('pinterest', data, NOW)
        self.assertEqual(len(rows), 10)
        self.assertEqual(rows[0]['title'], 'Pinterest Predicts')
        self.assertEqual(rows[1]['title'], 'Update 0')

    def test_external_and_ambiguous_links_rejected(self):
        data = rss(*(item(url=url) for url in (
            'javascript:alert(1)', 'https://127.0.0.1/en-us/news/a', PIN.replace('https:', 'http:'),
            PIN.replace('.com', '.com.evil.invalid'), PIN.replace('.com', '.com@evil.invalid'),
            PIN.replace('.com', '.com:443'), PIN.replace('news/', 'account/'),
            PIN + '/../inbox', PIN + '%2F..', PIN + '?next=https://example.com', PIN + '#fragment',
            PIN + '/\\example.com', PIN + '\n', PIN + 'a' * 1024,
        )))
        self.assertEqual(signals._parse('pinterest', data, NOW), [])

    def test_titles_and_markup(self):
        data = rss(item('a' * 199 + '🌊'), item('\u202emirrored'), item(' '), item('<img>'),
                   item().replace('New report', 'Before <a>markup</a>'),
                   item('  Good\n title ', extra='<description>Never import this</description>'))
        row, = signals._parse('pinterest', data, NOW)
        self.assertEqual(row['title'], 'Good title')
        self.assertNotIn('Never import', str(row))

    def test_malformed_documents_and_wrong_trend_region_fail_closed(self):
        for payload in (rss(item(), channel=US.replace('US', 'CA')), b'<html/>', b'<rss>', b'\xff',
                        b'<!DOCTYPE rss [<!ENTITY foo "data">]>' + rss(item()),
                        rss(item()).decode().encode('utf-16-le')):
            with self.subTest(payload=payload[:10]), patch.object(signals, '_download', return_value=payload):
                with self.assertRaises(signals.SignalError):
                    signals.collect('trends')


class Response(io.BytesIO):
    def __init__(self, body, status=200, kind='application/rss+xml', **headers):
        super().__init__(body)
        self.status = status
        self.headers = Message()
        self.headers['Content-Type'] = kind
        for key, value in headers.items():
            self.headers[key] = value
        self.getheader = self.headers.get
        self.received = 0

    def read1(self, size):
        data = super().read1(size)
        self.received += len(data)
        return data


class TransportTest(unittest.TestCase):
    def setUp(self):
        factory = patch.object(signals, 'HTTPSConnection')
        self.https = factory.start()
        self.addCleanup(factory.stop)
        self.conn = self.https.return_value

    def test_source_ids_only(self):
        for source in ('x', 'https://example.org', 'trends?geo=CA', 'YOUTUBE', None, {}, []):
            with self.subTest(source=source), self.assertRaises(signals.SignalError):
                signals.collect(source)
        self.https.assert_not_called()

    def test_only_one_fixed_anonymous_read(self):
        self.conn.getresponse.return_value = Response(rss())
        self.assertEqual(signals.collect('trends'), [])
        self.https.assert_called_once_with('trends.google.com', timeout=4)
        self.conn.request.assert_called_once()
        call = self.conn.request.call_args
        self.assertEqual(call.args, ('GET', '/trending/rss?geo=US'))
        self.assertEqual(set(call.kwargs['headers']), {'Accept', 'User-Agent'})
        self.conn.close.assert_called_once()

    def test_no_redirect_compression_or_oversized_body(self):
        for response in (Response(rss(), status=302, Location='https://example.com'),
                         Response(rss(), status=403), Response(rss(), kind='text/html'),
                         Response(rss(), **{'Content-Encoding': 'gzip'}),
                         Response(rss(), **{'Content-Length': '900000'})):
            with self.subTest(status=response.status), self.assertRaises(signals.SignalError):
                self._read(response)
            self.assertEqual(response.received, 0)
        self.assertEqual(self.conn.request.call_count, 5)

    def _read(self, response):
        self.conn.getresponse.return_value = response
        return signals.collect('trends')

    def test_response_without_length_is_bounded(self):
        response = Response(b'X' * (signals._MAX_BYTES * 2))
        with self.assertRaises(signals.SignalError):
            self._read(response)
        self.assertEqual(response.received, signals._MAX_BYTES + 1)
        self.assertTrue(response.closed)

    def test_incomplete_or_invalid_content_length(self):
        for value in ('-1', 'unknown', str(len(rss()) + 1)):
            with self.subTest(value=value), self.assertRaises(signals.SignalError):
                self._read(Response(rss(), **{'Content-Length': value}))
        complete = Response(rss(), **{'Content-Length': str(len(rss()))})
        self.assertEqual(self._read(complete), [])

    def test_timeout_and_private_errors(self):
        with patch.object(signals, 'monotonic', side_effect=[0, 1, 5]):
            with self.assertRaises(signals.SignalError):
                self._read(Response(rss()))
        self.conn.request.side_effect = OSError('private diagnostic details')
        with self.assertRaises(signals.SignalError) as result:
            signals.collect('pinterest')
        self.assertNotIn('private', str(result.exception))
        self.assertEqual(self.conn.close.call_count, 2)


if __name__ == '__main__':
    unittest.main()
