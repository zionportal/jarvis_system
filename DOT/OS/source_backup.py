"""Back up DOT source at the baseline and every fifth distinct successful build."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

REMOTE = "https://github.com/zionportal/jarvis_system.git"
ROOT = Path(__file__).resolve().parents[1]
STATE = Path(os.environ["LOCALAPPDATA"]) / "DOT-Build" / "source-backup"
CHECKOUT = STATE / "checkout"


def git(*args, cwd=CHECKOUT):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never")
    return subprocess.check_output(["git", *args], cwd=cwd, env=env, text=True).strip()


def save(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data))
    tmp.replace(path)


def run(version):
    STATE.mkdir(parents=True, exist_ok=True)
    record = STATE / "cadence.json"
    data = json.loads(record.read_text()) if record.exists() else {"count":0,"last":"","pending":False}
    if version != data["last"]:
        data.update(last=version,count=data["count"]+1)
        data["pending"] |= data["count"]==1 or data["count"]%5==0
        save(record,data)
    if not data["pending"]:
        return
    if not (CHECKOUT / ".git").exists():
        git("clone",REMOTE,str(CHECKOUT),cwd=STATE)
    if git("remote","get-url","origin")!=REMOTE:
        raise RuntimeError("Unexpected backup remote")
    dest = CHECKOUT / "DOT"
    files = [*ROOT.glob("OS/*.py"),*ROOT.glob("OS/native-*-requirements.txt"),*ROOT.glob("OS/tests/test_native*.py"),*ROOT.glob("OS/tests/test_world*.py"),*ROOT.glob("OS/World*.md"),ROOT/"OS/NativeCapabilities.md",*ROOT.glob("OS/migrations/*.sql"),*ROOT.glob("OS/*.ps1"),ROOT/"OS/requirements.txt",ROOT/"OS/Brain.md",
             *ROOT.glob("App/*.cs"),ROOT/"App/Build.ps1",ROOT/"App/Ava.ico",ROOT/"App/orb-states.png",ROOT/"App/weather-approved.png",ROOT/"App/racine-radar-reference.png",ROOT/"App/version.txt",
             *(ROOT/"App/voice"/name for name in ("voice.js","index.html","alerts.html","livekit.js","LICENSE"))]
    for src in files:
        rel = src.relative_to(ROOT)
        target = dest / rel
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,target)
    # Only stage the selected source. Embedded personal keys make distributed binaries unsuitable for Git.
    git("add","--",*[str((dest/f.relative_to(ROOT)).relative_to(CHECKOUT)) for f in files])
    if git("diff","--cached","--name-only"):
        git("-c","user.name=Ava Backup","-c","user.email=ava-backup@users.noreply.github.com",
            "commit","-m",f"Back up DOT source for {version}")
    branch = git("branch","--show-current")
    git("push","origin",f"HEAD:refs/heads/{branch}")
    head = git("rev-parse","HEAD")
    if git("ls-remote","origin",f"refs/heads/{branch}").split()[0]!=head:
        raise RuntimeError("Remote backup verification failed")
    data.update(pending=False,commit=head)
    save(record,data)
    print("Verified source backup",head)


if __name__=="__main__":
    import msvcrt
    STATE.mkdir(parents=True,exist_ok=True)
    with (STATE/"backup.lock").open("a+b") as lock:
        lock.seek(0)
        msvcrt.locking(lock.fileno(),msvcrt.LK_LOCK,1)
        run(sys.argv[1])
