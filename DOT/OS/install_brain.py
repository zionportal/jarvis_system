"""Install the private Workbench migration on the configured ava-os host."""
import json
import os
from pathlib import Path
import secrets
from urllib.request import urlopen

from dotenv import dotenv_values
import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict

ROOT = Path(__file__).resolve().parent
BRAIN = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "Brain"
MIGRATION = ROOT / "migrations" / "20261205120000_workbench_memory.sql"


def install():
    config = dotenv_values(ROOT.parent / ".env")
    params = conninfo_to_dict(config["SUPABASE_POSTGRES"])
    if params["host"] != "db.bitblgltzpmkgryfxxxe.supabase.co":
        raise ValueError("Unexpected project")
    BRAIN.mkdir(parents=True, exist_ok=True)
    private = BRAIN.parent / "voice-host" / "brain-login.json"
    cert = private.with_name("supabase-ca.crt")
    if not cert.exists():
        cert.write_bytes(urlopen("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",timeout=10).read())
    # Persist first so an interrupted initial migration can safely retry.
    if not private.exists():
        with private.open("x") as f:
            json.dump(dict(host=params["host"],port=params.get("port",5432),dbname=params.get("dbname","postgres"),
                           user="dot_brain_writer",password=secrets.token_urlsafe(48),sslmode="verify-full",sslrootcert=str(cert)), f)
    credentials=json.loads(private.read_text())
    with psycopg.connect(**dict(params,sslmode="verify-full",sslrootcert=str(cert)),connect_timeout=8) as db:
        db.execute("select pg_advisory_xact_lock(7392105)")
        for migration in sorted(MIGRATION.parent.glob("*.sql")):
            version,name=migration.stem.split("_",1)
            if db.execute("select 1 from supabase_migrations.schema_migrations where version=%s",(version,)).fetchone():
                continue
            statement=migration.read_text(encoding="utf-8-sig")
            db.execute(statement)
            if migration==MIGRATION:
                db.execute(sql.SQL("ALTER ROLE dot_brain_writer PASSWORD {}").format(sql.Literal(credentials["password"])))
            db.execute("insert into supabase_migrations.schema_migrations(version,name,statements) values(%s,%s,%s)",(version,name,[statement]))
    with psycopg.connect(**credentials,connect_timeout=8) as db:
        print("Verified Brain role:",db.execute("select current_user").fetchone()[0])


if __name__=="__main__":
    install()
