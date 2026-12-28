"""Check AI BOX sources. Only --live reads public files from the existing site."""
import argparse
import io
import os
import re
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from runpy import run_path

STUDIO = Path(__file__).resolve().parents[1]
SITE = "https://jupiter-voice-studio.vercel.app/"
WEB = (
    "index.html", "ava.webmanifest", "ava-install.js", "studio-updates.js", "session.js",
    "app.js", "audio-library.js", "vibe.js", "voice-control.js", "jupiter.js",
    "account.js", "personality.js", "personality.css",
    "screen-intent.js", "screen-links.js", "screen-content.js", "screens.js", "screens.css",
    "screen.html", "screen.webmanifest", "screen-receiver.js", "screen-receiver.css",
    "screen-view.js", "screen-view.css",
    "resting-layout.js", "resting-desktop.js", "resting.css", "cabinet.css", "hud.css", "cabinet.js",
)
LIMIT = 4 * 1024 * 1024


class NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(name):
    # No cookie jar, device discovery, owner auth or requests to private APIs.
    url = SITE + ("" if name == "index.html" else name)
    with urllib.request.build_opener(NoRedirects).open(url, timeout=20) as response:
        data = response.read(LIMIT + 1)
        if response.status != 200 or not data or len(data) > LIMIT:
            raise ValueError(f"Unexpected response for {name}")
        return data


def matches(name, actual):
    expected = (STUDIO / name).read_bytes()
    if not name.endswith((".png", ".jpg")):
        expected = expected.replace(b"\r\n", b"\n")
        actual = actual.replace(b"\r\n", b"\n")
    return expected == actual


def channel_version(manifest):
    # Only report three numeric fields. A download is never a device inventory.
    fields = dict(line.split(b"=", 1) for line in manifest.splitlines() if b"=" in line)
    parts = [fields.get(key, b"") for key in (b"major_version", b"minor_version", b"build_version")]
    if not all(re.fullmatch(rb"[0-9]{1,8}", value) for value in parts):
        raise ValueError("Missing or malformed Roku version.")
    return ".".join(str(int(value)) for value in parts)


def check_channel(data, files):
    changed = []
    with zipfile.ZipFile(io.BytesIO(data)) as channel:
        if sorted(channel.namelist()) != sorted(files):
            raise ValueError("Unexpected files in the live Roku package.")
        for entry in channel.infolist():
            if entry.file_size > LIMIT:
                raise ValueError("Unexpected Roku file size.")
            if not matches("roku/" + entry.filename, channel.read(entry)):
                changed.append(entry.filename)
        hosted = channel_version(channel.read("manifest"))
    source = channel_version((STUDIO / "roku/manifest").read_bytes())
    summary = f"Roku download {hosted}, checkout {source}. Installed version not queried."
    if changed:
        raise ValueError(f"{summary} Differences: {', '.join(sorted(changed))}. "
                         "Keep the installed channel in place until the release is verified.")
    print("PASS ", summary, "All packaged files match.")


def check_connector(installed):
    # Only compare known source modules. Never scan the adapter's private directory.
    modules = sorted((STUDIO / "bridge").glob("*.py"))
    if not installed.is_dir() or installed.resolve() != installed.absolute():
        raise ValueError("Missing or redirected Jupiter connector directory.")
    if not modules or not any(module.name == "jupiter.py" for module in modules):
        raise ValueError("Jupiter source modules are missing from the checkout.")
    changed = []
    for module in modules:
        target = installed / module.name
        if (module.is_symlink() or target.is_symlink() or not target.is_file()
                or target.stat().st_size > LIMIT or not matches("bridge/" + module.name, target.read_bytes())):
            changed.append(module.name)
    if changed:
        raise ValueError("Missing or different installed modules: " + ", ".join(changed)
                         + ". Review the differences before changing the running connector.")
    print(f"PASS  {len(modules)} installed Jupiter modules match the checkout. Runtime not queried.")


def check(live, jupiter=False):
    # Use the channel builder's allowlist without executing third-party packages.
    files = run_path(str(STUDIO / "roku" / "build.py"))["FILES"]

    for name in (*WEB, "api/display.js", "api/_lib/screens.js", "bridge/screen_pair.py",
                 *("roku/" + entry for entry in files)):
        path = STUDIO / name
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Missing required file: {name}")
    print("PASS  Laptop, tablet, connector and Roku sources present.")
    if jupiter:
        local = os.environ.get("LOCALAPPDATA")
        if not local or not Path(local).is_absolute():
            raise ValueError("Run --jupiter in the Windows account that hosts the connector.")
        check_connector(Path(local) / "AI-Studio")
    if not live:
        return
    for name in WEB:
        if not matches(name, fetch(name)):
            raise ValueError(f"Live copy differs from {name}. Check the release before changing anything.")
    print("PASS  Live laptop and tablet display files match the checkout.")
    check_channel(fetch("ava-roku.zip"), files)
    print("Verify the owner session, connector, mic and physical displays separately.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jupiter", action="store_true", help="Compare installed Jupiter modules offline.")
    parser.add_argument("--live", action="store_true", help="Compare the live public files and Roku ZIP.")
    options = parser.parse_args()
    try:
        check(options.live, options.jupiter)
    except urllib.error.HTTPError as error:
        sys.exit(f"Could not read public files (HTTP {error.code}). Check the site and network.")
    except (OSError, zipfile.BadZipFile, ValueError) as error:
        sys.exit(str(error))
