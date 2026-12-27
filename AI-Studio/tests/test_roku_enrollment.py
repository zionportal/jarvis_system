"""Offline Roku enrollment fixtures. No LAN, native protection API or real credentials."""
from email import policy
from email.parser import BytesParser
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import roku_updates as roku


HOST = "172.18.90.12"
OTHER = "172.18.90.13"
QUERY = f"http://{HOST}:8060/query/device-info"
URL = f"http://{HOST}/plugin_install"
LOGIN = "synthetic-fixture-only"
DIGEST = 'Digest realm="Roku Developer", nonce="fixture-nonce", qop="auth"'
DEVICE = b"""<device-info>
  <is-tv>true</is-tv><vendor-name>Hisense</vendor-name><screen-size>65</screen-size>
  <developer-enabled>true</developer-enabled><device-id>TEST-ID</device-id>
  <serial-number>TEST-SERIAL</serial-number><model-name>TEST-MODEL</model-name>
  <power-mode>PowerOn</power-mode></device-info>"""
FINGERPRINT = hashlib.sha256(json.dumps(["TEST-ID", "TEST-SERIAL", "TEST-MODEL"]).encode()).hexdigest()
FORM = (b"<form action='plugin_install' method='post' enctype='multipart/form-data'>"
        b"<input name='archive' type='file'><input type='submit' name='mysubmit' value='Install'></form>")


def reply(data):
    response = io.BytesIO(data)
    response.status = 200
    return response


def challenge(value=DIGEST, code=401):
    return HTTPError(URL, code, "synthetic refusal", {"WWW-Authenticate": value}, io.BytesIO())


def advert(source=HOST, location=None, target="roku:ecp"):
    location = location or f"http://{source}:8060/"
    raw = f"HTTP/1.1 200 OK\r\nST: {target}\r\nLocation: {location}\r\n\r\n"
    return raw.encode("ascii"), (source, 1900)


class RokuEnrollment(unittest.TestCase):
    def setUp(self):
        self.open = self.enterContext(patch.object(roku, "_open", side_effect=AssertionError("unexpected HTTP")))
        self.socket = self.enterContext(patch.object(roku.socket, "socket", side_effect=AssertionError("socket")))
        self.enterContext(patch.object(roku.socket, "getaddrinfo", side_effect=AssertionError("DNS")))
        self.enterContext(patch.object(roku.http, "build_opener", side_effect=AssertionError("opener")))
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.protect = Mock(return_value=b"sealed-fixture")

    def discover(self, *packets):
        self.socket.side_effect = None
        sock = self.socket.return_value.__enter__.return_value
        sock.recvfrom.side_effect = packets
        with patch.object(roku, "time") as clock:
            clock.monotonic.side_effect = [0] * (1 + len(packets)) + [4]
            return roku.discover()

    def test_discovery_uses_local_source_only_and_deduplicates(self):
        self.open.side_effect = [reply(DEVICE)]
        self.assertEqual(self.discover(
            advert("203.0.113.2"), advert("127.0.0.1"), advert(OTHER, target="ssdp:all"),
            advert(OTHER, location="http://example.invalid:8060/"),
            advert(OTHER, location=f"http://{HOST}:8060/"),
            advert(OTHER, location=f"http://{OTHER}:8060/elsewhere"),
            roku.socket.timeout(), advert(), advert()), (HOST, FINGERPRINT))
        self.open.assert_called_once_with(QUERY)
        sock = self.socket.return_value.__enter__.return_value
        sock.setsockopt.assert_called_once_with(roku.socket.IPPROTO_IP, roku.socket.IP_MULTICAST_TTL, 1)
        sock.sendto.assert_called_once()
        payload, destination = sock.sendto.call_args.args
        self.assertEqual(destination, ("239.255.255.250", 1900))
        self.assertIn(b"ST: roku:ecp\r\n", payload)

    def test_discovery_requires_one_powered_matching_tv(self):
        for replies in ([reply(DEVICE), reply(DEVICE.replace(b"TEST-ID", b"OTHER-ID"))],
                        [reply(DEVICE.replace(b"PowerOn", b"Standby")), TimeoutError()]):
            self.open.side_effect = replies
            with self.assertRaisesRegex(roku.Hold, "^need-one-hisense$"):
                self.discover(advert(), advert(OTHER))

    def test_identify_checks_hardware_developer_mode_and_identity(self):
        self.open.side_effect = [reply(DEVICE), reply(DEVICE.replace(b"PowerOn", b"Standby"))]
        self.assertEqual(roku.identify(HOST), (FINGERPRINT, True))
        self.assertEqual(roku.identify(HOST), (FINGERPRINT, False))
        for field in (b"is-tv", b"vendor-name", b"screen-size", b"developer-enabled",
                      b"device-id", b"serial-number", b"model-name"):
            with self.subTest(field=field), self.assertRaisesRegex(roku.Hold, "^unknown-device$"):
                self.open.side_effect = [reply(DEVICE.replace(field, b"missing"))]
                roku.identify(HOST)
        for data in (b"<!DOCTYPE device-info>" + DEVICE, b"\x00" + DEVICE, b"x" * (256 * 1024 + 1)):
            with self.assertRaisesRegex(roku.Hold, "^unexpected-reply$"):
                self.open.side_effect = [reply(data)]
                roku.identify(HOST)

    def test_no_network_for_untrusted_host(self):
        for host in ("203.0.113.2", "127.0.0.1", "169.254.1.1", "roku.invalid", HOST + "/extra"):
            with self.assertRaisesRegex(roku.Hold, "^unknown-device$"):
                roku.identify(host)
            with self.assertRaisesRegex(roku.Hold, "^unknown-device$"):
                roku._installer(host, LOGIN)
        self.open.assert_not_called()

    def test_ecp_denial_stops_before_installer(self):
        self.open.side_effect = [HTTPError(QUERY, 403, "fixture denial", {}, io.BytesIO())]
        with self.assertRaisesRegex(roku.Hold, "^tv-check-denied$"):
            self.enroll()
        self.open.assert_called_once_with(QUERY)
        self.protect.assert_not_called()
        self.assertFalse(list(self.home.iterdir()))

    def assert_auth(self, method):
        first, second = self.open.call_args_list[-2:]
        self.assertEqual(first.args, (URL,))
        req, timeout = second.args
        self.assertEqual((req.full_url, req.get_method(), timeout), (URL, method, 15))
        self.assertNotIn("Authorization", req.headers)
        header = req.unredirected_hdrs["Authorization"]
        self.assertTrue(header.startswith("Digest "))
        for part in ('username="rokudev"', 'uri="/plugin_install"', 'nonce="fixture-nonce"', 'response="'):
            self.assertIn(part, header)
        self.assertNotIn(LOGIN, str(req.header_items()))
        self.assertNotIn(LOGIN.encode(), req.data or b"")
        return req

    def test_install_uses_one_authenticated_multipart_post(self):
        archive = b"PK\x03\x04\x00\xff\r\nfixture\r\n"
        self.open.side_effect = [challenge(), reply(b"synthetic result")]
        self.assertEqual(roku._installer(HOST, LOGIN, archive), b"synthetic result")
        self.assertEqual(self.open.call_count, 2)
        req = self.assert_auth("POST")
        content_type = req.get_header("Content-type")
        message = BytesParser(policy=policy.default).parsebytes(
            f"Content-Type: {content_type}\r\n\r\n".encode("ascii") + req.data)
        self.assertEqual(message.get_content_type(), "multipart/form-data")
        submit, file = message.iter_parts()
        self.assertEqual([p.get_param("name", header="content-disposition") for p in (submit, file)],
                         ["mysubmit", "archive"])
        self.assertEqual(submit.get_payload(decode=True), b"Install")
        self.assertEqual(file.get_filename(), "ava-roku.zip")
        self.assertEqual(file.get_content_type(), "application/zip")
        self.assertEqual(file.get_payload(decode=True), archive)

    def test_no_basic_redirect_or_unverified_challenge(self):
        for bad in (reply(FORM), challenge('Basic realm="Roku"'), challenge(code=302),
                    challenge(DIGEST.replace("Roku", "Other")), challenge(DIGEST.replace("auth", "auth-int")),
                    challenge(DIGEST + "\r\nX-Test: no")):
            self.open.reset_mock()
            self.open.side_effect = [bad]
            with self.assertRaisesRegex(roku.Hold, "^unverified-installer$"):
                roku._installer(HOST, LOGIN, b"synthetic")
            self.open.assert_called_once_with(URL)
        with self.assertRaisesRegex(roku.Hold, "^redirect-blocked$"):
            roku.NoRedirect().redirect_request(None, None, 307, "", {}, "http://example.invalid/")

    def test_upload_failure_never_replays_or_falls_back(self):
        for failure in (challenge(), challenge('Basic realm="Roku"', 403), TimeoutError()):
            self.open.reset_mock()
            self.open.side_effect = [challenge(), failure]
            with self.assertRaises(TimeoutError if isinstance(failure, TimeoutError) else roku.Hold):
                roku._installer(HOST, LOGIN, b"synthetic")
            self.assertEqual(self.open.call_count, 2)
            self.assert_auth("POST")

    def enroll(self, login=LOGIN):
        roku.enroll(self.home, self.protect, HOST, FINGERPRINT, login)

    def test_enroll_is_get_only_sealed_and_exclusive(self):
        self.open.side_effect = [reply(DEVICE), challenge(), reply(FORM)]
        self.enroll()
        self.assertEqual(self.open.call_count, 3)
        self.assertEqual(self.open.call_args_list[0].args, (QUERY,))
        self.assertIsNone(self.assert_auth("GET").data)
        self.protect.assert_called_once()
        self.assertEqual(json.loads(self.protect.call_args.args[0]), [HOST, FINGERPRINT, LOGIN])
        path = self.home / roku.PROFILE
        self.assertEqual(list(self.home.iterdir()), [path])
        self.assertEqual(path.read_bytes(), b"sealed-fixture")
        with self.assertRaisesRegex(roku.Hold, "^already-enrolled$"):
            self.enroll()
        self.assertEqual(self.open.call_count, 3)
        self.assertEqual(path.read_bytes(), b"sealed-fixture")

    def test_enroll_rechecks_tv_before_sending_login(self):
        for data, reason in ((DEVICE.replace(b"TEST-ID", b"OTHER-ID"), "different-device"),
                             (DEVICE.replace(b"PowerOn", b"Standby"), "tv-off")):
            self.open.reset_mock()
            self.open.side_effect = [reply(data)]
            with self.assertRaisesRegex(roku.Hold, reason):
                self.enroll()
            self.open.assert_called_once_with(QUERY)
        self.protect.assert_not_called()
        self.assertFalse(list(self.home.iterdir()))

    def test_invalid_login_never_reaches_tv(self):
        for login in ("", "x" * 257, "a\rb", "a\nb", "a\x00b"):
            with self.assertRaisesRegex(roku.Hold, "^check-installer-login$"):
                self.enroll(login)
        self.open.assert_not_called()
        self.protect.assert_not_called()
        self.assertFalse(list(self.home.iterdir()))

    def test_login_refusal_or_diagnostic_page_is_not_an_installer(self):
        for failure in (challenge(), reply(b"<html>not an installer</html>"),
                        reply(b"<html>Error loading plugin_install</html>"),
                        reply(FORM.replace(b"plugin_install", b"other")),
                        reply(FORM.replace(b"type='file'", b"type='hidden'")),
                        reply(FORM.replace(b"value='Install'", b"value='Delete'"))):
            self.open.side_effect = [reply(DEVICE), challenge(), failure]
            with self.assertRaises(roku.Hold):
                self.enroll()
        self.protect.assert_not_called()
        self.assertFalse(list(self.home.iterdir()))

    def test_empty_protection_result_leaves_no_profile(self):
        self.open.side_effect = [reply(DEVICE), challenge(), reply(FORM)]
        self.protect.return_value = b""
        with self.assertRaises(roku.Hold):
            self.enroll()
        self.assertFalse(list(self.home.iterdir()))

    def test_plaintext_or_nonbinary_protection_result_leaves_no_profile(self):
        for result in (lambda raw: raw, lambda _: "synthetic nonbinary result"):
            self.open.side_effect = [reply(DEVICE), challenge(), reply(FORM)]
            self.protect.side_effect = result
            with self.assertRaisesRegex(roku.Hold, "^check-storage$"):
                self.enroll()
            self.assertFalse(list(self.home.iterdir()))

    def test_failed_protection_leaves_no_profile(self):
        self.open.side_effect = [reply(DEVICE), challenge(), reply(FORM)]
        self.protect.side_effect = OSError("synthetic protection failure")
        with self.assertRaises((OSError, roku.Hold)):
            self.enroll()
        self.assertFalse(list(self.home.iterdir()))


if __name__ == "__main__":
    unittest.main()
