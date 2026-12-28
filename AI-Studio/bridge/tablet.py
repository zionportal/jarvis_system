"""Local Jupiter display console. The original command targets Samsung. --tv selects Roku."""
import hashlib
import hmac
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import sys
import time
from uuid import uuid4

if __name__ == "__main__":
    sys.dont_write_bytecode = True

import screen_pair

ORIGIN = "https://jupiter-voice-studio.vercel.app"
FRAME_LIMIT = 40000
REPLY_LIMIT = 512
STATES = {"offline", "connecting", "ready", "busy", "showing", "quiet", "ok", "unavailable"}


def _bridge_key():
    # Same current-user DPAPI store as the installed Jupiter listener.
    if sys.platform != "win32":
        raise OSError()
    sys.path.insert(0, str(Path.home() / "OneDrive/Desktop/DOT/OS"))
    try:
        import account_store
    finally:
        sys.path.pop(0)
    sealed = Path(os.environ["LOCALAPPDATA"]) / "AI-Studio" / "bridge.dpapi"
    key = account_store.protect(sealed.read_bytes(), decrypt=True)
    if not isinstance(key, bytes) or not key:
        raise ValueError()
    return key


def _decode(raw, limit):
    if len(raw) > limit:
        raise ValueError()
    return json.loads(raw.decode("utf-8"), object_pairs_hook=screen_pair._unique_object)


def _json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _request(query, zone="tablet"):
    if zone not in screen_pair.ZONES:
        raise ValueError()
    key = _bridge_key()
    payload = _json(dict(service=zone+"-project", account="local", query=_json(query),
                         expires=int(time.time()) + 20, nonce=str(uuid4())))
    signature = hmac.new(key, payload.encode("utf-8"), hashlib.sha256).hexdigest()
    body = _json(dict(payload=payload, signature=signature)).encode("utf-8")
    # Direct, single request. Never follow redirects, use a proxy or retry a write.
    connection = HTTPConnection("127.0.0.1", 47631, timeout=8)
    try:
        connection.request("POST", "/read", body, {
            "Host": "127.0.0.1:47631", "Origin": ORIGIN, "Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status != 200:
            raise ValueError()
        result = _decode(response.read(REPLY_LIMIT + 1), REPLY_LIMIT)
    finally:
        connection.close()
    if (not isinstance(result, dict) or set(result) != {"state", "controller"}
            or result["state"] not in STATES or result["controller"] not in {"jupiter", "desktop", "none"}):
        raise ValueError()
    return result


def main(argv):
    if not argv or argv[1:] not in ([], ["--tv"]) or argv[0] not in ("status", "identify", "show", "clear"):
        print("Usage: python tablet.py status|identify|show|clear [--tv]", file=sys.stderr)
        return 2
    zone = "tv" if len(argv) == 2 else "tablet"
    query = {"op": argv[0]}
    if argv[0] == "show":
        try:
            frame = _decode(sys.stdin.buffer.read(FRAME_LIMIT + 1), FRAME_LIMIT)
            if not screen_pair.valid_frame(frame):
                raise ValueError()
            query["frame"] = frame
        except (ValueError, OSError, RecursionError):
            print("Supply one valid UTF-8 display frame on stdin.", file=sys.stderr)
            return 2
    try:
        result = _request(query, zone)
    except Exception:
        # A timeout may follow delivery. Never expose the response, frame or key.
        print("No verified display response. Check status on Jupiter.", file=sys.stderr)
        return 1
    print(_json(result))
    return 0 if argv[0] == "status" or result["state"] == "ok" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
