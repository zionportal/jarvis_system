"""Open a Google Doc in Captain Morgan's visible Chrome and observe its tab."""
import json
import os
from pathlib import Path
import re
import subprocess

OWNER = "captainmorgan.3000@gmail.com"
TEST_DOC = "13ARSX11aGATWlV051Fe59okIwVfFg51cj-dTTeSdDjo"


def open_google_doc(document: str = "clinic test") -> dict:
    raw = document.strip()
    if raw.casefold() == "clinic test":
        doc_id = TEST_DOC
    else:
        match = re.fullmatch(r"(?:https://docs\.google\.com/document/d/)?([A-Za-z0-9_-]{20,100})(?:/edit)?", raw)
        if not match:
            raise ValueError("Supply a Google Doc ID, its edit URL, or 'clinic test'.")
        doc_id = match.group(1)
    profiles = Path(os.environ["LOCALAPPDATA"]) / "Google/Chrome/User Data/Local State"
    cache = json.loads(profiles.read_text(encoding="utf-8"))["profile"]["info_cache"]
    profile = next((key for key, data in cache.items() if data.get("user_name","").lower()==OWNER), None)
    if not profile:
        raise ValueError("Captain Morgan's Chrome profile is unavailable.")
    chrome = Path(os.environ["ProgramFiles"]) / "Google/Chrome/Application/chrome.exe"
    url = "https://docs.google.com/document/d/"+doc_id+"/edit"
    subprocess.Popen([str(chrome),"--profile-directory="+profile,"--new-window",url+"?authuser="+OWNER],
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    script = Path(__file__).with_name("ObserveChromeDoc.ps1")
    try:
        result = subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",
                                 script.read_text(encoding="utf-8-sig")],env={**os.environ,"DOT_OBSERVE_DOC":doc_id},
                                capture_output=True,timeout=16,creationflags=subprocess.CREATE_NO_WINDOW)
    except subprocess.TimeoutExpired as exc:
        raise ValueError("Chrome was opened but the document title could not be verified in time.") from exc
    if result.returncode or not result.stdout.strip():
        raise ValueError("Chrome was opened. The requested Google Docs tab and title could not be verified.")
    return {"title":json.loads(result.stdout.decode("utf-8")), "url":url, "profile":OWNER}


TOOLS = [("browser.open_google_doc","Open a Google Doc in Captain Morgan Chrome on Jupiter and read its visible tab title; clinic Drive Stack test.",open_google_doc)]

def facebook_post_action(action: str, author: str, message: str = "") -> dict:
    """Interact with one uniquely identified post in the visible Zion Port feed."""
    if action not in ("like", "comment") or not author.strip():
        raise ValueError("Specify like or comment and the visible author.")
    if action == "comment" and not re.fullmatch(r"[A-Za-z0-9 .,!?'-]{1,160}", message):
        raise ValueError("Supply a short plain-text comment.")
    request = json.dumps(dict(action=action, author=author, message=message))
    script = Path(__file__).with_name("ZionFacebook.ps1")
    proc = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                           script.read_text(encoding="utf-8-sig")], capture_output=True,
                          env={**os.environ, "DOT_FB_REQUEST": request}, timeout=16,
                          creationflags=subprocess.CREATE_NO_WINDOW)
    if proc.returncode or not proc.stdout.strip():
        raise ValueError("Facebook action unverified. Inspect the post before retrying.")
    return {"confirmation": proc.stdout.decode(errors="replace").strip()}


TOOLS.append(("browser.facebook_post_action", "Like or comment on one named author's post in Zion Port's visible Facebook home feed when requested.", facebook_post_action))

def check_facebook_messages() -> dict:
    """Read the visible unread chat list in the owner's Zion Port browser."""
    local_state = Path(os.environ["LOCALAPPDATA"]) / "Google/Chrome/User Data/Local State"
    profiles = json.loads(local_state.read_text(encoding="utf-8"))["profile"]["info_cache"]
    matches = [key for key, data in profiles.items() if data.get("name") == "Zion Port"]
    if len(matches) != 1:
        return {"status": "profile_unavailable"}
    chrome = Path(os.environ["ProgramFiles"]) / "Google/Chrome/Application/chrome.exe"
    subprocess.Popen([str(chrome), "--profile-directory=" + matches[0],
                      "https://www.facebook.com/messages/t"], stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
    script = Path(__file__).with_name("ObserveMessenger.ps1")
    result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                             script.read_text(encoding="utf-8-sig")], capture_output=True,
                            timeout=14, creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        return {"status": "unavailable"}
    return json.loads(result.stdout.decode("utf-8"))


TOOLS.append(("browser.check_facebook_messages", "Check my Facebook messages in Zion Port Messenger and report unread chats.", check_facebook_messages))
