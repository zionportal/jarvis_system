"""Owner-authorized read-only adapter. Run under the existing DOT Windows user."""
import datetime as dt
import hashlib
import hmac
import json
import os
import sys
import threading
import time
import urllib.parse as parse
import urllib.request as http
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ORIGIN = "https://jupiter-voice-studio.vercel.app"
ADDRESS = ("127.0.0.1", 47631)
HOME = Path(os.environ["LOCALAPPDATA"]) / "AI-Studio"
sys.dont_write_bytecode = True
sys.path.append(str(Path.home() / "OneDrive/Desktop/DOT/OS"))
import account_store
import cloud_storage

GROUPS = {"workspace": "Workspace", "stacks": "CaptainMorganStacks", "creator": "CaptainZeus"}
ALLOWED = {"profiles": ("local",), "calendar": GROUPS, "drive": GROUPS, "inbox": ("workspace",),
           "youtube": ("workspace", "creator"), "images": ("vault",)}
lock = threading.Lock()
used = {}


def authorize(body, key):
    payload = body["payload"].encode()
    signature = hmac.new(key, payload, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, body["signature"]):
        raise ValueError()
    data = json.loads(payload)
    now = time.time()
    if not now < data["expires"] <= now + 60:
        raise ValueError()
    service, account, query = data["service"], data["account"], data["query"]
    if account not in ALLOWED[service] or not isinstance(query, str) or len(query) > 100:
        raise ValueError()
    with lock:
        for item in list(used):
            if used[item] <= now:
                del used[item]
        if signature in used:
            raise ValueError()
        used[signature] = data["expires"]
    return service, account, query.strip()


def google(group, expected):
    client = json.loads((account_store.DIRECTORY / "gmail-desktop.json").read_bytes())["installed"]
    refresh = account_store.read_token(group, client["client_id"])
    if not refresh:
        raise PermissionError()
    params = parse.urlencode(dict(client_id=client["client_id"], client_secret=client["client_secret"],
                                  refresh_token=refresh, grant_type="refresh_token"))
    with http.urlopen("https://oauth2.googleapis.com/token", params.encode(), timeout=10) as response:
        token = json.load(response)["access_token"]

    def get(path, **params):
        request = http.Request("https://" + path + "?" + parse.urlencode(params),
                               headers={"Authorization": "Bearer " + token})
        with http.urlopen(request, timeout=12) as response:
            return json.load(response)

    profile = get("openidconnect.googleapis.com/v1/userinfo")
    if not profile.get("email_verified") or profile["email"].casefold() != expected:
        raise PermissionError()
    return get


def lookup(service, account, query, config):
    if service == "profiles":
        return "Jupiter", {k: config[k]["label"] for k in GROUPS}
    if service == "images":
        rows = cloud_storage.connect().objects("published-images", prefix=query, limit=8)
        return "Cloud Storage · published-images", [i["name"][:220] for i in rows]
    identity = config[account]
    group = "YouTube" if service == "youtube" and account == "workspace" else GROUPS[account]
    get = google(group, identity["email"])
    label = identity["label"]
    if service == "inbox":
        base = "gmail.googleapis.com/gmail/v1/users/me/messages"
        ids = get(base, labelIds="INBOX", maxResults=5, q=query, fields="messages(id)")
        def preview(item):
            row = get(base + "/" + item["id"], format="metadata", fields="payload(headers),labelIds")
            headers = {h["name"].lower(): h["value"] for h in row["payload"]["headers"]}
            return ("Unread · " if "UNREAD" in row["labelIds"] else "") + headers.get("from", "")[:85] + " — " + headers.get("subject", "(no subject)")[:160]
        with ThreadPoolExecutor(5) as pool:
            return label + " · Inbox", list(pool.map(preview, ids.get("messages", [])))
    if service == "drive":
        name = query.replace(chr(92), chr(92)*2).replace("'", chr(92)+"'")
        where = "trashed = false" + (" and name contains '" + name + "'" if name else "")
        data = get("www.googleapis.com/drive/v3/files", q=where, orderBy="modifiedTime desc",
                   pageSize=8, fields="files(name,modifiedTime)")
        return label + " · Drive", [f["name"][:180] + " · " + f["modifiedTime"][:10] for f in data.get("files", [])]
    if service == "calendar":
        now = dt.datetime.now()
        day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        if query == "tomorrow":
            day += dt.timedelta(days=1)
        start, end = (day, day + dt.timedelta(days=1)) if query in ("today", "tomorrow") else (now, now + dt.timedelta(days=7))
        data = get("www.googleapis.com/calendar/v3/calendars/primary/events",
                   timeMin=start.astimezone().isoformat(timespec="seconds"),
                   timeMax=end.astimezone().isoformat(timespec="seconds"), singleEvents="true",
                   orderBy="startTime", maxResults=10, fields="items(start,summary)")
        def event(item):
            when = item["start"]
            stamp = dt.datetime.fromisoformat(when["dateTime"]).astimezone().strftime("%a %b %d %I:%M %p") if "dateTime" in when else when["date"] + " all day"
            return stamp + " · " + item.get("summary", "Busy")[:160]
        return label + " · Calendar · " + (query if query in ("today", "tomorrow") else "next 7 days"), [event(i) for i in data.get("items", [])]
    if service == "youtube":
        base = "www.googleapis.com/youtube/v3/"
        channel, = get(base+"channels", mine="true", part="snippet,contentDetails,statistics")["items"]
        if channel["id"] != identity["channel"]:
            raise PermissionError()
        uploads = channel["contentDetails"]["relatedPlaylists"]["uploads"]
        videos = get(base+"playlistItems", playlistId=uploads, part="snippet", maxResults=5,
                     fields="items(snippet(title,publishedAt))")
        return label + " · " + channel["snippet"]["title"] + " · " + channel["statistics"]["videoCount"] + " public videos", [
            i["snippet"]["publishedAt"][:10] + " · " + i["snippet"]["title"] for i in videos.get("items", [])]
    raise ValueError()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(8)

    def valid(self):
        return self.path == "/read" and self.headers.get("Origin") == ORIGIN and self.headers.get("Host") == "127.0.0.1:47631"

    def reply(self, status, **data):
        raw = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.reply(200 if self.valid() else 403)

    def do_POST(self):
        try:
            size = int(self.headers["Content-Length"])
            if not self.valid() or not 0 < size <= 4096 or self.headers.get("Content-Type") != "application/json":
                raise ValueError()
            args = authorize(json.loads(self.rfile.read(size)), self.server.key)
        except Exception:
            return self.reply(403, error="Jupiter rejected the request. Check the connection and clock.")
        try:
            source, items = lookup(*args, self.server.config)
        except PermissionError:
            return self.reply(403, error="Verify the account and channel in Jupiter’s connector.")
        except Exception:
            return self.reply(502, error="Jupiter could not read this service. Check its grant and network.")
        self.reply(200, source=source, items=items)


if __name__ == "__main__":
    with ThreadingHTTPServer(ADDRESS, Handler) as server:
        server.key = account_store.protect((HOME / "bridge.dpapi").read_bytes(), decrypt=True)
        server.config = json.loads((HOME / "accounts.json").read_bytes())
        server.serve_forever()
