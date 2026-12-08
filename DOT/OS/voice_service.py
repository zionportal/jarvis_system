import ctypes
from contextlib import closing
import hashlib
import secrets
import sqlite3
import threading
import json
import os
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

from flask import Flask, Response, jsonify, request, send_from_directory
from livekit import api


from voice_settings import load_settings

ROOT = Path(__file__).resolve().parents[1] / "App" / "voice"
app = Flask(__name__, static_folder=None)


pair_lock = threading.Lock()


def devices():
    db = sqlite3.connect(Path(os.environ["LOCALAPPDATA"]) / "DOT" / "voice-host" / "devices.sqlite")
    db.execute("CREATE TABLE IF NOT EXISTS devices (digest TEXT PRIMARY KEY)")
    return db


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def approved(value):
    with closing(devices()) as db, db:
        return db.execute("SELECT 1 FROM devices WHERE digest=?", (digest(value),)).fetchone() is not None


@app.post("/pair")
def pair():
    if not request.is_json or request.headers.get("Origin") != "https://jupiter:48762":
        return Response(status=403)
    if approved(request.cookies.get("dot_device", "")):
        return Response(status=204)
    if not pair_lock.acquire(blocking=False):
        return Response(status=429)
    try:
        code = request.json.get("code", "")
        if not isinstance(code, str) or len(code) != 6 or not code.isascii() or not code.isdigit():
            return Response(status=400)
        message = f"Allow Ava voice on the device showing {code}?\nRequest from {request.remote_addr}. Approve only if the codes match."
        result = ctypes.windll.user32.MessageBoxTimeoutW(None, message, "DOT device pairing", 0x40124, 0, 60000)
        if result != 6:
            return Response(status=403)
        value = secrets.token_urlsafe(32)
        with closing(devices()) as db, db:
            db.execute("INSERT INTO devices VALUES (?)", (digest(value),))
        response = Response(status=204)
        response.set_cookie("dot_device", value, max_age=31536000, secure=True, httponly=True, samesite="Strict")
        return response
    finally:
        pair_lock.release()


@app.get("/")
def index():
    return send_from_directory(ROOT, "index.html")


@app.get("/livekit.js")
def client_script():
    return send_from_directory(ROOT, "livekit.js")


@app.post("/session")
def connection():
    if not request.is_json:
        return Response(status=415)
    if request.headers.get("Origin") != "https://jupiter:48762" or not approved(request.cookies.get("dot_device", "")):
        return Response(status=403)
    from display_bridge import snapshot
    if snapshot()['phone']:
        return Response(status=409)
    workbench = isinstance(request.json, dict) and request.json.get("workbench") is True
    room = f"ava-{uuid4().hex}"
    token = (
        api.AccessToken()
        .with_identity(f"dot-{uuid4().hex}")
        .with_ttl(timedelta(minutes=5))
        .with_grants(api.VideoGrants(
            room_join=True, room=room, can_subscribe=True,
            can_publish_sources=["microphone"], can_publish_data=workbench,
        ))
        .with_room_config(api.RoomConfiguration(
            agents=[api.RoomAgentDispatch(agent_name="dot-workbench")]
        ))
        .to_jwt()
    )
    preview = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "voice-host" / "inbox-preview.json"
    rows = []
    if workbench and preview.is_file():
        try:
            candidate=json.loads(preview.read_text(encoding="utf-8-sig"))
            if isinstance(candidate,list) and 4 <= len(candidate) <= 7 and all(isinstance(r,list) and len(r)==4 and all(isinstance(v,str) for v in r) for r in candidate):
                rows=candidate
        except (OSError,ValueError):
            pass
    response = jsonify(inbox_preview=rows,url=os.environ["LIVEKIT_URL"], token=token, sample_alert=False)
    response.headers["Cache-Control"] = "no-store"
    return response




@app.get("/alerts")
def alerts():
    if request.args.get("visual") != "1":
        return Response(status=200)  # Older idle panels have a speech-only message handler.
    return send_from_directory(ROOT, "alerts.html")


@app.post("/alerts/<action>")
def idle_alert(action):
    from clinic_updates import local, setup, finish, pending_level
    if not request.is_json or request.headers.get("Origin") != "https://jupiter:48762" or not approved(request.cookies.get("dot_device","")):
        return Response(status=403)
    if action == "display":
        from display_bridge import snapshot
        data=request.get_json()
        cursor=data.get("cursor",0) if isinstance(data,dict) else None
        if type(cursor) is not int or not 0 <= cursor < 2**63:
            return Response(status=400)
        response=jsonify(snapshot(cursor))
    elif action == "claim":
        item = None  # Older widgets must not acquire idle playback leases.
        response = jsonify({"lease":item[0],"message":item[1]} if item else {})
    elif action == "pending":
        with local() as db:
            setup(db)
            level=pending_level(db)
        response=jsonify({"pending":level!="clear","level":level})
    elif action == "ack":
        data=request.get_json()
        if not isinstance(data,dict) or not isinstance(data.get("lease"),str) or type(data.get("played")) is not bool:
            return Response(status=400)
        finish(data["lease"],data["played"])
        response = Response(status=204)
    else:
        return Response(status=404)
    response.headers["Cache-Control"]="no-store"
    return response

@app.get("/voice.js")
def voice_script():
    return send_from_directory(ROOT, "voice.js")



if __name__ == "__main__":
    load_settings()
    from werkzeug.serving import make_server
    keys = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "voice-host"
    server = make_server("0.0.0.0", 48762, app, threaded=True,
                         ssl_context=(str(keys / "host.pem"), str(keys / "host.key")))
    server.serve_forever()

