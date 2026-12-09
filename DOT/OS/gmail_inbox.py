"""Read recent Gmail inbox previews using a user-authorized Windows credential."""
import argparse
import asyncio
import html
import json
import os
from pathlib import Path

import httpx
from account_store import DIRECTORY, PORTAL, read_token, save_token

SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
PREFIX = "https://www.googleapis.com/auth/"
WORKSPACE = [PREFIX + name for name in (
    "gmail.modify", "drive", "forms.responses.readonly",
    "calendar.events", "calendar.readonly", "tasks", "contacts",
    "blogger", "webmasters", "analytics.edit", "analytics.readonly",
)]
GROUPS = {
    "Keep": [PREFIX + "keep"],
    "Workspace": WORKSPACE + [PREFIX + name for name in (
        "meetings.space.created", "meetings.space.readonly", "chat.spaces",
        "chat.messages", "script.projects", "script.deployments",
    )],
    "YouTube": [PREFIX + name for name in ("youtube.upload", "youtube.force-ssl", "yt-analytics.readonly")],
    "Business": [PREFIX + name for name in ("business.manage", "adwords", "content", "tagmanager.readonly")],
    "Cloud": [PREFIX + name for name in ("devstorage.read_write", "bigquery")],
    "Photos": [PREFIX + name for name in ("photospicker.mediaitems.readonly", "photoslibrary.appendonly",
                                         "photoslibrary.readonly.appcreateddata")],
}
ACCOUNT = "davidmorgan@zionport.com"
BASE = "https://gmail.googleapis.com/gmail/v1/users/me"
CLIENT = DIRECTORY / "gmail-desktop.json"


def credentials(refresh_token=None):
    from google.oauth2.credentials import Credentials
    config = json.loads(CLIENT.read_text(encoding="utf-8-sig"))["installed"]
    workspace = read_token("Workspace", config["client_id"])
    token = refresh_token or workspace or read_token("Gmail", config["client_id"])
    if not token:
        raise ValueError("Gmail authorization required")
    return Credentials(None, refresh_token=token, token_uri="https://oauth2.googleapis.com/token",
                       client_id=config["client_id"], client_secret=config["client_secret"], scopes=[PREFIX + "gmail.modify"] if workspace and not refresh_token else [SCOPE])


async def inbox(token=None):
    if not token:
        from google.auth.transport.requests import Request
        creds = credentials()
        await asyncio.to_thread(creds.refresh, Request())
        token = creds.token
    async with httpx.AsyncClient(headers={"Authorization": "Bearer " + token}, timeout=12) as client:
        listing = await client.get(BASE + "/messages", params={"labelIds":"INBOX","maxResults":7})
        listing.raise_for_status()
        async def read(item):
            response = await client.get(BASE + "/messages/" + item["id"], params=[
                ("format","metadata"),("metadataHeaders","From"),("metadataHeaders","Subject")])
            if response.status_code == 404:
                return None
            response.raise_for_status()
            msg = response.json()
            headers = {h["name"].lower():h["value"] for h in msg["payload"]["headers"]}
            return [headers.get("from","Unknown sender")[:180], headers.get("subject","(No subject)")[:220],
                    html.unescape(msg.get("snippet",""))[:500], ""]
        rows = await asyncio.gather(*(read(item) for item in listing.json().get("messages",[])))
        return [r for r in rows if r]


def connect(client_file, group):
    from google_auth_oauthlib.flow import InstalledAppFlow
    raw = Path(client_file).read_text(encoding="utf-8-sig")
    config = json.loads(raw)
    flow = InstalledAppFlow.from_client_config(config, GROUPS[group] + ["openid", PREFIX + "userinfo.email"])
    creds = flow.run_local_server(host="127.0.0.1",port=0,prompt=("select_account" if group == "Keep" else "select_account consent"),access_type="offline", login_hint=ACCOUNT, authorization_prompt_message=None)
    profile = httpx.get("https://openidconnect.googleapis.com/v1/userinfo",headers={"Authorization":"Bearer "+creds.token},timeout=12)
    profile.raise_for_status()
    address = profile.json()["email"]
    if address.casefold() != ACCOUNT:
        raise ValueError("Selected account does not match Zion Port")
    if not creds.refresh_token:
        raise ValueError("Google did not grant offline access")
    granted = flow.oauth2session.token.get("scope", [])
    if isinstance(granted, str):
        granted = granted.split()
    if not set(GROUPS[group]).issubset(granted):
        raise ValueError("Google did not confirm the full requested permission bundle")
    save_token(group, config["installed"]["client_id"], creds.refresh_token)
    CLIENT.parent.mkdir(parents=True, exist_ok=True)
    if Path(client_file).resolve() != CLIENT.resolve():
        CLIENT.write_text(raw,encoding="utf-8")
    verified = []
    if group == "Workspace":
        rows = asyncio.run(inbox(creds.token))
        verified.append("gmail.inbox")
        print(f"Verified {len(rows)} inbox previews.", flush=True)
    if group == "Keep":
        response = httpx.get("https://keep.googleapis.com/v1/notes", params={"pageSize": 1, "fields": "nextPageToken"}, headers={"Authorization": "Bearer " + creds.token}, timeout=15)
        if response.is_success:
            verified.append("keep.notes.list")
        else:
            print("Keep API test:", response.status_code, response.json().get("error", {}).get("message", "")[:400], flush=True)
    (PORTAL / f"google-{group.lower()}-grant.json").write_text(
        json.dumps({"account":address, "granted":granted, "verified":verified}), encoding="utf-8")
    print(f"Saved {group} grant.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("desktop_client_json")
    parser.add_argument("--group", choices=list(GROUPS))
    args = parser.parse_args()
    for group in ([args.group] if args.group else GROUPS):
        connect(args.desktop_client_json, group)
