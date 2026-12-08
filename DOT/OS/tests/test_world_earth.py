import unittest
from world_earth import alerts, earthquakes, exchange


class EarthTests(unittest.TestCase):
    def test_racine(self):
        def get(path, params):
            self.assertEqual(params, {"point": "42.7261,-87.7829"})
            return {"features": []}
        self.assertEqual(alerts("Racine", get), [])

    def test_invalid_inputs(self):
        for fn in (alerts, earthquakes, exchange):
            with self.assertRaises(ValueError):
                fn("http://invalid", None)

    def test_currency(self):
        item = {"base":"USD", "quote":"EUR", "rate":0.9, "date":"2026-12-04"}
        self.assertEqual(exchange("USD to EUR", lambda path:item)[0]["observed"],item["date"])
        with self.assertRaises(ValueError):
            exchange("GBP EUR", lambda path:item)

    def test_quake_time(self):
        event = {"properties":{"title":"Test","url":"https://earthquake.usgs.gov/","mag":5,"place":"Test","time":1000},
                 "geometry":{"coordinates":[0,0,10]}}
        self.assertEqual(earthquakes("hour",lambda path:{"features":[event]})[0]["observed"],"1970-01-01T00:00:01+00:00")

    def test_city_boundary(self):
        from world_earth import city
        with self.assertRaises(ValueError):
            city("123 Main St", None)
        self.assertEqual(city("Racine", lambda path, params: {"generationtime_ms":1}), [])

    def test_events(self):
        from world_earth import events
        def get(path, params):
            self.assertEqual(params["category"], "severeStorms")
            return {"events":[]}
        self.assertEqual(events("storms", get), [])

    def test_air_and_airport_limits(self):
        from world_earth import air_quality, airport_weather
        for fn in (air_quality, airport_weather):
            with self.assertRaises(ValueError):
                fn("private street address", None)
        self.assertEqual(airport_weather("KMKE",lambda path,params: []), [])

    def test_faa(self):
        from world_earth import airport_delays
        from xml.etree.ElementTree import fromstring
        feed=fromstring("<AIRPORT_STATUS_INFORMATION><Update_Time>date</Update_Time><Delay_type><Name>Ground stops</Name><List><Program><ARPT>MKE</ARPT><Reason>weather</Reason></Program></List></Delay_type></AIRPORT_STATUS_INFORMATION>")
        self.assertEqual(airport_delays("MKE",lambda path:feed)[0]["reason"],"weather")
        self.assertIn("No ORD entry",airport_delays("ORD",lambda path:feed)[0]["title"])
