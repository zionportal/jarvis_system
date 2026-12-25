"""Interactive renewal on the Windows desktop. No tokens go to Studio's browser."""
import base64
import hashlib
import json
import os
import secrets
import threading
import time
import urllib.parse as url
import urllib.request as http
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SCOPES = {
    "inbox": "gmail.readonly",
    "contacts": "contacts.readonly",
    "calendar": "calendar.events.readonly",
    "drive": "drive.metadata.readonly",
    "youtube": "youtube.readonly",
}
PREFIX = "https://www.googleapis.com/auth/"
TOKEN_URL = "https://oauth2.googleapis.com/token"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TTL = 300


def exchange(params):
    with http.urlopen(TOKEN_URL, url.urlencode(params).encode(), timeout=12) as response:
        return json.load(response)


class Callback(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(6)

    def page(self, code, message):
        # All page text is constant. No provider response, code or account data is rendered.
        html = ('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
                '<title>AI Studio · Google</title><body style="background:#141819;color:#f7f5ef;'
                'font:18px system-ui;padding:10vw"><small style="color:#dfc27f">AI STUDIO</small>'
                '<h1>Google connection</h1><p>' + message + '</p></body>').encode()
        self.send_response(code)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'none';style-src 'unsafe-inline';frame-ancestors 'none'")
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)

    def do_GET(self):
        flow = self.server.flow
        dest = url.urlsplit(self.path)
        if self.headers.get("Host") != self.server.host or dest.path != "/callback":
            return self.page(404, "This page is unavailable.")
        args = url.parse_qs(dest.query)
        if args.get("state") != [flow.state] or not flow.claim():
            return self.page(400, "Invalid or expired request. Return to AI Studio.")
        try:
            if args.get("error"):
                flow.finish("denied")
            elif len(args.get("code", [])) == 1:
                flow.redeem(args["code"][0])
            else:
                flow.finish("failed")
        except PermissionError:
            flow.finish("mismatch")
        except Exception:
            flow.finish("failed")
        try:
            message = ("Connected. You can close this tab and return to AI Studio."
                       if flow.status() == "connected" else
                       "No connection was changed. Return to AI Studio to see the status.")
            self.page(200, message)
        finally:
            flow.stop.set()


class Flow:
    def __init__(self, account, service, client, email, validate, save):
        self.account, self.service = account, service
        self.client, self.email = client, email
        self.validate, self.save = validate, save
        self.id = secrets.token_hex(16)
        self.state = secrets.token_urlsafe(32)
        self.verifier = secrets.token_urlsafe(64)
        self.expires = time.monotonic() + TTL
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.phase = "pending"

    def status(self):
        with self.lock:
            if self.phase in ("pending", "checking") and time.monotonic() >= self.expires:
                self.phase = "expired"
                self.stop.set()
            return self.phase

    def claim(self):
        with self.lock:
            if self.status() != "pending":
                return False
            self.phase = "checking"
            return True

    def finish(self, phase):
        with self.lock:
            if self.status() in ("pending", "checking"):
                self.phase = phase
            if phase == "cancelled":
                self.stop.set()

    def start(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Callback)
        server.host = "127.0.0.1:" + str(server.server_port)
        server.flow = self
        server.timeout = 0.5
        self.redirect = "http://" + server.host + "/callback"
        challenge = base64.urlsafe_b64encode(hashlib.sha256(self.verifier.encode()).digest()).decode().rstrip("=")
        params = dict(client_id=self.client["client_id"], redirect_uri=self.redirect, response_type="code",
                      access_type="offline", prompt="consent", login_hint=self.email, state=self.state,
                      code_challenge=challenge, code_challenge_method="S256",
                      scope="openid email " + PREFIX + SCOPES[self.service])

        def listen():
            with server:
                while not self.stop.is_set() and self.status() in ("pending", "checking"):
                    server.handle_request()

        threading.Thread(target=listen, daemon=True).start()
        try:
            # Windows opens the system browser. The only destination is Google's OAuth endpoint.
            os.startfile(AUTH_URL + "?" + url.urlencode(params))
        except Exception:
            self.finish("failed")
            self.stop.set()

    def redeem(self, code):
        result = exchange(dict(grant_type="authorization_code", code=code, code_verifier=self.verifier,
                               redirect_uri=self.redirect, client_id=self.client["client_id"],
                               client_secret=self.client["client_secret"]))
        scope = PREFIX + SCOPES[self.service]
        if scope not in result.get("scope", "").split() or not result.get("refresh_token"):
            self.finish("missing")
            return
        # Test a fresh token before replacing any Studio-specific grant.
        self.validate(result["refresh_token"])
        with self.lock:
            if self.status() == "checking":
                self.save(result["refresh_token"])
                self.phase = "connected"


class Consent:
    def __init__(self):
        self.current = None
        self.lock = threading.Lock()

    def action(self, action, account, value, create):
        with self.lock:
            flow = self.current
            if action == "oauth-start":
                if flow and flow.status() in ("pending", "checking"):
                    if (account, value) != (flow.account, flow.service):
                        return {"status": "busy"}
                else:
                    flow = self.current = create(account, value)
                    flow.start()
            elif not flow or account != flow.account or value != flow.id:
                return {"status": "expired"}
            elif action == "oauth-cancel":
                flow.finish("cancelled")
            return {"status": flow.status(), "id": flow.id, "service": flow.service}
