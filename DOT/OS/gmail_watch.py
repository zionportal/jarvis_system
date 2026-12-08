"""Poll the Zion Port inbox for new, unread priority mail."""
import html
import time
from email.utils import parseaddr

import httpx
from google.auth.transport.requests import Request

from brain import local
from clinic_updates import setup
from gmail_inbox import BASE, credentials


def run():
    now = int(time.time())
    with local() as db:
        setup(db)
        db.execute("CREATE TABLE IF NOT EXISTS gmail_watch (id INTEGER PRIMARY KEY, started INTEGER, checked INTEGER)")
        db.execute("INSERT OR IGNORE INTO gmail_watch VALUES (1,?,?)", (now, now))
        started, checked = db.execute("SELECT started,checked FROM gmail_watch WHERE id=1").fetchone()
    creds = credentials()
    creds.refresh(Request())
    after = max(started, checked - 300)
    query = f"in:inbox is:unread {{is:important is:starred}} after:{after} before:{now+1}"
    with httpx.Client(headers={"Authorization":"Bearer "+creds.token}, timeout=15) as client:
        params = {"q":query,"maxResults":100}
        while True:
            page = client.get(BASE+"/messages",params=params).raise_for_status().json()
            for item in page.get("messages", []):
                source = "gmail/zion-port/" + item["id"]
                with local() as db:
                    if db.execute("SELECT 1 FROM clinic_updates WHERE source=?", (source,)).fetchone():
                        continue
                resp = client.get(BASE+"/messages/"+item["id"],params=[
                    ("format","metadata"),("metadataHeaders","From"),("metadataHeaders","Subject")])
                if resp.status_code == 404:
                    continue
                msg = resp.raise_for_status().json()
                labels = set(msg["labelIds"])
                if not {"INBOX","UNREAD"} <= labels or not labels.intersection({"IMPORTANT","STARRED"}):
                    continue
                fields = {h["name"].lower():h["value"] for h in msg["payload"].get("headers", [])}
                name, address = parseaddr(fields.get("from",""))
                sender = (name or address or "an unknown sender")[:90]
                subject = fields.get("subject","(no subject)")[:140]
                preview = " ".join(html.unescape(msg.get("snippet","")).split())[:240]
                reason = "starred" if "STARRED" in labels else "marked important by Gmail"
                with local() as db:
                    db.execute("INSERT OR IGNORE INTO clinic_updates(source,message,created) VALUES(?,?,?)",
                               (source,f"New email {reason}. From {sender}. Subject: {subject}. Preview: {preview}",now))
            if not page.get("nextPageToken"):
                break
            params["pageToken"] = page["nextPageToken"]
    with local() as db:
        db.execute("UPDATE gmail_watch SET checked=max(checked,?) WHERE id=1",(now,))


if __name__ == "__main__":
    run()
