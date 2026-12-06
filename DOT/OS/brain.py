"""Jupiter's local Workbench index, public search cache, and private memory sync."""
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import sha256
import json
import logging
import os
from pathlib import Path
import sqlite3
import tempfile
import threading
import time

import psycopg
from psycopg.types.json import Jsonb

ROOT = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "Brain"
LOGIN = ROOT.parent / "voice-host" / "brain-login.json"
log = logging.getLogger(__name__)
_refreshing = set()
_guard = threading.Lock()


@contextmanager
def local():
    ROOT.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(ROOT/"index.sqlite", timeout=5)
    try:
        with db:
            db.execute("pragma journal_mode=wal")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS memory(kind TEXT,scope TEXT,item_key TEXT,payload TEXT NOT NULL,
                    changed_at TEXT NOT NULL,pending INTEGER NOT NULL,PRIMARY KEY(kind,scope,item_key));
                CREATE INDEX IF NOT EXISTS memory_recent ON memory(kind,changed_at DESC);
                CREATE TABLE IF NOT EXISTS rankings(id TEXT PRIMARY KEY,project TEXT,keyword TEXT,position TEXT,checked_at TEXT,context TEXT);
                CREATE INDEX IF NOT EXISTS rankings_project ON rankings(project,checked_at DESC);
                CREATE TABLE IF NOT EXISTS project_sources(project TEXT,path TEXT,title TEXT,modified REAL,PRIMARY KEY(project,path));
                CREATE INDEX IF NOT EXISTS project_sources_title ON project_sources(project,title);
                CREATE TABLE IF NOT EXISTS project_scan(project TEXT PRIMARY KEY,checked REAL);
                CREATE TABLE IF NOT EXISTS searches(query TEXT PRIMARY KEY,file TEXT NOT NULL,checked REAL NOT NULL);
            """)
            yield db
    finally:
        db.close()


def remember(kind,scope,key,payload):
    stamp=datetime.now(timezone.utc).isoformat()
    with local() as db:
        db.execute("INSERT INTO memory VALUES(?,?,?,?,?,1) ON CONFLICT(kind,scope,item_key) DO UPDATE SET payload=excluded.payload,changed_at=excluded.changed_at,pending=1 WHERE excluded.changed_at>=memory.changed_at",
                   (kind,scope,key,json.dumps(payload),stamp))


def recall(kind,scope=None):
    with local() as db:
        rows=db.execute("SELECT payload FROM memory WHERE kind=? AND (? IS NULL OR scope=?) ORDER BY changed_at DESC LIMIT 30",(kind,scope,scope)).fetchall()
    return [json.loads(r[0]) for r in rows]


def sync():
    with local() as db:
        pending=db.execute("SELECT kind,scope,item_key,payload,changed_at FROM memory WHERE pending=1").fetchall()
    with psycopg.connect(**json.loads(LOGIN.read_text()),connect_timeout=5) as cloud:
        for kind,scope,key,body,stamp in pending:
            cloud.execute("""INSERT INTO pantheon.workbench_memory AS m VALUES (%s,%s,%s,%s,%s)
                ON CONFLICT(kind,scope,item_key) DO UPDATE SET payload=excluded.payload,changed_at=excluded.changed_at
                WHERE excluded.changed_at>=m.changed_at""",(kind,scope,key,Jsonb(json.loads(body)),stamp))
        ranks=cloud.execute("SELECT observation_id,project,keyword,position,checked_at,context FROM pantheon.workbench_rankings").fetchall()
        remote=cloud.execute("SELECT kind,scope,item_key,payload,changed_at FROM pantheon.workbench_memory").fetchall()
    with local() as db:
        db.execute("DELETE FROM rankings")
        db.executemany("INSERT INTO rankings VALUES(?,?,?,?,?,?)",[(str(i),p,k,v,t,json.dumps(c)) for i,p,k,v,t,c in ranks])
        for kind,scope,key,payload,stamp in remote:
            db.execute("""INSERT INTO memory VALUES(?,?,?,?,?,0) ON CONFLICT(kind,scope,item_key) DO UPDATE SET
                payload=excluded.payload, changed_at=excluded.changed_at,pending=0 WHERE excluded.changed_at>=memory.changed_at""",
                (kind,scope,key,json.dumps(payload),stamp.astimezone(timezone.utc).isoformat()))


def public_news(query,fetch):
    key=" ".join(query.casefold().split())[:200]
    def refresh():
        result=fetch(query)
        if not result:return result
        folder=ROOT/"searches";folder.mkdir(parents=True,exist_ok=True)
        name=sha256(key.encode()).hexdigest()+".json"
        checked=time.time()
        with tempfile.NamedTemporaryFile(mode="w",encoding="utf8",delete=False,dir=folder) as f:
            json.dump(dict(schema=1,query=key,checked_at=datetime.fromtimestamp(checked,timezone.utc).isoformat(),stories=result),f)
        os.replace(f.name,folder/name)
        with local() as db:
            db.execute("INSERT OR REPLACE INTO searches VALUES(?,?,?)",(key,name,checked))
        return result
    with local() as db:
        row=db.execute("SELECT file,checked FROM searches WHERE query=?",(key,)).fetchone()
    if row:
        try:
            cached=json.loads((ROOT/"searches"/row[0]).read_text(encoding="utf8"))["stories"]
        except (OSError,ValueError,KeyError):
            return refresh()
        if time.time()-row[1]>900:
            def background():
                try: refresh()
                except Exception: log.warning("News cache refresh unavailable")
                finally:
                    with _guard:_refreshing.discard(key)
            with _guard:
                if key not in _refreshing:
                    _refreshing.add(key)
                    threading.Thread(target=background,daemon=True).start()
            cached=[list(story) for story in cached]
            for story in cached:
                story[1]+=" · cached "+datetime.fromtimestamp(row[1],timezone.utc).strftime("%b %d %H:%M UTC")
        return cached
    return refresh()

def project_rankings(project):
    with local() as db:
        rows=db.execute("SELECT keyword,position,checked_at,context FROM rankings WHERE project=? ORDER BY checked_at DESC LIMIT 20",(project,)).fetchall()
    return [dict(keyword=k,position=v,checked_at=t,context=json.loads(c)) for k,v,t,c in rows]

def project_files(folder, search=None, limit=3):
    """Index references only. Read original content from the owning project."""
    project=folder.name
    with local() as db:
        last=db.execute("SELECT checked FROM project_scan WHERE project=?",(project,)).fetchone()
        if not last or time.time()-last[0]>300:
            files=[(project,str(p.relative_to(folder)),p.stem,p.stat().st_mtime) for p in (folder/"Deliverables and Reviews").rglob("*.md") if p.is_file()]
            db.execute("DELETE FROM project_sources WHERE project=?",(project,))
            db.executemany("INSERT OR REPLACE INTO project_sources VALUES(?,?,?,?)",files)
            db.execute("INSERT OR REPLACE INTO project_scan VALUES(?,?)",(project,time.time()))
        rows=db.execute("SELECT path FROM project_sources WHERE project=? AND (? IS NULL OR instr(lower(title),lower(?))>0) ORDER BY modified DESC,path LIMIT ?",(project,search,search,limit)).fetchall()
    return [folder/path for path, in rows]
