import unittest
from native_systems import address_info, integrity, links, desktop_apps, runtime, qa_tools


class SystemsTests(unittest.TestCase):
    def test_link_filter(self):
        self.assertEqual(links('<a href="javascript:run()">x</a><a href="https://example.org">y</a>'),
                         {"absolute_web_links": ["https://example.org"]})

    def test_ip_validation(self):
        self.assertTrue(address_info("::1")["loopback"])
        with self.assertRaises(ValueError):
            address_info("invalid")

    def test_digest(self):
        self.assertEqual(integrity("abc")["digest"], "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")

    def test_tools_status(self):
        self.assertEqual(qa_tools()["stdlib_test_runner"], "unittest")
        self.assertIn("platform_tag", runtime())
        self.assertIsInstance(desktop_apps()["running_known_apps"], list)
