"""Durable event-driven review for the Nashville clinic."""
import hashlib
import json
import re

import uuid
from brain import local
import clinic_updates


def eligible(channel, title):
    text = title.casefold()
    if channel == "SEO research" or any(term in text for term in ("suicide", "bon jovi", "bridge rescue", "killed", "fatal crash")):
        return False
    if "advanced injury care clinic" in text:
        return True
    return channel == "local topic" and "nashville" in text and any(term in text for term in
        ("traffic safety", "workplace safety", "pedestrian safety", "crosswalk", "injury prevention", "safety workshop"))


def process(review=None):
    with local() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS clinic_editor_jobs(
            id TEXT PRIMARY KEY, candidates TEXT NOT NULL, state TEXT NOT NULL,
            due INTEGER DEFAULT 0, lease TEXT, outcome TEXT)""")
        db.execute("CREATE TABLE IF NOT EXISTS clinic_editor_seen(signal TEXT PRIMARY KEY)")
        if not db.in_transaction:
            db.execute("BEGIN IMMEDIATE")
        rows=db.execute("""SELECT id,title,url,channel,source_date FROM clinic_marketing_signals
            WHERE id NOT IN (SELECT signal FROM clinic_editor_seen) ORDER BY discovered,id""").fetchall()
        for sid,title,url,channel,stamp in rows:
            if eligible(channel,title):
                headline=re.split(r"\s[-–|]\s",title)[0].casefold().strip()
                key=hashlib.sha256((stamp[:10]+" "+headline).encode()).hexdigest()
                candidate=dict(id=sid,title=title,url=url,channel=channel,source_date=stamp)
                db.execute("INSERT OR IGNORE INTO clinic_editor_jobs(id,candidates,state) VALUES(?,?,'queued')",
                           (key,json.dumps([candidate])))
            db.execute("INSERT OR IGNORE INTO clinic_editor_seen VALUES(?)",(sid,))
        token=uuid.uuid4().hex
        job=db.execute("""UPDATE clinic_editor_jobs SET state='running',due=unixepoch()+1800,lease=?
            WHERE id=(SELECT id FROM clinic_editor_jobs WHERE state IN ('queued','running','blocked')
            AND due<=unixepoch() ORDER BY due,rowid LIMIT 1) RETURNING id,candidates""",(token,)).fetchone()
    if not job:
        return
    try:
        if review is None:
            from clinic_editor import review
        result=review(job[0],json.loads(job[1]))
        state=result["status"]
        if state not in ("published","scheduled","skipped","blocked") or not result.get("summary"):
            raise ValueError("Invalid editorial response")
        if state in ("published","scheduled") and not (result.get("post_id") and result.get("url")):
            raise ValueError("Missing WordPress receipt")
    except Exception as exc:
        state="blocked"
        result=dict(status=state,summary="Advanced Injury Care Clinic editorial review needs reconciliation: "+type(exc).__name__)
    with local() as db:
        changed=db.execute("""UPDATE clinic_editor_jobs SET state=?,outcome=?,lease=NULL,due=unixepoch()+14400
            WHERE id=? AND lease=?""",(state,json.dumps(result),job[0],token)).rowcount
        if changed and state in ("scheduled","published"):
            from clinic_maintenance import track
            track(db,result)
        if changed and state!="skipped":
            clinic_updates.setup(db)
            db.execute("""INSERT OR IGNORE INTO clinic_updates(source,message,created)
                VALUES(?,?,unixepoch())""",("clinic-editor/"+job[0]+"/"+state,result["summary"][:700]))
    return state

