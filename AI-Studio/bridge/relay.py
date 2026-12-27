"""Transient, encrypted requests on the existing Studio Supabase Realtime project."""
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from websockets.sync.client import connect

PREFIX = "ai-studio/realtime/v1/"
JOIN = {"config": {"broadcast": {"ack": False, "self": False},
                   "presence": {"enabled": False}, "private": False}}
logger = logging.getLogger("studio.transport")
logger.addHandler(logging.NullHandler())
logger.propagate = False


def derive(key, label):
    return hmac.new(key, (PREFIX + label).encode(), hashlib.sha256).digest()


def seal(key, label, data):
    iv = os.urandom(12)
    raw = json.dumps(data, ensure_ascii=False).encode()
    return base64.b64encode(iv + AESGCM(derive(key, label)).encrypt(iv, raw, None)).decode()


def unseal(key, label, box):
    raw = base64.b64decode(box, validate=True)
    return json.loads(AESGCM(derive(key, label)).decrypt(raw[:12], raw[12:], None))


def settings(origin, key):
    nonce = secrets.token_hex(16)
    now = int(time.time())
    proof = derive(key, f"bootstrap/{now}/{nonce}").hex()
    data = dict(action="jupiter-config", nonce=nonce, time=now, proof=proof)
    req = urllib.request.Request(origin + "/api/workspace", json.dumps(data).encode(),
                                 {"Origin": origin, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=12) as response:
        config = unseal(key, "config", json.load(response)["box"])
    if (config.get("nonce") != nonce or not config["key"].startswith("sb_publishable_")
            or not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", config["url"])):
        raise ValueError("Unexpected project settings")
    return config


# A full WAV passage can exceed the 256 KB broadcast limit after encoding
# and encryption. Keep every fragment within the existing 172 KiB budget.
AUDIO_CHUNK = 120_000
MAX_AUDIO = 640_060  # Base64 of a 44-byte WAV header and 480,000 bytes of PCM.


def response_frames(service, result):
    audio = result.get("audio") if service == "speech" else None
    if not audio or len(audio) <= AUDIO_CHUNK:
        yield {"result": result}
        return
    if len(audio) > MAX_AUDIO:
        raise ValueError("Audio passage too large")
    for offset in range(0, len(audio), AUDIO_CHUNK):
        # reply() authenticates the request ID, position and audio together.
        yield {"offset": offset, "length": len(audio), "audioPart": audio[offset:offset + AUDIO_CHUNK]}


def serve(socket, key, authorize, dispatch, pool, slots, ready, display_slots):
    topic = "realtime:" + derive(key, "topic").hex()

    def send(event, payload, ref=None):
        socket.send(json.dumps(dict(topic=topic, event=event, payload=payload, ref=ref, join_ref="1")))

    def reply(request_id, **fields):
        box = seal(key, "reply", dict(id=request_id, **fields))
        send("broadcast", dict(type="broadcast", event="reply", payload=dict(box=box)))

    def process(request_id, args, reservation):
        try:
            for frame in response_frames(args[0], dispatch(*args)):
                reply(request_id, **frame)
        except Exception:
            # Never include provider exceptions, URLs, or response bodies in logs.
            reply(request_id, result={"error": "Jupiter could not complete this request."})
        finally:
            reservation.release()

    send("phx_join", JOIN, "1")
    joined = json.loads(socket.recv(timeout=10))
    if joined.get("ref") != "1" or joined["payload"].get("status") != "ok":
        raise ConnectionError()
    ready.set()
    heartbeat = time.monotonic() + 22
    pending = None
    while True:
        if time.monotonic() >= heartbeat:
            if pending:
                raise ConnectionError()
            pending = secrets.token_hex(5)
            socket.send(json.dumps(dict(topic="phoenix", event="heartbeat", payload={}, ref=pending)))
            heartbeat = time.monotonic() + 22
        try:
            message = json.loads(socket.recv(timeout=max(0.05, heartbeat - time.monotonic())))
        except TimeoutError:
            continue
        if message.get("event") in ("phx_error", "phx_close"):
            raise ConnectionError()
        if message.get("event") == "phx_reply" and message.get("ref") == pending:
            pending = None
        if message.get("topic") != topic or message.get("event") != "broadcast":
            continue
        try:
            payload = message["payload"]
            if payload["event"] != "request":
                continue
            ticket = unseal(key, "request", payload["payload"]["box"])
            args = authorize(ticket, key)
            request_id = json.loads(ticket["payload"])["nonce"]
        except Exception:
            continue
        # Never let two listening screens consume mail, speech or pairing capacity.
        reservation = display_slots if args[0] == "screen-wait" else slots
        if not reservation.acquire(blocking=False):
            reply(request_id, result={"error": "Jupiter is busy. Please try again shortly."})
            continue
        try:
            reply(request_id, pending=True)
            pool.submit(process, request_id, args, reservation)
        except Exception:
            reservation.release()
            raise


def listen(origin, key, authorize, dispatch, ready):
    delay = 2
    slots = threading.BoundedSemaphore(4)
    display_slots = threading.BoundedSemaphore(3)
    with ThreadPoolExecutor(max_workers=7) as pool:
        while True:
            try:
                config = settings(origin, key)
                query = urllib.parse.urlencode({"vsn": "1.0.0", "apikey": config["key"]})
                url = "wss://" + config["url"][8:] + "/realtime/v1/websocket?" + query
                # A signed six-second mono clip fits in 172 KiB after both base64 encodings.
                with connect(url, open_timeout=10, close_timeout=3, max_size=176128, logger=logger) as ws:
                    serve(ws, key, authorize, dispatch, pool, slots, ready, display_slots)
            except Exception:
                if ready.is_set():
                    delay = 2
                ready.clear()
                time.sleep(delay)
                delay = min(90, delay * 2)
