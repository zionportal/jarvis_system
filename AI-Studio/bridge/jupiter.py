"""Owner-authorized adapter. Provider reads and private local settings only."""
import base64
import datetime as dt
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
import tempfile
import urllib.error
import unicodedata
import google_consent
import cabinet_files
import market_radar
import screen_pair
import roku_updates
import search_console
import mail_content
import local_speech
import urllib.parse as parse
import urllib.request as http
from concurrent.futures import ThreadPoolExecutor
from email import policy
from email.parser import HeaderParser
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
ALLOWED = {"profiles": ("local",), "speech": ("local",), "dictate": ("local",), "calendar": GROUPS, "drive": GROUPS, "inbox": ("workspace",),
           "contacts": ("workspace",), "youtube": ("workspace", "creator"), "images": ("vault",), "mail-bubbles": ("workspace",),
           "unread-list": ("workspace",), "unread-header": ("workspace",), "mail-focus": ("workspace",)}
ALLOWED["cabinet-index"] = ("local",)
ALLOWED["campaign-seo"] = ("local",)
ALLOWED["campaign-briefing"] = ("local",)
ALLOWED["campaign-videos"] = ("workspace",)
ALLOWED["opportunity-leads"] = ("local",)
ALLOWED["market-radar"] = ("local",)
ALLOWED["screen-pair"] = ("local",)
ALLOWED["screen-wait"] = ("local",)
LOCAL_DISPLAYS = {"tablet-project": "tablet", "tv-project": "tv"}
screens = screen_pair.Invitations(trust=screen_pair.TrustStore(HOME, lambda *a, **kw: account_store.protect(*a, **kw)))
tv_releases = roku_updates.Updater(HOME, lambda *a, **kw: account_store.protect(*a, **kw), screens)
radar = market_radar.Radar(HOME, lambda *args, **kwargs: account_store.protect(*args, **kwargs))
ALLOWED.update({k: GROUPS for k in ("verify", "oauth-start", "oauth-status", "oauth-cancel")})
consent = google_consent.Consent()
lock = threading.Lock()
speech_lock = threading.Lock()
used = {}


def authorize(body, key, *, loopback=False):
    payload = body["payload"].encode()
    signature = hmac.new(key, payload, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, body["signature"]):
        raise ValueError()
    data = json.loads(payload)
    now = time.time()
    if not now < data["expires"] <= now + 60:
        raise ValueError()
    service, account, query = data["service"], data["account"], data["query"]
    if not isinstance(query, str):
        raise ValueError()
    if service == "desk-context":
        if not loopback or account != "local" or query not in ("status", "review"):
            raise ValueError()
    elif service == "desk-events":
        if not loopback or account != "local" or query not in screen_pair.EVENTS_COMMANDS:
            raise ValueError()
    elif service == "desk-roy":
        if not loopback or account != "local" or query not in screen_pair.ROY_COMMANDS:
            raise ValueError()
    elif service in LOCAL_DISPLAYS:
        # Never include this workstation command in the remote relay allowlist.
        if not loopback or account != "local":
            raise ValueError()
        query = screen_pair.projection(query)
    elif account not in ALLOWED[service]:
        raise ValueError()
    elif service == "dictate":
        if not 6400 <= len(query) <= 128000 or not 4800 <= len(base64.b64decode(query, validate=True)) <= 96000:
            raise ValueError()
    elif service == "speech":
        local_speech.params(query)
    elif service == "campaign-videos":
        video_ids(query)
    elif service == "opportunity-leads":
        if query != "upwork":
            raise ValueError()
    elif service == "market-radar":
        market_radar.parse(query)
    elif service in ("screen-pair", "screen-wait"):
        op = screen_pair.parse(query)["op"]
        if (service == "screen-wait") != (op == "listen"):
            raise ValueError()
    elif service == "cabinet-index":
        parts = query.split("/")
        if len(parts) > 2 or not all(cabinet_files.valid_root(key) for key in parts):
            raise ValueError()
    elif service in ("campaign-seo", "campaign-briefing"):
        if not cabinet_files.valid_root(query):
            raise ValueError()
    elif service == "contacts":
        if not CONTACT_PAGE.fullmatch(query):
            raise ValueError()
    elif service == "unread-list":
        if len(query) > 1400:
            raise ValueError()
        field_params(query)
    elif service == "mail-focus":
        mail_content.focus_params(query)
    elif service == "unread-header":
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,96}", query):
            raise ValueError()
    elif len(query) > 100:
        raise ValueError()
    if service == "mail-bubbles" and query and (len(query) != 64 or any(c not in "0123456789abcdef" for c in query)):
        raise ValueError()
    if service == "oauth-start" and (query not in google_consent.SCOPES or account not in ALLOWED[query]):
        raise ValueError()
    with lock:
        for item in list(used):
            if used[item] <= now:
                del used[item]
        if signature in used:
            raise ValueError()
        used[signature] = data["expires"]
    return service, account, query.strip() if isinstance(query, str) else query


def desktop_client():
    return json.loads((account_store.DIRECTORY / "gmail-desktop.json").read_bytes())["installed"]


def grant_path(account, service):
    if service not in google_consent.SCOPES or account not in ALLOWED[service]:
        raise ValueError()
    return HOME / f"google-{account}-{service}.dpapi"


def credentials(account, service, client):
    path = grant_path(account, service)
    if path.is_file():
        data = json.loads(account_store.protect(path.read_bytes(), decrypt=True))
        if data["client"] != client["client_id"]:
            raise PermissionError()
        return data["refresh"]
    group = "YouTube" if service == "youtube" and account == "workspace" else GROUPS[account]
    if not account_store.token_path(group).exists():
        raise PermissionError()
    return account_store.read_token(group, client["client_id"])


def save_grant(account, service, client, refresh):
    # Never change DOT's wider grants or replace one service with another.
    path = grant_path(account, service)
    raw = json.dumps({"client": client["client_id"], "refresh": refresh}).encode()
    protected = account_store.protect(raw)
    with tempfile.NamedTemporaryFile(dir=HOME, delete=False) as output:
        tmp = Path(output.name)
        output.write(protected)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def google(account, service, identity, refresh=None):
    client = desktop_client()
    if service == "search-console":
        # Only the locally reviewed DOT grant. Never substitute a Drive grant.
        refresh = account_store.read_token(GROUPS[account], client["client_id"])
    else:
        refresh = refresh or credentials(account, service, client)
    if not refresh:
        raise PermissionError()
    result = google_consent.exchange(dict(client_id=client["client_id"], client_secret=client["client_secret"],
                                          refresh_token=refresh, grant_type="refresh_token"))
    token = result["access_token"]

    def get(path, *, report=None, **params):
        request = http.Request("https://" + path + "?" + parse.urlencode(params, doseq=True),
                               headers={"Authorization": "Bearer " + token})
        if report is not None:
            if service != "search-console" or not re.fullmatch(
                    r"www\.googleapis\.com/webmasters/v3/sites/[^/?]+/searchAnalytics/query", path):
                raise ValueError()
            request.add_header("Content-Type", "application/json")
            request.data = json.dumps(report).encode()
        with http.urlopen(request, timeout=12) as response:
            # Gmail may return HTTP 204 when a projected list has no matches.
            if response.status == 204 and path.endswith("/messages"):
                return {}
            if params.get("format") == "full":
                limit = 4 * 1024 * 1024
                raw = response.read(limit + 1)
                if len(raw) > limit:
                    if "payload," not in params["fields"]:
                        raise ValueError()
                    return get(path, format="full", fields="internalDate,labelIds,payload(headers),snippet")
                return json.loads(raw)
            return json.load(response)

    profile = get("openidconnect.googleapis.com/v1/userinfo")
    if not profile.get("email_verified") or profile["email"].casefold() != identity["email"]:
        raise PermissionError()
    return get


def probe(account, service, identity, refresh=None):
    get = google(account, service, identity, refresh)
    if service == "calendar":
        get("www.googleapis.com/calendar/v3/calendars/primary/events", maxResults=1, fields="items(id)")
    elif service == "drive":
        get("www.googleapis.com/drive/v3/files", pageSize=1, fields="files(id)")
    elif service == "inbox":
        get("gmail.googleapis.com/gmail/v1/users/me/messages", maxResults=1, fields="messages(id)", q="in:inbox")
    elif service == "contacts":
        get(PEOPLE, personFields="names", sources="READ_SOURCE_TYPE_CONTACT", pageSize=1, fields="totalItems")
    elif service == "youtube":
        rows = get("www.googleapis.com/youtube/v3/channels", mine="true", part="id").get("items", [])
        if [row["id"] for row in rows] != [identity["channel"]]:
            raise PermissionError()


def verify(account, identity):
    def check(service):
        try:
            probe(account, service, identity)
            return "connected"
        except PermissionError:
            return "check"
        except urllib.error.HTTPError as exc:
            return "renew" if exc.code in (400, 401, 403) else "unavailable"
        except Exception:
            return "unavailable"

    services = [s for s in google_consent.SCOPES if account in ALLOWED[s]]
    with ThreadPoolExecutor(4) as pool:
        return dict(zip(services, pool.map(check, services)))


def dictate(query):
    """Bounded, offline recognition. Only raw samples enter the isolated worker."""
    if not speech_lock.acquire(blocking=False):
        return {"error": "Jupiter is already recognizing a question. Try again in a moment."}
    try:
        python = HOME.parent / "ZeusASR/venv/Scripts/python.exe"
        worker = Path(__file__).with_name("recognize.py")
        response = subprocess.run(
            [str(python), "-I", "-B", str(worker)], input=base64.b64decode(query, validate=True),
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=20, check=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return {"text": response.stdout.decode("utf-8").strip()[:240]}
    except (OSError, subprocess.SubprocessError, ValueError):
        return {"error": "Speech recognition is unavailable on Jupiter. Use Check now or type your question in Vibe."}
    finally:
        speech_lock.release()


def bubble_header(row, item_key=None):
    # HeaderRegistry decodes MIME words and handles quoted display names.
    fields = {h["name"].lower(): " ".join(h["value"].splitlines())
              for h in row.get("payload", {}).get("headers", []) if h["name"].lower() in ("from", "subject")}
    headers = HeaderParser(policy=policy.default).parsestr(
        "From: " + fields.get("from", "") + "\nSubject: " + fields.get("subject", "") + "\n\n")
    name = address = ""
    try:
        sender = headers["From"].addresses[0]
        name = sender.display_name
        if sender.domain and sender.username:
            address = sender.addr_spec
    except (ValueError, AttributeError, IndexError):
        pass
    header = {"name": mail_content.clean(name)[:160], "email": mail_content.clean(address)[:320],
              "subject": mail_content.clean(str(headers["Subject"])).strip()[:500]}
    if item_key is not None:
        header["id"] = item_key
    return header


def mail_bubbles(account, previous, config):
    return inbox(account, "", config, previous=previous)


def inbox(account, query, config, *, previous=None):
    """Share a single metadata read between desktop previews and text consumers."""
    if account != "workspace":
        raise PermissionError()
    get = google(account, "inbox", config[account])
    base = "gmail.googleapis.com/gmail/v1/users/me/messages"
    # Only passive notifications use a version and restrict the list to unread.
    passive = previous is not None
    labels = ["INBOX", "UNREAD"] if passive else ["INBOX"]
    params = dict(labelIds=labels, maxResults=5, fields="messages(id)")
    if query:
        params["q"] = query
    result = get(base, **params)
    ids = [m["id"] for m in result.get("messages", [])][:5]
    if passive:
        version = hashlib.sha256(json.dumps(ids).encode()).hexdigest()
        if version == previous:
            return {"version": version, "unchanged": True}

    def load(message_id):
        try:
            row = get(base + "/" + message_id, format="metadata", metadataHeaders=["From", "Subject"],
                      fields="payload(headers),labelIds")
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            raise
        if not set(labels).issubset(row.get("labelIds", [])):
            return None
        if passive:
            return bubble_header(row, hashlib.sha256(message_id.encode()).hexdigest()[:24])
        header = bubble_header(row, message_id)
        header["unread"] = "UNREAD" in row["labelIds"]
        return header

    with ThreadPoolExecutor(5) as pool:
        headers = [item for item in pool.map(load, ids) if item]
    if passive:
        return {"version": version, "items": headers}

    # Preserve short text replies for Vibe and Live. The desktop uses separate
    # fields so punctuation and long sender names cannot obscure the address.
    def summary(header):
        name, email = header["name"], header["email"]
        sender = f"{name} <{email}>" if name and email else name or email or "Unknown sender"
        flag = "Unread · " if header["unread"] else ""
        return flag + sender[:85] + " — " + (header["subject"] or "(no subject)")[:160]

    return {"source": config[account]["label"] + " · Inbox",
            "items": [summary(header) for header in headers], "headers": headers}


def field_params(query):
    """Only build Gmail searches from the desktop's read-only facet vocabulary."""
    args = json.loads(query)
    if not isinstance(args, dict) or set(args) - {"filters", "page"}:
        raise ValueError()
    filters, page = args.get("filters", {}), args.get("page", "")
    if not isinstance(filters, dict) or not isinstance(page, str) or len(page) > 512:
        raise ValueError()
    terms = []
    categories = ("primary", "social", "updates", "forums", "promotions")
    for key, value in filters.items():
        if key in ("from", "exclude", "subject"):
            if not isinstance(value, str) or not re.fullmatch(r"[\w .@+'’&-]{1,96}", value) or not value.strip():
                raise ValueError()
            prefix = "-from" if key == "exclude" else key
            terms.append(f'{prefix}:"{value}"')
        elif key == "category" and value in categories:
            terms.append("category:" + value)
        elif key == "hide" and isinstance(value, list) and len(value) <= len(categories):
            for category in value:
                if category not in categories:
                    raise ValueError()
                terms.append("-category:" + category)
        elif key in ("important", "starred", "attachments") and value is True:
            terms.append("has:attachment" if key == "attachments" else "is:" + key)
        elif key == "during" and value in ("today", "yesterday", "week", "7d", "10d", "30d"):
            # Gmail date strings use Pacific time. Use Jupiter's local day boundaries.
            now = dt.datetime.now()
            today = dt.datetime.combine(now.date(), dt.time.min)
            if value.endswith("d"):
                start = now - dt.timedelta(days=int(value[:-1]))
            elif value == "week":
                start = today - dt.timedelta(days=today.weekday())
            elif value == "yesterday":
                start = today - dt.timedelta(days=1)
                terms.append("before:" + str(int(today.timestamp())))
            else:
                start = today
            terms.append("after:" + str(int(start.timestamp()) - 1))
        else:
            raise ValueError()
    params = dict(labelIds=["INBOX", "UNREAD"], maxResults=500,
                  fields="messages(id),nextPageToken,resultSizeEstimate")
    if terms:
        params["q"] = " ".join(terms)
    if page:
        params["pageToken"] = page
    return params


def unread_field(service, account, query, config):
    if account != "workspace":
        raise PermissionError()
    base = "gmail.googleapis.com/gmail/v1/users/me/messages"
    if service == "unread-list":
        params = field_params(query)
        get = google(account, "inbox", config[account])
        result = get(base, **params)
        return {"ids": [m["id"] for m in result.get("messages", [])],
                "next": result.get("nextPageToken", "")}
    if service != "unread-header" or not re.fullmatch(r"[a-zA-Z0-9_-]{1,96}", query):
        raise ValueError()
    get = google(account, "inbox", config[account])
    try:
        row = get(base + "/" + query, format="metadata", metadataHeaders=["From", "Subject"],
                  fields="payload(headers),labelIds")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {"header": None}
        raise
    # The message might have been read or moved since the bubble appeared.
    if not {"INBOX", "UNREAD"}.issubset(row.get("labelIds", [])):
        return {"header": None}
    return {"header": bubble_header(row)}


def read_message(get, key, unread, full):
    """Both the live reader and local agent enforce the same mailbox and MIME checks."""
    path = "gmail.googleapis.com/gmail/v1/users/me/messages/" + key
    try:
        if full:
            row = get(path, format="full", fields="internalDate,labelIds,payload,snippet")
        else:
            row = get(path, format="metadata", metadataHeaders=["From", "Subject"],
                      fields="internalDate,labelIds,payload(headers)")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None, set()
        raise
    labels = set(row.get("labelIds", []))
    if "INBOX" not in labels or labels & {"SPAM", "TRASH"} or (unread and "UNREAD" not in labels):
        return None, set()
    message = bubble_header(row, key)
    message.update(unread="UNREAD" in labels, important="IMPORTANT" in labels, at=row.get("internalDate"))
    if full:
        message.update(mail_content.content(row))
    return message, labels


def mail_focus(account, query, config):
    """One visible message, plus headers only for the upcoming queue."""
    if account != "workspace":
        raise PermissionError()
    keys, unread = mail_content.focus_params(query)
    get = google(account, "inbox", config[account])

    def load(key):
        return read_message(get, key, unread, key == keys[0])[0]

    with ThreadPoolExecutor(len(keys)) as pool:
        message, *upcoming = pool.map(load, keys)
    result = {"message": message, "ahead": [item for item in upcoming if item]}
    # Account for escaping as well as multibyte characters in a relay reply.
    if message and len(json.dumps(result, ensure_ascii=False).encode()) > 45_000:
        message["text"] = message["text"][:3500]
        message["partial"] = True
    return result


PEOPLE = "people.googleapis.com/v1/people/me/connections"
CONTACT_PAGE = re.compile(r"(?:[0-9]{1,2}:[A-Za-z0-9._~+/=-]{0,1024})?")


def contact_page(account, query, config):
    """Only saved Workspace contacts. Keep directory profiles and suggested senders out."""
    if account != "workspace" or not CONTACT_PAGE.fullmatch(query):
        raise PermissionError()
    offset, _, token = query.partition(":")
    params = dict(personFields="names,emailAddresses,phoneNumbers,organizations",
                  sources="READ_SOURCE_TYPE_CONTACT", sortOrder="FIRST_NAME_ASCENDING", pageSize=100,
                  fields="nextPageToken,totalItems,connections(names(displayName),emailAddresses(value),"
                         "phoneNumbers(value),organizations(name))")
    if token:
        params["pageToken"] = token
    get = google(account, "contacts", config[account])
    result = get(PEOPLE, **params)
    rows = []
    following = result.get("nextPageToken")
    more = "0:" + following if following else ""
    remaining = 42_000  # Fit within the encrypted relay, even with long multibyte names.
    for i, person in enumerate(result.get("connections", [])):
        if i < int(offset or 0):
            continue

        def values(field, key="value"):
            raw = (mail_content.clean(entry.get(key, "")).strip() for entry in person.get(field, []))
            return list(dict.fromkeys(v for v in raw if v and len(v) <= 320))[:8]

        names = values("names", "displayName")
        orgs = values("organizations", "name")
        row = dict(name=names[0] if names else "", org=orgs[0] if orgs else "",
                   emails=values("emailAddresses"), phones=values("phoneNumbers"))
        if not any(row.values()):
            continue
        size = len(json.dumps(row, ensure_ascii=False).encode()) + 2
        if size > remaining:
            if not rows:
                raise ValueError()
            more = f"{i}:{token}"
            break
        remaining -= size
        rows.append(row)
    return {"contacts": rows, "next": more, "total": result.get("totalItems")}


def project_account(account, query, config):
    """Map an approved project to exactly one verified, existing Drive account."""
    if account != "local" or not cabinet_files.valid_root(query):
        raise ValueError()
    matches = []
    for alias in GROUPS:
        roots = config.get(alias, {}).get("cabinetRoots", [])
        if isinstance(roots, list) and query in roots:
            matches.append(alias)
    if len(matches) != 1:
        raise PermissionError()
    return matches[0]


def cabinet_index(account, query, config):
    root, slash, branch = query.partition("/")
    alias = project_account(account, root, config)
    if not slash:
        return cabinet_files.scan(google(alias, "drive", config[alias]), root)
    if not cabinet_files.valid_root(branch) or branch == root:
        raise ValueError()
    get = google(alias, "drive", config[alias])

    def verify_branch():
        base = get(cabinet_files.BASE + "/" + root, fields="mimeType,trashed,ownedByMe")
        if (base.get("mimeType") != cabinet_files.FOLDER or base.get("trashed") is not False or
                base.get("ownedByMe") is not True):
            raise PermissionError()
        row = get(cabinet_files.BASE + "/" + branch, fields="parents,trashed,ownedByMe")
        if (row.get("parents") != [root] or row.get("trashed") is not False or
                row.get("ownedByMe") is not True):
            raise PermissionError()

    # A large project's office link must still point directly into its approved root.
    verify_branch()
    result = cabinet_files.scan(get, branch)
    verify_branch()
    return result


def video_ids(query):
    if not isinstance(query, str):
        raise ValueError("Invalid videos")
    ids = query.split(",")
    if not 1 <= len(ids) <= 24 or len(set(ids)) != len(ids) or not all(
            re.fullmatch(r"[-_A-Za-z0-9]{11}", item) for item in ids):
        raise ValueError("Invalid videos")
    return ids


def campaign_videos(account, query, config):
    if account != "workspace":
        raise PermissionError()
    ids = video_ids(query)
    identity = config["workspace"]
    get = google("workspace", "youtube", identity)
    base = "www.googleapis.com/youtube/v3/"
    channels = get(base + "channels", mine="true", part="id", fields="items(id)")
    if [item.get("id") for item in channels.get("items", [])] != [identity["channel"]]:
        raise PermissionError()
    data = get(base + "videos", part="snippet,statistics,status", id=",".join(ids),
               fields="items(id,snippet(title),statistics(viewCount,commentCount),status(privacyStatus,uploadStatus))")
    if not isinstance(data, dict) or not isinstance(data.get("items"), list) or len(data["items"]) > len(ids):
        raise ValueError("Invalid video response")
    found, seen = [], set()
    for item in data["items"]:
        if not isinstance(item, dict) or item.get("id") not in ids or item["id"] in seen:
            raise ValueError("Invalid video response")
        seen.add(item["id"])
        status = item.get("status")
        if not isinstance(status, dict):
            raise ValueError("Invalid video status")
        # Public videos with counts can report either successful upload state.
        if status.get("privacyStatus") != "public" or status.get("uploadStatus") not in ("uploaded", "processed"):
            continue
        title = item.get("snippet", {}).get("title")
        stats = item.get("statistics", {})
        if not isinstance(title, str) or not isinstance(stats, dict):
            raise ValueError("Invalid video response")
        title = ''.join(c for c in title if not unicodedata.category(c).startswith('C')).strip()[:200]
        if not title:
            raise ValueError("Invalid video title")
        def count(key):
            value = stats.get(key)
            if value is None:
                return None
            if not isinstance(value, str) or not re.fullmatch(r"[0-9]{1,16}", value):
                raise ValueError("Invalid count")
            n = int(value)
            if n > 9007199254740991:
                raise ValueError("Invalid count")
            return n
        found.append(dict(id=item["id"], title=title, views=count("viewCount"), responses=count("commentCount")))
    return {"videos": found}


def opportunity_leads(path, now):
    """Project recent public observations from the existing local index. Never run the scout."""
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 1_000_000:
        raise ValueError()
    data = json.loads(path.read_bytes())
    checked = dt.datetime.fromisoformat(data["checked"])
    if not dt.timedelta(0) <= now - checked < dt.timedelta(hours=24):
        raise ValueError()
    found = {}
    for row in data["agenda"]:
        if not isinstance(row, dict) or row.get("source") != "upwork" or row.get("next_action") != "verify live listing and bid terms":
            continue
        try:
            observed = dt.datetime.fromisoformat(row["observed"])
            if observed > checked or now - observed >= dt.timedelta(hours=48):
                continue
            url = row["source_ref"]
            match = re.fullmatch(r"https://www\.upwork\.com/freelance-jobs/apply/[A-Za-z0-9_-]{1,240}_~([0-9]{10,30})/?", url)
            title = " ".join(row["title"].split())
            if not match or not 1 <= len(title) <= 250 or re.search(r"[@<>]|\d{10}|https?://", title, re.I):
                continue
            key = match[1]
            if key not in found or observed.timestamp() > found[key]["at"]:
                found[key] = dict(title=title, url=url, at=int(observed.timestamp()))
        except (KeyError, ValueError, TypeError, AttributeError):
            continue
    rows = sorted(found.values(), key=lambda r: (-r["at"], r["title"]))
    return dict(checked=int(checked.timestamp()), rows=rows[:4])


def dispatch(service, account, query, config):
    try:
        if service in ("screen-pair", "screen-wait") and account == "local":
            return screens.handle(query, ORIGIN)
        if service == "market-radar" and account == "local":
            return radar.handle(query)
        if service == "opportunity-leads" and account == "local" and query == "upwork":
            path = HOME.parent / "DOT" / "Brain" / "opportunities" / "latest.json"
            return opportunity_leads(path, dt.datetime.now(dt.timezone.utc))
        if service == "campaign-videos":
            return campaign_videos(account, query, config)
        if service == "cabinet-index":
            return cabinet_index(account, query, config)
        if service in ("campaign-seo", "campaign-briefing"):
            project_account(account, query, config)

            def provider(alias):
                if alias not in GROUPS or alias not in config:
                    raise PermissionError()
                return google(alias, "search-console", config[alias])

            return search_console.read(HOME, query, provider, account_store.protect,
                                       saved_only=service == "campaign-briefing")
        if service == "dictate":
            return dictate(query)
        if service == "speech":
            return local_speech.speak(query)
        if service.startswith("oauth-"):
            def create(alias, target):
                identity = config[alias]
                client = desktop_client()
                return google_consent.Flow(
                    alias, target, client, identity["email"],
                    lambda refresh: probe(alias, target, identity, refresh),
                    lambda refresh: save_grant(alias, target, client, refresh))
            return consent.action(service, account, query, create)
        if service == "verify":
            return {"items": verify(account, config[account])}
        if service == "contacts":
            return contact_page(account, query, config)
        if service == "mail-focus":
            return mail_focus(account, query, config)
        if service in ("unread-list", "unread-header"):
            return unread_field(service, account, query, config)
        if service == "mail-bubbles":
            return mail_bubbles(account, query, config)
        if service == "inbox":
            return inbox(account, query, config)
        source, items = lookup(service, account, query, config)
        return {"source": source, "items": items}
    except PermissionError:
        return {"error": "Verify the selected Google account and channel in Connections."}
    except urllib.error.HTTPError as exc:
        if exc.code in (400, 401, 403):
            return {"error": "Provider access failed. Check the filter or reconnect the selected service."}
    except Exception:
        pass
    return {"error": "Jupiter could not read this service. Check the connection and try again."}


def lookup(service, account, query, config):
    if service == "profiles":
        return "Jupiter", {k: config[k]["label"] for k in GROUPS}
    if service == "images":
        rows = cloud_storage.connect().objects("published-images", prefix=query, limit=8)
        return "Cloud Storage · published-images", [i["name"][:220] for i in rows]
    if service == "inbox":
        result = inbox(account, query, config)
        return result["source"], result["items"]
    identity = config[account]
    get = google(account, service, identity)
    label = identity["label"]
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

    def reply(self, code, **data):
        raw = json.dumps(data).encode()
        self.send_response(code)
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
            if not self.valid() or not 0 < size <= 129024 or self.headers.get("Content-Type") != "application/json":
                raise ValueError()
            args = authorize(json.loads(self.rfile.read(size)), self.server.key,
                             loopback=self.client_address[0] == ADDRESS[0])
        except Exception:
            return self.reply(403, error="Jupiter rejected the request. Check the connection and clock.")
        if args[0] == "desk-context":
            snapshot = screens.review_context() if args[2] == "review" else screens.screen_context()
            return self.reply(200, **snapshot)
        if args[0] == "desk-events":
            return self.reply(200, **screens.events(args[2]))
        if args[0] == "desk-roy":
            return self.reply(200, **screens.roy(args[2]))
        if args[0] in LOCAL_DISPLAYS:
            return self.reply(200, **screens.project(args[2], zone=LOCAL_DISPLAYS[args[0]]))
        data = dispatch(*args, self.server.config)
        self.reply(502 if "error" in data else 200, **data)


class JupiterServer(ThreadingHTTPServer):
    next_market_check = 0
    """Use the existing listener's maintenance hook, even with the browser closed."""
    next_rank_check = 0

    def rank_project(self, root, data):
        alias = data.get("account")
        if alias not in GROUPS or alias not in self.config:
            return False
        drive = project_account("local", root, self.config)
        current = json.loads((HOME / "accounts.json").read_bytes())
        return alias in current and drive == project_account("local", root, current)

    def service_actions(self):
        super().service_actions()
        screens.expire()
        now = time.monotonic()
        try:
            tv_releases.maintain()
        except Exception:
            tv_releases.next_check = now + 300
        if now >= self.next_market_check:
            self.next_market_check = now + 60
            try:
                # Existing connector, only after the owner opens Radar. Feed I/O runs off-thread.
                radar.maintain()
            except Exception:
                self.next_market_check = now + 300
        if now < self.next_rank_check:
            return
        self.next_rank_check = now + 30 * 60
        try:
            # Reads local metadata only. Network work is dispatched off-thread
            # by the same guarded cache used for signed campaign requests.
            search_console.maintain_ranks(HOME, self.rank_project, account_store.protect)
        except Exception:
            # Invalid local configuration must never take down voice or mail.
            self.next_rank_check = now + 5 * 60


if __name__ == "__main__":
    # A one-time release window lets an idle desktop run its own guarded
    # update before reattaching. Both readers can still join Jupiter immediately.
    if os.environ.pop("AVA_DESK_REFRESH_ONCE", "") == "1":
        screens.resume_after = time.monotonic() + 105
    with JupiterServer(ADDRESS, Handler) as server:
        server.key = account_store.protect((HOME / "bridge.dpapi").read_bytes(), decrypt=True)
        server.config = json.loads((HOME / "accounts.json").read_bytes())
        try:
            import relay
        except ImportError:
            # The previously supported loopback route also works without the optional transport.
            relay = None
        if relay:
            def run_request(*args):
                return dispatch(*args, server.config)
            threading.Thread(target=relay.listen, daemon=True,
                             args=(ORIGIN, server.key, authorize, run_request, threading.Event())).start()
            if (HOME / "prepare-unread.enabled").is_file():
                import mail_agent
                def workspace():
                    return google("workspace", "inbox", server.config["workspace"])
                threading.Thread(target=mail_agent.serve, daemon=True, name="studio-inbox",
                                 args=(ORIGIN, server.key, workspace, read_message,
                                       server.config["workspace"]["email"])).start()
        server.serve_forever()
