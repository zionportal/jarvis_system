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


def _post(service, query):
    key = _bridge_key()
    payload = _json(dict(service=service, account="local", query=query,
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
    return result


def _request(query, zone="tablet"):
    if zone not in screen_pair.ZONES:
        raise ValueError()
    result = _post(zone+"-project", _json(query))
    if (not isinstance(result, dict) or set(result) != {"state", "controller"}
            or result["state"] not in STATES or result["controller"] not in {"jupiter", "desktop", "none"}):
        raise ValueError()
    return result


def _roy(op):
    if op not in screen_pair.ROY_COMMANDS:
        raise ValueError()
    result = _post("desk-roy", op)
    if (not isinstance(result, dict) or set(result) != {"state", "changes"}
            or result["state"] not in {"unavailable", "busy", "ready", "requested", "opening",
                                       "expired", "synced", "updating", *screen_pair.ROY_FAILURES}
            or type(result["changes"]) is not int or result["changes"] < 0):
        raise ValueError()
    return result


def screen_context():
    """Read only fixed labels from the current user's connector. Never cache responses."""
    data = _post("desk-context", "status")
    allowed = {"offline", "unavailable", "quiet", "connecting", "ready", "pending",
               "events-sample", "campaign", "withheld"}
    if (not isinstance(data, dict) or set(data) != {"version", "observed", "views"} or
            type(data["version"]) is not int or data["version"] != 1 or
            type(data["observed"]) is not int or abs(time.time() - data["observed"]) > 5 or
            not isinstance(data["views"], dict) or set(data["views"]) != {"tv", "tablet", "laptop"} or
            data["views"]["laptop"] not in ("unknown", "ready", "busy", *screen_pair.DESK_VIEWS) or
            any(data["views"][zone] not in allowed for zone in screen_pair.ZONES)):
        raise ValueError()
    return data


def review_context():
    data = _post("desk-context", "review")
    if (not isinstance(data, dict) or set(data) != {"version", "observed", "samples"} or
            type(data["version"]) is not int or data["version"] != 1 or
            type(data["observed"]) is not int or abs(time.time() - data["observed"]) > 5 or
            not isinstance(data["samples"], dict) or set(data["samples"]) - {"tv", "tablet", "laptop"}):
        raise ValueError()
    for name, record in data["samples"].items():
        if (not isinstance(record, list) or not record or type(record[0]) is not int or
                not 0 <= record[0] < screen_pair.FRESH_SECONDS or
                not screen_pair.review_geometry(record[1:], name == "tv")):
            raise ValueError()
    return data


def main(argv):
    if argv in (["screen-context"], ["review-context"]):
        try:
            print(_json(screen_context() if argv[0] == "screen-context" else review_context()))
            return 0
        except Exception:
            print("No recent, verified display context.", file=sys.stderr)
            return 1
    if argv in (["events-status"], ["preview-events"]):
        op = "status" if argv[0] == "events-status" else "preview"
        try:
            result = _post("desk-events", op)
            if (not isinstance(result, dict) or set(result) != {"state", "laptop", "tv", "tablet"}
                    or result["state"] not in {"unavailable", "ready", "busy", "requested", "opening",
                                               "showing", "expired", "partial"}
                    or any(type(result[k]) is not bool for k in ("laptop", "tv", "tablet"))
                    or (result["state"] == "showing") != all(result[k] for k in ("laptop", "tv", "tablet"))):
                raise ValueError()
        except Exception:
            print("No verified Events response. Check events-status on Jupiter.", file=sys.stderr)
            return 1
        print(_json(result))
        return 0 if op == "status" or result["state"] in {"requested", "opening", "showing"} else 1
    if argv and argv[0] in ("roy-status", "expand-roy") and argv[1:] in ([], ["--tablet-only"]):
        commands = ("tablet-status", "expand-tablet") if len(argv) == 2 else ("status", "expand")
        try:
            result = _roy(commands[0] if argv[0] == "roy-status" else commands[1])
        except Exception:
            print("No verified desk response. Check roy-status on Jupiter.", file=sys.stderr)
            return 1
        print(_json(result))
        return 0 if argv[0] == "roy-status" or result["state"] in {"requested", "opening", "synced"} else 1
    if not argv or argv[1:] not in ([], ["--tv"]) or argv[0] not in ("status", "identify", "show", "clear"):
        print("Usage: python tablet.py status|identify|show|clear [--tv] or roy-status|expand-roy [--tablet-only]"
              " or events-status|preview-events|screen-context|review-context", file=sys.stderr)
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
