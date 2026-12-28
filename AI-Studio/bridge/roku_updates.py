"""Private AVA sideloads from the owner's Windows developer workstation.

No HTTP handler or Studio command can enroll a TV, choose a package, or
initiate an installation. Only a locally staged release is eligible.
"""
import hashlib
import ipaddress
import json
import os
import re
import secrets
import socket
import tempfile
import threading
import time
import urllib.error
import urllib.request as http
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

PROFILE = "roku-updates.dpapi"
PACKAGE = "roku-approved.zip"
STATUS = "roku-update-status.json"
MAX_BYTES = 1024 * 1024
# Inventory values from the owner's two verified, reproducible ZIPs. Roku
# reports these for comparison only. The public/local byte check is separate.
EARLY_PACKAGES = {
    (1, 0, 3): "032993e0b0da51136f3b97a10bbd641d",
    (1, 0, 5): "b22b50f561cffb167f664882dbed26a4",
}
HOME_LANS = tuple(ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))


class Hold(Exception):
    """A fixed, non-sensitive local status. Never record HTTP bodies or errors."""


class NoRedirect(http.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise Hold("redirect-blocked")


def _lan(host):
    try:
        addr = ipaddress.IPv4Address(host)
        return str(addr) == host and any(addr in network for network in HOME_LANS)
    except ValueError:
        return False


def _open(req, timeout=4):
    return http.build_opener(http.ProxyHandler({}), NoRedirect).open(req, timeout=timeout)


def _body(res, limit):
    data = res.read(limit + 1)
    if res.status != 200 or not data or len(data) > limit:
        raise Hold("unexpected-reply")
    return data


def _query(host, name):
    if not _lan(host) or name not in ("device-info", "apps", "active-app", "media-player"):
        raise Hold("unknown-device")
    try:
        with _open("http://" + host + ":8060/query/" + name) as res:
            raw = _body(res, 256 * 1024)
    except urllib.error.HTTPError as exc:
        if exc.code == 403:
            raise Hold("tv-check-denied") from None
        raise
    if b"<!" in raw or b"\x00" in raw:
        raise Hold("unexpected-reply")
    return ET.fromstring(raw)


def identify(host):
    dev = _query(host, "device-info")
    if (dev.tag != "device-info" or dev.findtext("is-tv") != "true" or
            dev.findtext("vendor-name") != "Hisense" or dev.findtext("screen-size") != "65" or
            dev.findtext("developer-enabled") != "true"):
        raise Hold("unknown-device")
    fields = [dev.findtext(k) for k in ("device-id", "serial-number", "model-name")]
    if not all(fields):
        raise Hold("unknown-device")
    fingerprint = hashlib.sha256(json.dumps(fields).encode()).hexdigest()
    return fingerprint, dev.findtext("power-mode") == "PowerOn"


def discover():
    """Local setup only. Never scan a subnet or follow a device-supplied URL."""
    hosts = set()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 1)
        sock.settimeout(0.5)
        sock.sendto(b'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\n'
                    b'MAN: "ssdp:discover"\r\nMX: 2\r\nST: roku:ecp\r\n\r\n',
                    ("239.255.255.250", 1900))
        until = time.monotonic() + 3
        while time.monotonic() < until and len(hosts) <= 8:
            try:
                raw, (host, _) = sock.recvfrom(4096)
            except socket.timeout:
                continue
            msg = raw.decode("ascii", "replace")
            if (_lan(host) and re.search(r"(?mi)^st:\s*roku:ecp\s*$", msg)
                    and re.search(r"(?mi)^location:\s*http://" + re.escape(host) + r":8060/?\s*$", msg)):
                hosts.add(host)
    matches = []
    for host in hosts:
        try:
            fingerprint, on = identify(host)
            if on:
                matches.append((host, fingerprint))
        except (OSError, ET.ParseError, Hold):
            continue
    if len(matches) != 1:
        raise Hold("need-one-hisense")
    return matches[0]


def _verify(host, fingerprint):
    actual, on = identify(host)
    if not secrets.compare_digest(actual, fingerprint):
        raise Hold("different-device")
    if not on:
        raise Hold("tv-off")


def _installer(host, password, archive=None, *, action="Install"):
    if action not in ("Install", "Replace"):
        raise Hold("unknown-device")
    return _developer(host, password, "/plugin_install", archive, action)


def _developer(host, password, path, archive=None, action=None):
    """Use the Roku developer installer's Digest challenge. No Basic fallback,
    redirects, automatic POST retries, delete command or password in a URL.
    """
    if not _lan(host) or not (
        (path == "/plugin_install" and action in ("Install", "Replace")) or
        (path == "/plugin_inspect" and action == "Screenshot" and archive is None) or
        (path == "/pkgs/dev.jpg" and action is None and archive is None)
    ):
        raise Hold("unknown-device")
    url = "http://" + host + path
    try:
        with _open(url):
            raise Hold("unverified-installer")
    except urllib.error.HTTPError as exc:
        challenge = exc.headers.get("WWW-Authenticate", "")
        if exc.code != 401 or not challenge.lower().startswith("digest "):
            raise Hold("unverified-installer") from None
    params = http.parse_keqv_list(http.parse_http_list(challenge[7:]))
    realm = params.get("realm", "")
    if ("roku" not in realm.lower() or "auth" not in params.get("qop", "").split(",")
            or any(c in challenge for c in "\r\n")):
        raise Hold("unverified-installer")
    auth = http.HTTPDigestAuthHandler()
    auth.add_password(realm, url, "rokudev", password)
    req = http.Request(url)
    if action == "Screenshot":
        boundary = secrets.token_hex(24)
        req.data = ('--' + boundary + '\r\nContent-Disposition: form-data; name="mysubmit"\r\n\r\n'
                    'Screenshot\r\n--' + boundary + '--\r\n').encode()
        req.add_header("Content-Type", "multipart/form-data; boundary=" + boundary)
    elif archive is not None:
        boundary = secrets.token_hex(24)
        prefix = ('--' + boundary + '\r\nContent-Disposition: form-data; name="mysubmit"\r\n\r\n'
                  + action + '\r\n--' + boundary + '\r\nContent-Disposition: form-data; name="archive"; '
                  'filename="ava-roku.zip"\r\nContent-Type: application/zip\r\n\r\n')
        req.data = prefix.encode() + archive + ('\r\n--' + boundary + '--\r\n').encode()
        req.add_header("Content-Type", "multipart/form-data; boundary=" + boundary)
    header = auth.get_authorization(req, params)
    if not header:
        raise Hold("unverified-installer")
    req.add_unredirected_header("Authorization", "Digest " + header)
    try:
        with _open(req, 15) as res:
            return _body(res, 5 * MAX_BYTES if path == '/pkgs/dev.jpg' else MAX_BYTES)
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise Hold("check-installer-login") from None
        raise


def _write(path, data):
    if path.is_symlink() or path.parent.resolve() != path.parent.absolute():
        raise Hold("check-storage")
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    try:
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


class InstallerPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.installer = self.upload = self.submit = False
        self.ready = False

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "form":
            self.installer = fields.get("action", "") in ("plugin_install", "/plugin_install", "")
            self.upload = self.submit = False
        elif self.installer and tag in ("input", "button"):
            if fields.get("name") == "archive" and fields.get("type") == "file":
                self.upload = True
            if fields.get("name") == "mysubmit" and fields.get("value") == "Install":
                self.submit = True
            self.ready |= self.upload and self.submit

    def handle_endtag(self, tag):
        if tag == "form":
            self.installer = False


def _installer_details(raw):
    # Older firmware serves an HTML form. Current firmware builds that form
    # from embedded JSON. Parse only the package metadata, never run scripts.
    text = raw.decode("utf-8", "replace")
    page = InstallerPage()
    page.feed(text)
    if page.ready:
        return "Install", None
    if not all(marker in text for marker in ("Development Application Installer", "plugin_install",
                                             "mysubmit", "archive", '"Replace" : "Install"')):
        raise Hold("unverified-installer")
    match = re.search(r"JSON\.parse\('(\{[^\r\n]*?\})'\)", text)
    if not match:
        raise Hold("unverified-installer")
    packages = json.loads(match[1]).get("packages")
    if (not isinstance(packages, list) or len(packages) != 1 or packages[0].get("fileType") != "zip"
            or packages[0].get("appType") != "channel"):
        raise Hold("preserve-developer-slot")
    checksum = packages[0].get("md5", "")
    if not re.fullmatch("[0-9a-fA-F]{32}", checksum):
        raise Hold("unverified-installer")
    # Roku's own inventory checksum is a cross-check, never release authority.
    return "Replace", checksum.lower()


def _check_login(host, password):
    return _installer_details(_installer(host, password))


def _reported_zip(data):
    return hashlib.md5(data, usedforsecurity=False).hexdigest()


def enroll(home, protect, host, fingerprint, password):
    if not password or len(password) > 256 or any(c in password for c in "\r\n\x00"):
        raise Hold("check-installer-login")
    path = home / PROFILE
    if path.exists():
        raise Hold("already-enrolled")
    _verify(host, fingerprint)
    _check_login(host, password)
    record = json.dumps([host, fingerprint, password]).encode()
    sealed = protect(record)
    if not isinstance(sealed, bytes) or not sealed or record == sealed or home.resolve() != home.absolute():
        raise Hold("check-storage")
    with path.open("xb") as f:
        f.write(sealed)


def _slot(host):
    apps = _query(host, "apps")
    slots = [app for app in apps.findall("app") if app.get("id") == "dev"]
    if apps.tag != "apps" or len(slots) != 1 or slots[0].text != "AVA Display":
        raise Hold("preserve-developer-slot")
    raw = slots[0].get("version", "")
    if not re.fullmatch(r"\d{1,8}\.\d{1,8}\.\d{1,8}", raw, re.ASCII):
        raise Hold("unknown-installed-version")
    return tuple(map(int, raw.split(".")))


def _home_idle(host):
    active = _query(host, "active-app")
    # No TV input, screensaver, other app, AVA session, paused or playing media.
    if active.tag != "active-app" or len(active) != 1 or active[0].tag != "app":
        return False
    # The enrolled Hisense reports Roku's Dynamic Menu instead of the legacy menu.
    app = active[0]
    identity = app.get("id"), app.get("type")
    if identity != ("Roku", "menu") and not (
            identity == ("562859", "home") and app.text == "Roku Dynamic Menu"):
        return False
    player = _query(host, "media-player")
    return player.tag == "player" and player.get("state") in ("close", "closed", "idle", "none")


def _read(path, limit):
    if path.is_symlink() or path.resolve() != path.absolute() or not path.is_file():
        raise Hold("check-storage")
    with path.open("rb") as stream:
        data = stream.read(limit + 1)
    if not 0 < len(data) <= limit:
        raise Hold("check-storage")
    return data


class Updater:
    """Run only while a local, explicitly approved release is pending.

    An interrupted install leaves an on-disk receipt. Reconcile it against the
    TV instead of making a second upload, including after a connector restart.
    """
    def __init__(self, home, protect, screens, clock=time.monotonic):
        self.home, self.protect, self.screens, self.clock = home, protect, screens, clock
        self.next_check = 0
        self.idle_since = self.last_idle = None
        self.last_release = ""
        self.worker = None
        self.finished = None

    def maintain(self):
        if self.clock() < self.next_check or (self.worker and self.worker.is_alive()):
            return
        self.next_check = self.clock() + 30
        if not all((self.home / name).is_file() for name in (PROFILE, PACKAGE)):
            self.idle_since = None
            self.finished = None
            return
        if self.finished and self.finished == self._signature():
            return
        self.worker = threading.Thread(target=self.check, name="ava-tv-release", daemon=True)
        self.worker.start()

    def _signature(self):
        return tuple((s.st_ino, s.st_size, s.st_mtime_ns) for s in
                     ((self.home / name).stat() for name in (PROFILE, PACKAGE)))

    def check(self):
        try:
            before = self._signature()
            if self._check() in ("installed", "newer-on-tv", "check-installer-login", "unverified-installer"):
                self.finished = before
        except Exception:
            # Never bubble credentials, network details or installer HTML up to Studio.
            self.idle_since = None
            self.next_check = self.clock() + 300

    def _check(self):
        import roku_package
        data = _read(self.home / PACKAGE, MAX_BYTES)
        digest = hashlib.sha256(data).hexdigest()
        status_path = self.home / STATUS
        prior = json.loads(_read(status_path, 2048)) if status_path.exists() else {}
        state = prior.get("state") if prior.get("release") == digest else None
        if state in ("installed", "newer-on-tv", "check-installer-login", "unverified-installer"):
            return state
        if self.last_release != digest:
            self.idle_since = None
            self.last_release = digest
        target = roku_package.release_version(data)
        checking = prior.get("state") == "verifying"

        def save(result):
            if state != result:
                receipt = {"release": digest, "version": ".".join(map(str, target)),
                           "state": result, "changed": int(time.time())}
                _write(status_path, json.dumps(receipt).encode())
            return result

        def confirm():
            # A version alone cannot distinguish a different ZIP using the
            # same manifest. Only an exact inventory match is a receipt.
            _, checksum = _check_login(host, password)
            if checksum == _reported_zip(data):
                return save("installed")
            if checking:
                return "verifying"
            raise Hold("check-installed-package")

        try:
            sealed = _read(self.home / PROFILE, 8192)
            host, fingerprint, password = json.loads(self.protect(sealed, decrypt=True))
            _verify(host, fingerprint)
            current = _slot(host)
            if checking:
                # Preserve the receipt even if the queued ZIP is restored to an
                # earlier version while an upload is still unconfirmed.
                if current < tuple(map(int, prior["version"].split("."))):
                    self.next_check = self.clock() + 300
                    return "verifying"
                if current == target:
                    return confirm()
                checking = False
            if current == target:
                return confirm()
            if current > target:
                return save("newer-on-tv")
            if not self.screens.tv_idle() or not _home_idle(host):
                raise Hold("waiting-for-home")
            now = self.clock()
            if self.idle_since is None or now - self.last_idle > 50:
                self.idle_since = now
            self.last_idle = now
            if now - self.idle_since < 120:
                return save("checking-idle")
            # A rollback or a locally changed ZIP invalidates the release.
            if roku_package.published_package() != data:
                raise Hold("release-mismatch")
            _verify(host, fingerprint)
            action, previous = _check_login(host, password)
            if not previous or (current in EARLY_PACKAGES and previous != EARLY_PACKAGES[current]):
                raise Hold("preserve-developer-slot")
            if (_read(self.home / PROFILE, 8192) != sealed or _read(self.home / PACKAGE, MAX_BYTES) != data
                    or _slot(host) != current or not _home_idle(host)):
                raise Hold("preflight-changed")
            with self.screens.reserve_tv_update() as reserved:
                if not reserved:
                    raise Hold("waiting-for-home")
                _verify(host, fingerprint)
                if not _home_idle(host) or _slot(host) != current:
                    raise Hold("preflight-changed")
                save("verifying")
                checking = True
                _installer(host, password, data, action=action)
                # The installer can return HTTP 200 even on failure. Only an
                # independent read of this device and its slot can confirm it.
                _verify(host, fingerprint)
                if _slot(host) == target:
                    return confirm()
                return "verifying"
        except Exception as exc:
            self.idle_since = None
            if checking:
                self.next_check = self.clock() + 120
                return "verifying"
            result = str(exc) if isinstance(exc, Hold) else "unreachable"
            if result != "waiting-for-home":
                self.next_check = self.clock() + 120
            return save(result)
