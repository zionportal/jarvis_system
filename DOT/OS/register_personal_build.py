"""Register the personal Windows build with the DOT voice service on Jupiter."""
import hashlib
import os
from pathlib import Path
import secrets
import sqlite3

host = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "voice-host"
key = host / "personal-build.key"
try:
    with key.open("x", encoding="ascii") as output:
        output.write(secrets.token_urlsafe(32))
except FileExistsError:
    pass

credential = key.read_text(encoding="ascii")
if len(credential) < 40:
    raise ValueError("Personal build credential is incomplete.")
with sqlite3.connect(host / "devices.sqlite") as db:
    db.execute("CREATE TABLE IF NOT EXISTS devices (digest TEXT PRIMARY KEY)")
    db.execute("INSERT OR IGNORE INTO devices VALUES (?)",
               (hashlib.sha256(credential.encode("ascii")).hexdigest(),))
