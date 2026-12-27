"""Check a laptop checkout. Only --live reads public files from the existing site."""
import argparse
import io
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from runpy import run_path

STUDIO = Path(__file__).resolve().parents[1]
SITE = "https://jupiter-voice-studio.vercel.app/"
WEB = (
    "index.html", "ava.webmanifest", "ava-install.js", "voice-control.js", "jupiter.js",
    "screen-intent.js", "screen-links.js", "screen-content.js", "screens.js", "screens.css",
    "screen.html", "screen.webmanifest", "screen-receiver.js", "screen-receiver.css",
    "screen-view.js", "screen-view.css",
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


def compare(name, actual):
    expected = (STUDIO / name).read_bytes()
    if not name.endswith(".png"):
        expected = expected.replace(b"\r\n", b"\n")
        actual = actual.replace(b"\r\n", b"\n")
    if expected != actual:
        raise ValueError(f"Live copy differs from {name}. Check the release before changing anything.")


def check(live):
    # Use the channel builder's allowlist without executing third-party packages.
    files = run_path(str(STUDIO / "roku" / "build.py"))["FILES"]

    for name in (*WEB, "api/display.js", "api/_lib/screens.js", "bridge/screen_pair.py",
                 *("roku/" + entry for entry in files)):
        path = STUDIO / name
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Missing required file: {name}")
    print("PASS  Laptop, tablet, connector and Roku sources present.")
    if not live:
        return
    for name in WEB:
        compare(name, fetch(name))
    print("PASS  Live laptop and tablet display files match the checkout.")
    with zipfile.ZipFile(io.BytesIO(fetch("ava-roku.zip"))) as channel:
        if sorted(channel.namelist()) != sorted(files):
            raise ValueError("Unexpected files in the live Roku package.")
        for entry in channel.infolist():
            if entry.file_size > LIMIT:
                raise ValueError("Unexpected Roku file size.")
            compare("roku/" + entry.filename, channel.read(entry))
    print("PASS  Live Roku ZIP matches all channel sources and icons.")
    print("Verify the owner session, connector, mic and physical displays separately.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Compare the live public files and Roku ZIP.")
    try:
        check(parser.parse_args().live)
    except urllib.error.HTTPError as error:
        sys.exit(f"Could not read public files (HTTP {error.code}). Check the site and network.")
    except (OSError, zipfile.BadZipFile, ValueError) as error:
        sys.exit(str(error))
