from contextlib import closing
from pathlib import Path
import os
import sqlite3
import time


def database():
    path = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "voice-host" / "display.sqlite"
    db = sqlite3.connect(path, timeout=3)
    db.execute("CREATE TABLE IF NOT EXISTS phones(room TEXT PRIMARY KEY, seen REAL)")
    db.execute("CREATE TABLE IF NOT EXISTS flyouts(id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT, seen REAL, topic TEXT, payload TEXT)")
    return db


def heartbeat(room, active):
    now = time.time()
    with closing(database()) as db, db:
        db.execute("DELETE FROM phones WHERE seen < ?", (now-10,))
        db.execute("DELETE FROM flyouts WHERE seen < ?", (now-60,))
        if active:
            db.execute("INSERT OR REPLACE INTO phones VALUES (?,?)", (room, now))
        else:
            db.execute("DELETE FROM phones WHERE room=?", (room,))


def publish(room, topic, payload):
    with closing(database()) as db, db:
        db.execute("INSERT INTO flyouts(room,seen,topic,payload) VALUES(?,?,?,?)",
                   (room,time.time(),topic,payload.decode("utf-8")))


def snapshot(cursor=0):
    now = time.time()
    with closing(database()) as db, db:
        active = db.execute("SELECT 1 FROM phones WHERE seen >= ? LIMIT 1",(now-10,)).fetchone()
        rows = db.execute("""SELECT id,topic,payload FROM flyouts JOIN phones USING(room)
            WHERE id>? AND phones.seen>=? AND flyouts.seen>=? ORDER BY id LIMIT 100""",
            (cursor,now-10,now-60)).fetchall()
        return {"phone":bool(active),"events":rows}
