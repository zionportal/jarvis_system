import unittest
from world_reference import books, papers, shows, space, food

class ReferenceTests(unittest.TestCase):
    def test_empty_results(self):
        for fn, value in [(books,{"docs":[]}), (papers,{"message":{"items":[]}}), (shows,[]), (space,{"collection":{"items":[]}})]:
            self.assertEqual(fn("test",lambda *args:value),[])
    def test_validation(self):
        for fn in (books,papers,shows,space,food):
            with self.assertRaises(ValueError):
                fn("",None)
    def test_invalid_reference(self):
        self.assertEqual(books("Dune",lambda *args:{"docs":[{"key":"//example.org","title":"Bad link"}]}),[])
    def test_barcode(self):
        self.assertEqual(food("12345678",lambda *args:{"status":0}),[])

    def test_launch_and_definition(self):
        from world_reference import launches, define
        self.assertEqual(launches("next",lambda *args:{"results":[]}),[])
        self.assertEqual(define("word",lambda path:[{"word":"word","meanings":[{"definitions":[{"definition":"unit of speech"}]}]}])[0]["definition"],"unit of speech")
        with self.assertRaises(ValueError):
            define("../local",None)

    def test_entities_and_artists(self):
        from world_reference import artists, entities
        self.assertEqual(artists("Prince",lambda *args:{"artists":[]}),[])
        rows=entities("Cyprus",lambda *args:{"search":[{"id":"Q229","label":"Cyprus"},{"id":"bad","label":"bad"}]})
        self.assertEqual(rows[0]["url"],"https://www.wikidata.org/wiki/Q229")
        self.assertEqual(len(rows),1)
