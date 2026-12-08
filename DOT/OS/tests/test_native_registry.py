"""Regression checks for the same discover-and-dispatch path used by the voice worker."""
import json
import tempfile
import unittest
from unittest.mock import patch

import native_registry as n


class RoutingTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env = patch.dict(n.os.environ, {"LOCALAPPDATA": folder.name})
        env.start()
        self.addCleanup(env.stop)

    async def test_exact_discovery_execution_and_health(self):
        key = "math.arithmetic"
        item = n.discover(key)[0]
        self.assertEqual(item["id"], key)
        self.assertIn("operation", item["input_schema"]["properties"])
        result = await n.invoke(key, json.dumps({"left":"0.1","operation":"add","right":"0.2"}), True)
        self.assertEqual(result["result"], {"value":"0.3"})
        self.assertTrue(n.discover(key)[0]["last_success"])

    async def test_boundaries(self):
        for key, payload, owner in [("math.arithmetic","{}",False), ("shell","{}",True),
                                   ("math.arithmetic",'{"bogus":1}',True),("math.arithmetic","x"*65537,True)]:
            self.assertFalse((await n.invoke(key,payload,owner))["success"])

    def test_missing_dependency(self):
        with patch.object(n.importlib.util,"find_spec",return_value=None):
            self.assertFalse(n.discover("units.convert")[0]["available"])
            with self.assertRaises(ImportError):
                n.execute("units.convert",{})
