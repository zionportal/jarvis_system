import unittest
from world_news import coverage

class NewsTests(unittest.TestCase):
    def test_dedup_and_provenance(self):
        item=dict(url="https://example.org/a", title="Headline", seendate="20261207T151500Z")
        rows=coverage("Wisconsin",lambda *args:{"articles":[item,item,dict(item,url="file:///test")]})
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["indexed_at"],item["seendate"])
