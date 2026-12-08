"""Handoff between the Codex clinic editor and Jarvis voice sessions."""
import argparse
import json
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from brain import local


def setup(db):
    db.execute("""CREATE TABLE IF NOT EXISTS clinic_updates (
        source TEXT PRIMARY KEY, message TEXT NOT NULL, created INTEGER NOT NULL,
        lease TEXT, until_ts INTEGER DEFAULT 0, delivered INTEGER)""")


    if "expires_at" not in {r[1] for r in db.execute("PRAGMA table_info(clinic_updates)")}:
        db.execute("ALTER TABLE clinic_updates ADD COLUMN expires_at INTEGER")


def emit(source, message):
    if not source.strip() or not message.strip() or len(message)>700:
        raise ValueError("Supply a stable source and a short verified update")
    with local() as db:
        setup(db)
        db.execute("INSERT OR IGNORE INTO clinic_updates(source,message,created) VALUES(?,?,?)",
                   (source,message,int(time.time())))
        return db.execute("SELECT message FROM clinic_updates WHERE source=?", (source,)).fetchone()[0]


URGENT_SQL = "(source LIKE 'weather/racine/%' OR source LIKE 'urgent/%')"

def pending_level(db):
    row=db.execute(f"""SELECT max(CASE WHEN {URGENT_SQL} THEN 2 ELSE 1 END)
        FROM clinic_updates WHERE delivered IS NULL AND (expires_at IS NULL OR expires_at>unixepoch())""").fetchone()
    return ("clear","orange","red")[row[0] or 0]

def claim(urgent_only=False):
    with local() as db:
        setup(db)
        token=uuid.uuid4().hex
        return db.execute(f"""UPDATE clinic_updates SET lease=?,until_ts=unixepoch()+180
          WHERE source=(SELECT source FROM clinic_updates WHERE delivered IS NULL AND until_ts<=unixepoch()
          AND (expires_at IS NULL OR expires_at>unixepoch()) AND (?=0 OR {URGENT_SQL}) ORDER BY {URGENT_SQL} DESC,created,source LIMIT 1) RETURNING lease,message,source""",(token,urgent_only)).fetchone()


def finish(token, played):
    with local() as db:
        db.execute("""UPDATE clinic_updates SET delivered=CASE WHEN ? THEN unixepoch() ELSE NULL END,
                   lease=NULL,until_ts=0 WHERE lease=?""",(played,token))


def report():
    with local() as db:
        setup(db)
        records=db.execute("SELECT source,message FROM clinic_updates WHERE expires_at IS NULL AND source NOT LIKE 'gmail/%' ORDER BY created DESC LIMIT 4").fetchall()
        present=db.execute("SELECT 1 FROM sqlite_master WHERE name='clinic_watch_health'").fetchone()
        checks=db.execute("SELECT channel,checked,result FROM clinic_watch_health").fetchall() if present else []
        return {"checks":checks,"verified_updates":records}


def run_codex(prompt, schema=None):
    cli=shutil.which("codex.exe")
    if not cli:
        import os
        candidates=list((Path(os.environ["LOCALAPPDATA"])/"OpenAI/Codex/bin").glob("*/codex.exe"))
        cli=str(max(candidates,key=lambda p:p.stat().st_mtime))
    with tempfile.TemporaryDirectory() as tmp:
        output=Path(tmp)/"brief.txt"

        options=[]
        if schema is not None:
            schema_path=Path(tmp)/"response-schema.json"
            schema_path.write_text(json.dumps(schema),encoding="utf-8")
            options=["--output-schema",str(schema_path)]
        subprocess.run([cli,"exec","--ignore-user-config","--ephemeral","--skip-git-repo-check","--sandbox","read-only",
                        *options,"-o",str(output),"-"],input=prompt.encode(),cwd=tmp,stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL,timeout=75,check=True,creationflags=subprocess.CREATE_NO_WINDOW)
        return output.read_text(encoding="utf-8").strip()


def codex_brief():
    return run_codex("Summarize this clinic status in two sentences. Feed hits are unverified. Use no tools. Data: "+json.dumps(report()))

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("message")
    args=parser.parse_args()
    print(emit(args.source,args.message))
