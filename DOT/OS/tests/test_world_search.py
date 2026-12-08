import unittest
from unittest.mock import patch
from world_search import research

class SearchTests(unittest.TestCase):
    @patch("world_search.DDGS")
    def test_discovery(self,ddgs):
        ddgs.return_value.text.return_value=[dict(href="https://example.org/a",title="Hotel",body="Offer"),dict(href="file:///bad",title="File")]
        result=research("hotels","Orlando")
        self.assertEqual(len(result["items"]),1)
        self.assertEqual(result["status"],"discovery")
    def test_private(self):
        with self.assertRaises(ValueError):
            research("flights","my password abc")
