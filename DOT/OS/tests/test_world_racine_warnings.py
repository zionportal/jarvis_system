import sqlite3
import unittest
from contextlib import contextmanager
from unittest.mock import patch
import time
import clinic_updates
from racine_warnings import warnings_from, reconcile, radar_board


class WarningTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.now=int(time.time())
        self.notice=dict(event="Tornado Warning",severity="Extreme",status="Actual",messageType="Alert",
                         expires="2099-01-01T12:30:00+00:00",id="fixture-a")

    def select(self, **overrides):
        return warnings_from(dict(type="FeatureCollection",features=[{"properties":dict(self.notice,**overrides)}]),self.now)

    def test_filter(self):
        for override in ({"severity":"Moderate"},{"event":"Tornado Watch"},{"status":"Test"},{"messageType":"Cancel"},
                         {"expires":"2000-01-01T12:30:00+00:00"}):
            self.assertFalse(self.select(**override))

    def test_delivery(self):
        @contextmanager
        def local():
            with self.db:
                yield self.db
        with patch.object(clinic_updates,"local",local):
            for _ in range(2): reconcile(self.db,self.select(),self.now)
            self.assertEqual(self.db.execute("SELECT count(*) FROM clinic_updates WHERE delivered IS NULL").fetchone()[0],1)
            token,msg,source=clinic_updates.claim()
            self.assertTrue(source.startswith("weather/racine/"))
            self.assertIn("Tornado Warning",msg)
            self.assertEqual(radar_board()["action"],"open")
            self.assertIn("KMKX",radar_board()["projects"][0]["photo"])
            clinic_updates.finish(token,True)
            reconcile(self.db,self.select(),self.now)
            self.assertIsNone(clinic_updates.claim())

    def test_cancel_failure_expiry(self):
        reconcile(self.db,self.select(),self.now)
        reconcile(self.db,None,self.now)
        self.assertEqual(self.db.execute("SELECT count(*) FROM clinic_updates").fetchone()[0],1)
        reconcile(self.db,{},self.now)
        self.assertEqual(self.db.execute("SELECT count(*) FROM clinic_updates").fetchone()[0],0)
        reconcile(self.db,{"weather/racine/expired":("expired",self.now-1)},self.now)
        reconcile(self.db,None,self.now)
        self.assertEqual(self.db.execute("SELECT count(*) FROM clinic_updates").fetchone()[0],0)
