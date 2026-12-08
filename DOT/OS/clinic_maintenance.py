"""Due-only public publication checks and private editorial measurements."""
from urllib.parse import urlsplit
from datetime import datetime, timezone
import json
import time

import httpx
from brain import local
from clinic_updates import emit

GUIDE="https://developers.google.com/search/docs/fundamentals/creating-helpful-content"


def setup(db):
    db.execute("""CREATE TABLE IF NOT EXISTS clinic_followups(post_id INTEGER PRIMARY KEY,
        status TEXT, keyword TEXT,location TEXT,device TEXT,next_check INTEGER, evidence TEXT)""")
    db.execute("CREATE TABLE IF NOT EXISTS clinic_lessons(week TEXT PRIMARY KEY,record TEXT)")


def track(db,result):
    setup(db)
    if result.get("status") in ("scheduled","published") and result.get("post_id"):
        db.execute("INSERT OR IGNORE INTO clinic_followups VALUES(?,?,?,?,?,0,NULL)",
                   (int(result["post_id"]),result["status"],result.get("keyword"),result.get("location"),result.get("device")))


def run():
    now=int(time.time())
    week=datetime.now(timezone.utc).strftime("%G-W%V")
    with local() as db:
        setup(db)
        due=db.execute("SELECT post_id,status,keyword,location,device FROM clinic_followups WHERE next_check<=? LIMIT 5",(now,)).fetchall()
        learn=not db.execute("SELECT 1 FROM clinic_lessons WHERE week=?",(week,)).fetchone()
    for pid,status,keyword,location,device in due:
        evidence={}
        if status=="scheduled":
            response=httpx.get(f"https://public-api.wordpress.com/rest/v1.1/sites/259056077/posts/{pid}",timeout=10)
            if response.status_code==200:
                post=response.json()
                link=urlsplit(post.get("URL",""))
                if (post.get("ID")==pid and post.get("status")=="publish" and link.scheme=="https" and
                        link.hostname and link.hostname.endswith(".wordpress.com")):
                    public=httpx.get(post["URL"],timeout=10,follow_redirects=True)
                    if public.is_success:
                        emit(f"clinic-live/{pid}",f"Advanced Injury Care Clinic's scheduled article is now public. I verified the public page for WordPress post {pid}.")
                        status="published"
        with local() as db:
            if keyword and location and device:
                rows=db.execute("SELECT position,checked_at,context FROM rankings WHERE project=? AND keyword=? ORDER BY checked_at DESC",("Advanced Injury Care Clinic",keyword))
                for position,date,raw in rows:
                    context=json.loads(raw or "{}")
                    if context.get("location")==location and context.get("device")==device:
                        evidence={"position":position,"checked_at":date,"location":location,"device":device}
                        break
            db.execute("UPDATE clinic_followups SET status=?,next_check=?,evidence=? WHERE post_id=?",
                       (status,now+(14400 if status=="scheduled" else 604800),json.dumps(evidence or {"rank":"no matching verified observation"}),pid))
    if learn:
        page=httpx.get(GUIDE,timeout=12,follow_redirects=True)
        page.raise_for_status()
        if "people-first" in page.text.lower():
            record={"source":GUIDE,"retrieved":now,"guidance":"Create content for an intended audience.",
                    "experiment":"For the next ten Nashville candidates, record the specific reader benefit and exclude duplicate coverage.",
                    "measure":"Count distinct useful stories among ten candidates; ranking impact is unverified."}
            with local() as db:
                db.execute("INSERT OR IGNORE INTO clinic_lessons VALUES(?,?)",(week,json.dumps(record)))
