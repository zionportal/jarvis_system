"""Read-only external provider catalog and bounded keyless JSON transport."""
import argparse
import atexit
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import threading
import time
from urllib.parse import urlsplit

import httpx

CLIENT = httpx.Client(timeout=httpx.Timeout(8,connect=4), follow_redirects=False,
                      headers={"User-Agent":"Jarvis-DOT/1.0 personal research (+https://github.com/zionportal)"})
atexit.register(CLIENT.close)
SLOTS = threading.BoundedSemaphore(3)
MAX_BYTES = 3000000


def pypi(query, get):
    parts = query.split()
    if len(parts) not in (1,2) or not all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._+-]{0,99}", part) for part in parts):
        raise ValueError("Supply the public package name and optionally one version.")
    data = get("/pypi/"+"/".join(parts)+"/json")
    info = data["info"]
    return [dict(title=f"{info['name']} {info['version']}",url=info["release_url"],
                 python=info.get("requires_python"),advisories=[
                     {"id": v["id"], "fixed_in": v.get("fixed_in",[])} for v in data["vulnerabilities"][:12]],
                 coverage="Known advisories reported by PyPI for this release.")]


def economy(query, get):
    parts = query.upper().split()
    metrics = {"GDP":"NY.GDP.MKTP.CD","POPULATION":"SP.POP.TOTL","INFLATION":"FP.CPI.TOTL.ZG"}
    if len(parts)!=2 or not re.fullmatch("[A-Z]{3}",parts[0]) or parts[1] not in metrics:
        raise ValueError("Supply a three-letter country code and GDP, population or inflation.")
    country, metric=parts
    indicator=metrics[metric]
    data=get(f"/v2/country/{country}/indicator/{indicator}",{"format":"json","per_page":10})
    rows=[]
    for item in data[1] or []:
        if item["value"] is not None:
            rows.append(dict(title=item["indicator"]["value"],place=item["country"]["value"],
                             year=item["date"],value=item["value"],url=f"https://data.worldbank.org/indicator/{indicator}?locations={country}"))
    return rows[:3]


def federal_register(query, get):
    if not query.strip():
        raise ValueError("Supply a public topic.")
    data=get("/api/v1/documents.json",{"conditions[term]":query,"per_page":4,"order":"newest"})
    return [dict(title=row["title"],url=row["html_url"],published=row["publication_date"],
                 document_type=row["type"]) for row in data["results"]]


def providers():
    from world_earth import PROVIDERS as earth
    from world_reference import PROVIDERS as reference
    from world_news import PROVIDERS as news
    return {**earth, **reference, **news,
            "government.notices":("Recent US Federal Register documents matching a public topic.","https://www.federalregister.gov/developers/documentation/api/v1","www.federalregister.gov",900,federal_register),
            "economy.indicator":("Historical GDP in current USD, population, or annual inflation; example USA GDP.","https://datahelpdesk.worldbank.org/knowledgebase/articles/898581-api-basic-call-structures","api.worldbank.org",86400,economy),"software.package":("Public Python package release and known security fixes. Supply name and optional version.",
            "https://docs.pypi.org/api/json/","pypi.org",900,pypi)}


def database():
    folder=Path(os.environ["LOCALAPPDATA"])/"DOT"/"Brain"
    folder.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(folder/"index.sqlite",timeout=4)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS world_cache(key TEXT PRIMARY KEY,at INTEGER,body TEXT);
        CREATE TABLE IF NOT EXISTS world_usage(host TEXT,day TEXT,count INTEGER,PRIMARY KEY(host,day));
        CREATE TABLE IF NOT EXISTS world_health(host TEXT PRIMARY KEY,ready REAL,last_ok INTEGER,status TEXT);
    """)
    return db


def reserve(db, host):
    day=datetime.now(timezone.utc).date().isoformat()
    with db:
        db.execute("BEGIN IMMEDIATE")
        row=db.execute("SELECT ready FROM world_health WHERE host=?",(host,)).fetchone()
        if row and row[0]>time.time():
            raise RuntimeError("Provider cooldown in effect. Try again shortly.")
        count=db.execute("SELECT count FROM world_usage WHERE host=? AND day=?",(host,day)).fetchone()
        if count and count[0]>=100:
            raise RuntimeError("Local daily provider allowance reached.")
        db.execute("INSERT INTO world_usage VALUES(?,?,1) ON CONFLICT(host,day) DO UPDATE SET count=count+1",(host,day))
        db.execute("INSERT INTO world_health VALUES(?,?,NULL,'checking') ON CONFLICT(host) DO UPDATE SET ready=excluded.ready",
                   (host,time.time()+(300 if host=="ll.thespacedevs.com" else 2)))


def receive(db,host,path,params=None):
    if not path.startswith("/") or path.startswith("//") or "\\" in path or urlsplit(path).netloc:
        raise ValueError("Invalid provider path.")
    reserve(db,host)
    with CLIENT.stream("GET","https://"+host+path,params=params) as response:
        if response.status_code in (429,503):
            retry=response.headers.get("Retry-After","")
            delay=max(60,int(retry)) if retry.isdigit() and len(retry)<9 else 300
            with db:
                db.execute("UPDATE world_health SET ready=?,status='cooldown' WHERE host=?",(time.time()+delay,host))
        response.raise_for_status()
        data=bytearray()
        for part in response.iter_bytes(chunk_size=65536):
            data.extend(part)
            if len(data)>MAX_BYTES:
                raise ValueError("Provider response exceeds local size limit.")
        if host=="nasstatus.faa.gov":
            from defusedxml.ElementTree import fromstring
            return fromstring(bytes(data),forbid_dtd=True)
        return json.loads(data)


def valid_source(value):
    if not isinstance(value,str) or len(value)>2048:
        return False
    try:
        target=urlsplit(value)
        return (target.scheme in ("http","https") and bool(target.hostname) and
                "." in target.hostname and target.username is None and target.password is None)
    except ValueError:
        return False


def lookup(operation,query):
    provider=providers().get(operation)
    if (not provider or not isinstance(query,str) or len(query)>250 or
            re.search(r"@|https?://|\b(?:password|bearer|api[_ -]?key)\b",query,re.I)):
        return {"success":False,"error":"Choose a catalog operation and a short public query."}
    desc,docs,host,ttl,adapter=provider
    token=hashlib.sha256((operation+"\0"+query.strip()).encode()).hexdigest()
    with closing(database()) as db:
        now=int(time.time())
        cached=db.execute("SELECT at,body FROM world_cache WHERE key=?",(token,)).fetchone()
        if cached and now-cached[0]<ttl:
            return dict(json.loads(cached[1]),freshness="cached")
        if not SLOTS.acquire(blocking=False):
            return {"success":False,"error":"Provider workers busy."}
        try:
            rows=adapter(query.strip(),lambda path,params=None:receive(db,host,path,params))
            if not isinstance(rows,list) or any(not isinstance(r,dict) or not r.get("title") or
                    not valid_source(r.get("url")) for r in rows):
                raise ValueError("Invalid source records.")
            result=dict(success=True,capability=operation,provider=host,documentation=docs,rows=rows[:10],
                        retrieved_at=datetime.now(timezone.utc).isoformat(),freshness="freshly retrieved",
                        warnings=["Retrieval time can differ from observation or publication time."])
            with db:
                db.execute("INSERT OR REPLACE INTO world_cache VALUES(?,?,?)",(token,now,json.dumps(result)))
                db.execute("DELETE FROM world_cache WHERE at<?",(now-7*86400,))
                db.execute("UPDATE world_health SET last_ok=?,status='ok' WHERE host=?",(now,host))
            return result
        except (httpx.HTTPError,KeyError,ValueError,TypeError,IndexError,RuntimeError) as exc:
            if isinstance(exc,httpx.RequestError) or isinstance(exc,httpx.HTTPStatusError) and exc.response.status_code>=500:
                with db:
                    db.execute("UPDATE world_health SET ready=max(ready,?),status='unavailable' WHERE host=?",(time.time()+30,host))
            reason=str(exc)[:160] if isinstance(exc,(ValueError,RuntimeError)) else type(exc).__name__
            return dict(success=False,provider=host,error=reason,rows=[],freshness="unavailable")
        finally:
            SLOTS.release()


def public_search(category, query):
    from world_search import research
    if not isinstance(query,str) or not 2 <= len(query.strip()) <= 200:
        return {"status":"unavailable","items":[],"error":"Supply a short public query."}
    token=hashlib.sha256(("search/"+category+"\0"+query.strip()).encode()).hexdigest()
    with closing(database()) as db:
        now=int(time.time())
        cached=db.execute("SELECT at,body FROM world_cache WHERE key=?",(token,)).fetchone()
        if cached and now-cached[0]<300:
            return dict(json.loads(cached[1]),freshness="cached search listing")
        try:
            reserve(db,"public-search")
            result=research(category,query)
        except (RuntimeError,ValueError) as exc:
            return {"status":"unavailable","items":[],"error":str(exc)[:160]}
        result["freshness"]="unverified search listings"
        if result["items"]:
            with db:
                db.execute("INSERT OR REPLACE INTO world_cache VALUES(?,?,?)",(token,now,json.dumps(result)))
                db.execute("UPDATE world_health SET last_ok=?,status='ok' WHERE host='public-search'",(now,))
        return result


def catalog():
    return {key: spec[0] for key,spec in providers().items()}


def audit():
    with closing(database()) as db:
        return {"catalog":catalog(),"health":db.execute("SELECT host,last_ok,status FROM world_health").fetchall(),
                "monthly_requests":db.execute("SELECT host,substr(day,1,7),sum(count) FROM world_usage GROUP BY 1,2").fetchall(),
                "operations":{k:{"documentation":s[1],"host":s[2],"ttl_seconds":s[3],"auth":"keyless"} for k,s in providers().items()},
                "daily_limit_per_host":100,"spending_limit":0}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("operation",nargs="?")
    parser.add_argument("query",nargs="?",default="")
    args=parser.parse_args()
    print(json.dumps(lookup(args.operation,args.query) if args.operation else audit(),indent=2))
