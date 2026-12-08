import os
import tempfile
import unittest
from unittest.mock import patch

import httpx
import world_info as w


class ProviderTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        patcher=patch.dict(os.environ,{"LOCALAPPDATA":tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)

    def transport(self, handler):
        client=httpx.Client(transport=httpx.MockTransport(handler))
        self.addCleanup(client.close)
        p=patch.object(w,"CLIENT",client)
        p.start()
        self.addCleanup(p.stop)

    def test_cache_quota_and_origin(self):
        requests=[]
        def reply(request):
            requests.append(request)
            return httpx.Response(200,json={"info":{"name":"abc","version":"1","release_url":"https://pypi.org/project/abc/1/"},"vulnerabilities":[]})
        self.transport(reply)
        self.assertTrue(w.lookup("software.package","abc")["success"])
        self.assertEqual(w.lookup("software.package","abc")["freshness"],"cached")
        self.assertFalse(w.lookup("software.package","other")["success"])
        self.assertEqual(len(requests),1)
        self.assertEqual(requests[0].url.host,"pypi.org")

    def test_redirect_is_not_followed(self):
        self.transport(lambda r:httpx.Response(302,headers={"location":"http://localhost/"}))
        self.assertFalse(w.lookup("software.package","abc")["success"])

    def test_429_timeout_and_invalid(self):
        self.transport(lambda r:httpx.Response(429,headers={"Retry-After":"400"}))
        self.assertFalse(w.lookup("software.package","abc")["success"])
        self.assertIn("cooldown",w.lookup("software.package","other")["error"])
        self.assertFalse(w.lookup("software.package","../escape")["success"])
        self.assertFalse(w.lookup("unregistered","")["success"])

    def test_timeout_is_unavailable(self):
        def timeout(request):
            raise httpx.ReadTimeout("Timeout",request=request)
        self.transport(timeout)
        self.assertEqual(w.lookup("software.package","abc")["freshness"],"unavailable")
