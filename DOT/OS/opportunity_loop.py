"""Scheduled, evidence-only discovery for the first Jupiter opportunity loop."""
import argparse
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from uuid import NAMESPACE_URL, uuid5

import psycopg
from ddgs import DDGS

from brain import ROOT, LOGIN

REPORT = ROOT / "opportunities" / "latest.json"
QUERIES = {
    "spreadsheet": "Upwork Excel Spreadsheet Cleanup freelance job apply Upwork",
    "local SEO": "Upwork local SEO audit small business freelance job apply Upwork",
}
JOB = re.compile(r"/freelance-jobs/apply/[^/]*_(~[0-9]+)/?$")


def capture(db, key, source, family, title, evidence, ref):
    uid = uuid5(NAMESPACE_URL, "dot:opportunity:" + key)
    db.execute("""INSERT INTO pantheon.jarvis_opportunities(id,source,family,title,evidence,source_ref)
        VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT(id) DO UPDATE SET
        title=excluded.title,evidence=excluded.evidence,source_ref=excluded.source_ref,last_seen=now()""",
        (uid, source, family, title, evidence, ref))
    return str(uid)


def discover(db):
    sources = {}
    for family, query in QUERIES.items():
        found = set()
        try:
            try:
                results = DDGS(timeout=10).text(query, backend="bing", max_results=12)
            except Exception:
                results = DDGS(timeout=10).text(query, backend="duckduckgo", max_results=12)
        except Exception as error:
            sources["Upwork index / " + family] = {"error": type(error).__name__}
            continue
        for r in results:
            u = urlsplit(r.get("href", ""))
            match = JOB.fullmatch(u.path)
            if u.scheme != "https" or u.hostname not in {"upwork.com","www.upwork.com","research.upwork.com"} or not match:
                continue
            ref = "https://www.upwork.com" + u.path
            found.add(capture(db, match[1], "upwork", family, r["title"][:250],
                              "Indexed listing; availability and buyer budget unverified. " + r.get("body","")[:500], ref))
        sources["Upwork index / " + family] = {"listings":len(found)}
    works = db.execute("SELECT id,title,status,next_action FROM pantheon.jarvis_kyle_work ORDER BY id").fetchall()
    for uid, title, status, action in works:
        capture(db,str(uid),"kyle","local SEO",title,
                f"Existing client scope. Status: {status}. Ledger next action: {action}. Confirm scope before offering extra work.",
                "pantheon.workAndHandoffs_DB/" + str(uid))
    sources["Kyle work ledger"] = {"records":len(works)}
    return sources


def evaluate(db):
    rows=db.execute("""SELECT o.id,o.source,o.family,o.title,o.source_ref,o.last_seen,
        coalesce(array_agg(distinct e.kind) filter(where e.kind is not null),'{}'),
        coalesce(sum(case when e.kind='paid' then e.usd when e.kind in ('cost','refunded') then -e.usd end),0)
        FROM pantheon.jarvis_opportunities o LEFT JOIN pantheon.jarvis_market_events e ON e.opportunity_id=o.id
        GROUP BY o.id ORDER BY o.last_seen DESC,o.title,o.id""").fetchall()
    proven={}
    for _,source,family,_,_,_,events,net in rows:
        if 'paid' in events and 'delivered' in events and net>0:
            proven[source,family]=proven.get((source,family),0)+1
    agenda=[]
    for uid,source,family,title,ref,last,events,net in rows:
        if 'declined' in events or 'refunded' in events:
            stage="review outcome"
        elif 'delivered' in events and 'paid' in events:
            stage="review repeatability"
        elif 'delivered' in events:
            stage="check settlement"
        elif 'accepted' in events or 'paid' in events:
            stage="fulfill commitment"
        elif 'offer' in events:
            stage="check buyer response"
        elif source=="upwork":
            stage="verify live listing and bid terms"
        else:
            stage="verify existing scope and any additional buyer request"
        agenda.append(dict(id=str(uid),source=source,family=family,title=title,source_ref=ref,
                           next_action=stage, observed=last.isoformat(), related_paid_deliveries=proven.get((source,family),0)))
    order=["fulfill commitment","check settlement","check buyer response","verify live listing and bid terms",
           "verify existing scope and any additional buyer request","review repeatability","review outcome"]
    return sorted(agenda,key=lambda x:(min(order.index(x["next_action"]),3),
                                       -x["related_paid_deliveries"],order.index(x["next_action"])))


def run():
    with psycopg.connect(**json.loads(LOGIN.read_text()),connect_timeout=8) as db:
        if not db.execute("select pg_try_advisory_xact_lock(6722109)").fetchone()[0]:
            return
        sources=discover(db)
        available=db.execute("select 15-coalesce(sum(connects),0) from pantheon.jarvis_pilot_bids").fetchone()[0]
        report=dict(pilot_connects_remaining=available,checked=datetime.now(timezone.utc).isoformat(),sources=sources,agenda=evaluate(db))
        REPORT.parent.mkdir(parents=True,exist_ok=True)
        tmp=REPORT.with_name(f"latest-{os.getpid()}.tmp")
        tmp.write_text(json.dumps(report,indent=2),encoding="utf-8")
        db.commit()
        os.replace(tmp,REPORT)
        print(json.dumps(sources))


def record(args):
    # Only the operator imports verified receipts; the background reader cannot mint outcomes.
    from install_brain import ROOT as OS_ROOT, BRAIN, conninfo_to_dict, dotenv_values
    params=conninfo_to_dict(dotenv_values(OS_ROOT.parent/".env")["SUPABASE_POSTGRES"])
    if params["host"]!="db.bitblgltzpmkgryfxxxe.supabase.co":
        raise ValueError("Unexpected project")
    with psycopg.connect(**dict(params,sslmode="verify-full",
                         sslrootcert=str(BRAIN.parent/"voice-host/supabase-ca.crt")),connect_timeout=8) as db:
        key=(args.opportunity_id,args.kind,args.receipt)
        db.execute("""insert into pantheon.jarvis_market_events(opportunity_id,kind,receipt,usd)
                      values(%s,%s,%s,%s) on conflict(opportunity_id,kind,receipt) do nothing""",(*key,args.usd))
        saved=db.execute("""select usd from pantheon.jarvis_market_events
                            where opportunity_id=%s and kind=%s and receipt=%s""",key).fetchone()
        if saved!=(args.usd,):
            raise ValueError("Receipt conflicts with the recorded amount")


if __name__=="__main__":
    from decimal import Decimal
    cli=argparse.ArgumentParser(description=__doc__)
    subs=cli.add_subparsers(dest="command")
    event=subs.add_parser("record",help="Import an operator-verified buyer or financial event")
    event.add_argument("opportunity_id")
    event.add_argument("kind",choices=["offer","declined","accepted","paid","cost","delivered","refunded"])
    event.add_argument("receipt",help="Stable source record reference")
    event.add_argument("--usd",type=Decimal)
    args=cli.parse_args()
    if args.command=="record":
        record(args)
    run()