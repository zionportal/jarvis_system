"""Import a normalized provider JSON array into Pantheon's measurement history."""
import argparse
from datetime import datetime, timezone
from decimal import Decimal
import json
from pathlib import Path
import uuid

from dotenv import dotenv_values
import psycopg
from psycopg.types.json import Jsonb

from brain import LOGIN
from client_board import PROJECTS


def timestamp(value):
    date=datetime.fromisoformat(value.replace("Z","+00:00"))
    if date.tzinfo is None: raise ValueError("Timestamps need a timezone")
    return date.astimezone(timezone.utc).isoformat()


def ingest(db,kind,r):
    if kind=="ranking":
        if r["project"] not in {p.name for p in PROJECTS.iterdir() if p.is_dir()}:
            raise ValueError("Unknown Kyle project")
        checked=timestamp(r["checked_at"])
        context={k:r[k] for k in ("source","market","device","engine")}
        if type(r["position"]) is not int or r["position"]<1: raise ValueError("Invalid position")
        key=dict(client="Kyle Konet",project=r["project"],keyword=r["keyword"],site=r["site"])
        oid=uuid.uuid5(uuid.NAMESPACE_URL,json.dumps([key,checked,context],sort_keys=True))
        db.execute("""INSERT INTO pantheon."keywordMetricObservations_DB"
            (observation_id,keyword_and_site_links,metric_and_value,unit,measurement_period_and_checked_date,source_and_location_device_context_where_available)
            VALUES(%s,%s,%s,'position',%s,%s) ON CONFLICT(observation_id) DO NOTHING""",
            (oid,Jsonb(key),Jsonb(dict(metric="organic_position",value=r["position"])),Jsonb(dict(checked_at=checked)),Jsonb(context)))
        stored=db.execute('SELECT metric_and_value FROM pantheon."keywordMetricObservations_DB" WHERE observation_id=%s',(oid,)).fetchone()[0]
        if stored["value"]!=r["position"]: raise ValueError("Conflicting observation at the same timestamp")
    else:
        identity=[r[k] for k in ("platform","account_ref","resource_ref","metric","unit")]
        identity.extend(timestamp(r[k]) for k in ("period_start","period_end","observed_at"))
        value=Decimal(str(r["value"]))
        if not value.is_finite():raise ValueError("Invalid metric value")
        db.execute("INSERT INTO pantheon.channel_metric_observations VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",(*identity,value,r["source_ref"]))
        stored=db.execute("""SELECT value,source_ref FROM pantheon.channel_metric_observations WHERE
          (platform,account_ref,resource_ref,metric,unit,period_start,period_end,observed_at)=(%s,%s,%s,%s,%s,%s,%s,%s)""",identity).fetchone()
        if stored!=(value,r["source_ref"]):raise ValueError("Conflicting channel observation")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind",choices=["ranking","channel"])
    parser.add_argument("json_file",type=Path)
    args=parser.parse_args()
    rows=json.loads(args.json_file.read_text(encoding="utf-8-sig"))
    config=dotenv_values(Path(__file__).resolve().parents[1]/".env")
    with psycopg.connect(config["SUPABASE_POSTGRES"],sslmode="verify-full",sslrootcert=str(LOGIN.with_name("supabase-ca.crt"))) as db:
        for row in rows:ingest(db,args.kind,row)
    print("Verified observations:",len(rows))
