"""Synthetic stdin, key and HTTP transport. Nothing contacts a real connector."""
from contextlib import redirect_stderr, redirect_stdout
import hashlib
import hmac
import io
import json
import os
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import tablet
with patch.dict(os.environ, {"LOCALAPPDATA": "."}), patch.dict(
        sys.modules, {"account_store": Mock(), "cloud_storage": Mock()}):
    import jupiter

FRAME = dict(kind="campaign", title="Coastal café", subtitle="Guide · 海",
             sections=[dict(title="Next up", lines=["Blog article", "Draft · Unscheduled"])])
RAW = json.dumps(FRAME, ensure_ascii=False).encode("utf-8")
KEY = b"synthetic-key-for-this-test-only"


class TabletKey(unittest.TestCase):
    def test_current_user_store(self):
        store = Mock()
        store.protect.return_value = KEY
        previous = sys.path[:]
        with (patch.dict(sys.modules, {"account_store": store}), patch.object(sys, "platform", "win32"),
              patch.dict(tablet.os.environ, {"LOCALAPPDATA": "FakeLocal"}),
              patch.object(Path, "home", return_value=Path("FakeHome")),
              patch.object(Path, "read_bytes", autospec=True, return_value=b"sealed-test-data") as read):
            self.assertEqual(tablet._bridge_key(), KEY)
            read.assert_called_once_with(Path("FakeLocal") / "AI-Studio" / "bridge.dpapi")
            store.protect.assert_called_once_with(b"sealed-test-data", decrypt=True)
        self.assertEqual(sys.path, previous)

    def test_bridge_key_refuses_non_windows_before_reading_store(self):
        store = Mock()
        with patch.object(sys, "platform", "linux"), patch.dict(sys.modules, {"account_store": store}):
            with self.assertRaises(OSError):
                tablet._bridge_key()
        store.protect.assert_not_called()


class TabletCLI(unittest.TestCase):
    def setUp(self):
        self.key = self.enterContext(patch.object(tablet, "_bridge_key", return_value=KEY))
        self.transport = self.enterContext(patch.object(tablet, "HTTPConnection"))
        self.connection = self.transport.return_value
        self.reply = self.connection.getresponse.return_value
        self.reply.status = 200
        self.reply.read.return_value = b'{"state":"ok","controller":"jupiter"}'

    def run_command(self, *args, raw=b""):
        out, err = io.StringIO(), io.StringIO()
        with patch.object(sys, "stdin") as stdin, redirect_stdout(out), redirect_stderr(err):
            stdin.buffer.read.side_effect = io.BytesIO(raw).read
            code = tablet.main(list(args))
            if args in (("show",), ("show", "--tv")):
                stdin.buffer.read.assert_called_once_with(40001)
            else:
                stdin.buffer.read.assert_not_called()
        for value in ("synthetic-key", "Coastal", "confidential", "/private/path"):
            self.assertNotIn(value, out.getvalue() + err.getvalue())
        return code, out.getvalue(), err.getvalue()

    def test_signed_local_request(self):
        nonces = set()
        for op in ("identify", "show", "clear", "status", "status"):
            state = "showing" if op == "status" else "ok"
            reply = dict(state=state, controller="jupiter")
            self.reply.read.return_value = json.dumps(reply).encode()
            with patch.object(tablet.time, "time", return_value=1000):
                code, stdout, stderr = self.run_command(op, raw=RAW)
            self.assertEqual((code, json.loads(stdout), stderr), (0, reply, ""))
            self.transport.assert_called_with("127.0.0.1", 47631, timeout=8)
            method, path, raw, headers = self.connection.request.call_args.args
            self.assertEqual((method, path), ("POST", "/read"))
            self.assertEqual(headers, {"Origin": "https://jupiter-voice-studio.vercel.app",
                                       "Host": "127.0.0.1:47631", "Content-Type": "application/json"})
            envelope = json.loads(raw)
            self.assertEqual(set(envelope), {"payload", "signature"})
            self.assertEqual(envelope["signature"],
                             hmac.new(KEY, envelope["payload"].encode(), hashlib.sha256).hexdigest())
            data = json.loads(envelope["payload"])
            nonce = data.pop("nonce")
            self.assertTrue(nonce and nonce not in nonces)
            nonces.add(nonce)
            query = tablet.screen_pair.projection(data.pop("query"))
            self.assertEqual(query, dict(op=op, frame=FRAME) if op == "show" else dict(op=op))
            self.assertEqual(data, dict(service="tablet-project", account="local", expires=1020))
            self.reply.read.assert_called_with(513)
        self.assertEqual(self.connection.close.call_count, 5)

    def test_roy_commands_sign_the_exact_local_service_and_query(self):
        nonces = set()
        cases = [(("roy-status",), "status", "ready"),
                 (("roy-status", "--tablet-only"), "tablet-status", "ready"),
                 (("expand-roy",), "expand", "requested"),
                 (("expand-roy", "--tablet-only"), "expand-tablet", "requested")]
        for args, query, state in cases:
            result = {"state": state, "changes": 0}
            self.reply.read.return_value = json.dumps(result).encode()
            with patch.object(tablet.time, "time", return_value=1000):
                code, stdout, stderr = self.run_command(*args)
            self.assertEqual((code, json.loads(stdout), stderr), (0, result, ""))
            self.transport.assert_called_with("127.0.0.1", 47631, timeout=8)
            method, path, raw, headers = self.connection.request.call_args.args
            self.assertEqual((method, path), ("POST", "/read"))
            self.assertEqual(headers, {"Origin": "https://jupiter-voice-studio.vercel.app",
                                       "Host": "127.0.0.1:47631", "Content-Type": "application/json"})
            envelope = json.loads(raw)
            self.assertEqual(set(envelope), {"payload", "signature"})
            self.assertEqual(envelope["signature"],
                             hmac.new(KEY, envelope["payload"].encode(), hashlib.sha256).hexdigest())
            data = json.loads(envelope["payload"])
            nonce = data.pop("nonce")
            self.assertTrue(nonce and nonce not in nonces)
            nonces.add(nonce)
            self.assertEqual(data, dict(service="desk-roy", account="local", query=query, expires=1020))
            self.reply.read.assert_called_with(513)
        self.assertEqual(self.connection.close.call_count, len(cases))

    def test_roy_cli_rejects_arguments_and_does_not_read_stdin(self):
        for args in [("roy-status", "--tv"), ("expand-roy", "Roy Boyd Law"),
                     ("roy-status", "status"), ("expand-roy", "--force"),
                     ("--tablet-only", "roy-status"),
                     ("roy-status", "--tablet-only", "--tv"),
                     ("status", "--tablet-only")]:
            self.assertEqual(self.run_command(*args)[0], 2)
        self.key.assert_not_called()
        self.transport.assert_not_called()

    def test_roy_handler_is_loopback_only_and_replay_protected(self):
        self.reply.read.return_value = b'{"state":"requested","changes":0}'
        self.assertEqual(self.run_command("expand-roy")[0], 0)
        _, path, raw, headers = self.connection.request.call_args.args
        envelope = json.loads(raw)
        with patch.object(jupiter, "used", {}):
            with self.assertRaises(ValueError):
                jupiter.authorize(envelope, KEY)

            handler = object.__new__(jupiter.Handler)
            handler.server = Mock(key=KEY)
            handler.path, handler.headers = path, dict(headers, **{"Content-Length": str(len(raw))})
            handler.reply = Mock()
            with patch.object(jupiter, "screens") as screens:
                screens.roy.return_value = {"state": "requested", "changes": 0}
                for ip, expected in (("192.0.2.1", 403), ("127.0.0.1", 200), ("127.0.0.1", 403)):
                    handler.client_address = (ip, 1000)
                    handler.rfile = io.BytesIO(raw)
                    handler.do_POST()
                    self.assertEqual(handler.reply.call_args.args, (expected,))
                screens.roy.assert_called_once_with("expand")
                self.assertEqual(handler.reply.call_args_list[1].kwargs,
                                 {"state": "requested", "changes": 0})

    def test_tablet_only_roy_query_uses_the_same_loopback_handler(self):
        self.reply.read.return_value = b'{"state":"ready","changes":0}'
        self.assertEqual(self.run_command("roy-status", "--tablet-only")[0], 0)
        _, path, raw, headers = self.connection.request.call_args.args
        envelope = json.loads(raw)
        handler = object.__new__(jupiter.Handler)
        handler.server = Mock(key=KEY)
        handler.path, handler.headers = path, dict(headers, **{"Content-Length": str(len(raw))})
        handler.client_address = ("127.0.0.1", 1000)
        handler.rfile, handler.reply = io.BytesIO(raw), Mock()
        with patch.object(jupiter, "used", {}), patch.object(jupiter, "screens") as screens:
            screens.roy.return_value = {"state": "ready", "changes": 0}
            with self.assertRaises(ValueError):
                jupiter.authorize(envelope, KEY)
            handler.do_POST()
            screens.roy.assert_called_once_with("tablet-status")
            handler.reply.assert_called_once_with(200, state="ready", changes=0)

    def test_invalid_input_never_opens_key_or_transport(self):
        for args in [(), ("pair",), ("status", "--key"), ("show", "/private/path")]:
            self.assertEqual(self.run_command(*args)[0], 2)
        for raw in [b"", b"\xff", RAW + RAW, RAW + b" " * 40000, b"[" * 5000,
                    b'{"kind":"email",' + RAW[1:], json.dumps(dict(FRAME, extra="confidential")).encode(),
                    json.dumps(dict(FRAME, title="🌊" * 61)).encode(),
                    json.dumps(dict(FRAME, sections=[])).encode()]:
            self.assertEqual(self.run_command("show", raw=raw)[0], 2)
        self.key.assert_not_called()
        self.transport.assert_not_called()

    def test_state_is_not_a_delivery_receipt(self):
        for state in ("offline", "connecting", "ready", "showing", "quiet", "busy", "unavailable"):
            result = dict(state=state, controller="desktop" if state == "busy" else "none")
            self.reply.read.return_value = json.dumps(result).encode()
            for op, expected in [("status", 0), ("show", 1), ("clear", 1), ("identify", 1)]:
                code, out, err = self.run_command(op, raw=RAW)
                self.assertEqual((code, json.loads(out), err), (expected, result, ""))

    def test_handler_rejects_relay_remote_and_replay(self):
        # Exercise the actual request handler in memory, with no open socket.
        self.assertEqual(self.run_command("status")[0], 0)
        _, path, raw, headers = self.connection.request.call_args.args
        with self.assertRaises(ValueError):
            jupiter.authorize(json.loads(raw), KEY)  # normal relay path
        handler = object.__new__(jupiter.Handler)
        handler.server = Mock(key=KEY)
        handler.path, handler.headers = path, dict(headers, **{"Content-Length": str(len(raw))})
        handler.reply = Mock()
        with patch.object(jupiter, "screens", tablet.screen_pair.Invitations()):
            for ip, expected in [("192.0.2.1", 403), ("127.0.0.1", 200), ("127.0.0.1", 403)]:
                handler.client_address = (ip, 1000)
                handler.rfile = io.BytesIO(raw)
                handler.do_POST()
                self.assertEqual(handler.reply.call_args.args, (expected,))
                if expected == 200:
                    self.assertEqual(handler.reply.call_args.kwargs, dict(state="offline", controller="none"))
        self.assertNotIn("tablet-project", jupiter.ALLOWED)

    def test_command_boundaries(self):
        for query in ['{"op":"status","zone":"tv"}', '{"op":"status","op":"show"}',
                      '{"op":"clear","frame":{}}', '{"op":"forget"}', '{"op":"show"}',
                      '{"op":"show","frame":{}}', '{"op":"identify","host":""}']:
            data = dict(service="tablet-project", account="local", query=query, expires=time.time()+20)
            payload = json.dumps(data)
            signed = dict(payload=payload, signature=hmac.new(KEY, payload.encode(), hashlib.sha256).hexdigest())
            with self.assertRaises(ValueError):
                jupiter.authorize(signed, KEY, loopback=True)
        for op in ("status", "identify"):
            with self.assertRaises(ValueError):
                tablet.screen_pair.parse(json.dumps(dict(op=op, zone="tablet")))

    def test_tv_choice_is_signed_and_never_accepted_from_relay(self):
        for bad in (["--all"], ["--tv", "--tv"], ["--TV"]):
            self.assertEqual(self.run_command("identify", *bad)[0], 2)
        self.transport.assert_not_called()
        for op in ("status", "identify", "show", "clear"):
            self.assertEqual(self.run_command(op, "--tv", raw=RAW)[0], 0)
            _, path, raw, headers = self.connection.request.call_args.args
            signed = json.loads(raw)
            self.assertEqual(json.loads(signed["payload"])["service"], "tv-project")
            with self.assertRaises(ValueError):
                jupiter.authorize(signed, KEY)
            handler = object.__new__(jupiter.Handler)
            handler.server, handler.path = Mock(key=KEY), path
            handler.client_address = ("127.0.0.1", 1000)
            handler.headers = dict(headers, **{"Content-Length": str(len(raw))})
            handler.rfile, handler.reply = io.BytesIO(raw), Mock()
            with patch.object(jupiter, "screens") as screens:
                screens.project.return_value = dict(state="offline", controller="none")
                handler.do_POST()
                query = dict(op=op, frame=FRAME) if op == "show" else dict(op=op)
                screens.project.assert_called_once_with(query, zone="tv")
                handler.reply.assert_called_once_with(200, state="offline", controller="none")
        self.assertNotIn("tv-project", jupiter.ALLOWED)

    def test_sanitized_errors_without_redirect_or_retry(self):
        for status, raw in [(302, b""), (503, b"confidential"), (200, b"!" * 513),
                            (200, b'{"state":"ok","controller":"jupiter","secret":"confidential"}'),
                            (200, b'{"state":"ok","controller":"confidential"}'),
                            (200, b'{"state":"confidential","controller":"desktop"}')]:
            self.reply.status, self.reply.read.return_value = status, raw
            code, out, err = self.run_command("show", raw=RAW)
            self.assertTrue(code == 1 and not out and err)
        self.connection.getresponse.side_effect = TimeoutError("confidential")
        self.assertEqual(self.run_command("show", raw=RAW)[0], 1)
        self.assertEqual(self.connection.request.call_count, 7)
        self.assertEqual(self.connection.close.call_count, 7)
        self.key.side_effect = OSError("/private/path")
        self.assertEqual(self.run_command("show", raw=RAW)[0], 1)
        self.assertEqual(self.transport.call_count, 7)


if __name__ == "__main__":
    unittest.main()
