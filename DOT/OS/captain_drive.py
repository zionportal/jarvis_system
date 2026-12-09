"""Reusable Captain Morgan Google authorization for Drive Stack workers."""
import json
import os
from pathlib import Path
import subprocess
import webbrowser

import httpx
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow

from account_store import DIRECTORY, read_token, save_token

OWNER = "captainmorgan.3000@gmail.com"
GROUP = "CaptainMorganStacks"
PREFIX = "https://www.googleapis.com/auth/"
SCOPES = [PREFIX + s for s in ("drive", "documents", "spreadsheets", "presentations",
                                "forms.body", "forms.responses.readonly", "calendar.events")]
CLIENT = DIRECTORY / "gmail-desktop.json"


def verify(token):
    response = httpx.get("https://openidconnect.googleapis.com/v1/userinfo",
                         headers={"Authorization":"Bearer "+token},timeout=15)
    profile = response.raise_for_status().json()
    if profile.get("email","").lower() != OWNER or not profile.get("email_verified"):
        raise ValueError("Google identity must be Captain Morgan")


def credentials():
    cfg = json.loads(CLIENT.read_text(encoding="utf-8-sig"))["installed"]
    token = read_token(GROUP,cfg["client_id"])
    if not token:
        raise RuntimeError("Captain Morgan Drive Stack authorization required")
    creds = Credentials(None,refresh_token=token,client_id=cfg["client_id"],
                        client_secret=cfg["client_secret"],token_uri=cfg["token_uri"])
    creds.refresh(Request())
    verify(creds.token)
    return creds


def connect():
    config=json.loads(CLIENT.read_text(encoding="utf-8-sig"))
    chrome=Path(os.environ["ProgramFiles"])/"Google/Chrome/Application/chrome.exe"
    state=Path(os.environ["LOCALAPPDATA"])/"Google/Chrome/User Data/Local State"
    profiles=json.loads(state.read_text(encoding="utf8"))["profile"]["info_cache"]
    profile=next(k for k,v in profiles.items() if v.get("user_name","").lower()==OWNER)
    class Browser:
        def open(self,url,new=0,autoraise=True):
            subprocess.Popen([str(chrome),"--profile-directory="+profile,"--new-window",url])
            print("Drive Stack consent opened in Captain Morgan Chrome",flush=True)
            return True
    webbrowser.register("captain-morgan",None,Browser())
    flow=InstalledAppFlow.from_client_config(config,["openid",PREFIX+"userinfo.email",*SCOPES])
    creds=flow.run_local_server(host="127.0.0.1",port=0,browser="captain-morgan",
        access_type="offline",prompt="consent",login_hint=OWNER,timeout_seconds=900,
        authorization_prompt_message=None)
    verify(creds.token)
    granted=flow.oauth2session.token.get("scope",[])
    if isinstance(granted,str):granted=granted.split()
    if not creds.refresh_token or not set(SCOPES).issubset(granted):
        raise RuntimeError("Google did not grant the full Drive Stack bundle with offline access")
    save_token(GROUP,config["installed"]["client_id"],creds.refresh_token)
    credentials()
    print("Saved and verified renewable Captain Morgan Drive Stack access.",flush=True)

if __name__=="__main__":
    connect()
