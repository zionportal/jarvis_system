"""Read-only Jupiter diagnostics. No arguments are interpreted as commands or paths."""
import hashlib
import importlib.util
import ipaddress
import platform
import sqlite3
from contextlib import closing
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit


def health() -> dict:
    import psutil
    root = Path(__file__).resolve().anchor
    return {"os": platform.system(), "architecture": platform.machine(),
            "python": platform.python_version(), "logical_cpus": psutil.cpu_count(),
            "cpu_percent_200ms": psutil.cpu_percent(interval=0.2),
            "available_memory_bytes": psutil.virtual_memory().available,
            "available_disk_bytes": psutil.disk_usage(root).free,
            "boot_unix_seconds": psutil.boot_time()}


def interfaces() -> dict:
    import psutil
    return {"interfaces": [{"name": name, "up": status.isup, "speed_mbps": status.speed}
                           for name, status in psutil.net_if_stats().items()]}


def address_info(address: str) -> dict:
    ip = ipaddress.ip_address(address)
    return {"canonical": str(ip), "version": ip.version, "loopback": ip.is_loopback,
            "private": ip.is_private, "multicast": ip.is_multicast}


def inventory() -> dict:
    from brain import ROOT
    path = (ROOT / "index.sqlite").resolve()
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=2)) as conn:
        names = [r[0] for r in conn.execute("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name LIMIT 200")]
    return {"database": "Jarvis brain index", "tables": names}


def dispatcher() -> dict:
    from brain import ROOT
    with closing(sqlite3.connect((ROOT/"index.sqlite").resolve().as_uri()+"?mode=ro", uri=True, timeout=2)) as conn:
        if not conn.execute("SELECT 1 FROM sqlite_schema WHERE name='codex_assignments'").fetchone():
            return {"initialized": False, "counts": {}}
        return {"initialized": True, "counts": dict(conn.execute("SELECT state,count(*) FROM codex_assignments GROUP BY state"))}


def robotics() -> dict:
    return {"installed_adapters": {name: importlib.util.find_spec(name) is not None
            for name in ("serial", "bleak", "pymodbus", "gpiozero", "usb")},
            "physical_devices": "not probed"}


def integrity(text: str) -> dict:
    data = text.encode("utf-8")
    if len(data) > 65536:
        raise ValueError("Text exceeds 64 KiB.")
    return {"algorithm": "SHA-256", "encoding": "UTF-8", "bytes": len(data),
            "digest": hashlib.sha256(data).hexdigest()}


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        href = dict(attrs).get("href")
        if tag == "a" and href and len(href) <= 2048 and len(self.links) < 50:
            url = urlsplit(href)
            if url.scheme in ("http", "https") and url.hostname and not url.username and href not in self.links:
                self.links.append(href)


def links(html: str) -> dict:
    if len(html) > 65536:
        raise ValueError("Markup exceeds 65536 characters.")
    parser = LinkParser()
    parser.feed(html)
    parser.close()
    return {"absolute_web_links": parser.links}


def desktop_apps() -> dict:
    import psutil
    known = {"ava.exe": "Ava widget", "chrome.exe": "Chrome", "msedge.exe": "Edge",
             "firefox.exe": "Firefox", "excel.exe": "Excel", "winword.exe": "Word",
             "powerpnt.exe": "PowerPoint", "notepad.exe": "Notepad", "code.exe": "VS Code"}
    running = set()
    for process in psutil.process_iter(["name"], ad_value=None):
        label = known.get((process.info["name"] or "").lower())
        if label:
            running.add(label)
    return {"running_known_apps": sorted(running)}


def runtime() -> dict:
    import sys
    import sysconfig
    return {"implementation": platform.python_implementation(), "version": platform.python_version(),
            "platform_tag": sysconfig.get_platform(), "virtual_environment": sys.prefix != sys.base_prefix}


def qa_tools() -> dict:
    from importlib.metadata import PackageNotFoundError, version
    versions = {}
    for name in ("pytest", "pytest-asyncio", "hypothesis", "coverage", "ruff", "mypy"):
        try:
            versions[name] = version(name)
        except PackageNotFoundError:
            versions[name] = None
    return {"installed_versions": versions, "stdlib_test_runner": "unittest"}


TOOLS = [
    ("desktop.apps", "List recognized running Jupiter desktop apps without window titles or process arguments.", desktop_apps),
    ("engineering.runtime", "Inspect the active Python implementation, version, platform tag and environment type.", runtime),
    ("qa.dependencies", "Inspect installed test, coverage and static checking package versions.", qa_tools),
    ("diagnostics.health", "Check Jupiter CPU, memory, disk, operating system and uptime information.", health),
    ("network.interfaces", "Inspect local network interface status and speed.", interfaces),
    ("network.address", "Validate and classify a supplied IPv4 or IPv6 address offline.", address_info),
    ("database.inventory", "List local Jarvis brain tables without reading private records.", inventory),
    ("scheduling.dispatcher", "Inspect queued, running and completed Codex background job counts.", dispatcher),
    ("robotics.adapters", "Check which hardware interface libraries are installed.", robotics),
    ("security.digest", "Calculate a SHA-256 integrity checksum for supplied non-secret UTF-8 text.", integrity),
    ("web.links", "Extract absolute web links from supplied HTML without visiting them.", links),
]
DEPENDENCIES = {"desktop.apps": ["psutil"], "diagnostics.health": ["psutil"], "network.interfaces": ["psutil"]}
