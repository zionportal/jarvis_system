"""Run Jarvis's clinic watch and hand qualifying findings to its editorial queue."""
import hashlib
import json
import time
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlencode
from xml.etree import ElementTree

import httpx
from brain import local

NEWS = "https://news.google.com/rss/search?"
SEARCHES = {
    "clinic mention": '"Advanced Injury Care Clinic" Nashville when:7d',
    "local topic": '("East Nashville" OR "Downtown Nashville") (pedestrian OR "traffic safety" OR "workplace safety") when:7d',
}
SEO = "https://feeds.feedburner.com/blogspot/amDG"
NS = {"a": "http://www.w3.org/2005/Atom"}


def fetch(channel):
    if channel == "SEO research":
        url = SEO
    else:
        url = NEWS + urlencode(dict(q=SEARCHES[channel], hl="en-US", gl="US", ceid="US:en"))
    res = httpx.get(url, timeout=18, follow_redirects=True)
    res.raise_for_status()
    root = ElementTree.fromstring(res.content)
    if channel == "SEO research":
        if root.findtext("channel/title") != "Google Search Central Blog":
            raise ValueError("Unexpected SEO feed")
        for item in root.findall("./channel/item")[:5]:
            yield item.findtext("title"), item.findtext("link"), parsedate_to_datetime(item.findtext("pubDate")).isoformat()
    else:
        if root.find("channel") is None:
            raise ValueError("Unexpected RSS feed")
        for item in root.findall("./channel/item")[:25]:
            stamp = parsedate_to_datetime(item.findtext("pubDate"))
            if datetime.now(timezone.utc)-timedelta(days=7) <= stamp <= datetime.now(timezone.utc):
                yield item.findtext("title"), item.findtext("link"), stamp.isoformat()


def run():
    report = {}
    with local() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS clinic_marketing_signals
          (id TEXT PRIMARY KEY, channel TEXT NOT NULL,title TEXT NOT NULL,url TEXT NOT NULL,
           source_date TEXT NOT NULL, discovered INTEGER NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS clinic_watch_health
          (channel TEXT PRIMARY KEY, checked INTEGER NOT NULL, result TEXT NOT NULL)""")
    for channel in [*SEARCHES, "SEO research"]:
        try:
            entries = list(fetch(channel))
            with local() as db:
                added = 0
                for title, url, stamp in entries:
                    if not title or not url or not url.startswith("https://") or not stamp:
                        continue
                    key = hashlib.sha256((channel+"|"+url).encode()).hexdigest()
                    added += db.execute("INSERT OR IGNORE INTO clinic_marketing_signals VALUES (?,?,?,?,?,?)",
                                  (key,channel,title,url,stamp,int(time.time()))).rowcount
                report[channel] = {"seen":len(entries),"new":added}
        except (httpx.HTTPError, ElementTree.ParseError, ValueError,TypeError) as err:
            report[channel] = {"failed":type(err).__name__}
        with local() as db:
            db.execute("INSERT OR REPLACE INTO clinic_watch_health VALUES (?,?,?)",
                       (channel,int(time.time()),json.dumps(report[channel])))
    print(json.dumps(report))
    from clinic_editor_queue import process
    process()
    from clinic_maintenance import run as maintain
    maintain()


if __name__ == "__main__":
    run()
