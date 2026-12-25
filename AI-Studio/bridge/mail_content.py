"""Reduce a Gmail MIME tree to bounded, inert text for the owner’s mail reader."""
import base64
import codecs
from email.message import Message
from html import unescape
from html.parser import HTMLParser
import json
import re

MESSAGE_ID = re.compile(r"[A-Za-z0-9_-]{1,96}")
# Leave space for headers, previews and encryption in the 64 KiB relay envelope.
TEXT_BYTES = 20_000
PART_BYTES = 1_000_000


def focus_params(query):
    if not isinstance(query, str) or len(query) > 512:
        raise ValueError()
    data = json.loads(query)
    if not isinstance(data, dict) or set(data) != {"id", "ahead", "unread"}:
        raise ValueError()
    ahead = data["ahead"]
    if not isinstance(data["unread"], bool) or not isinstance(ahead, list) or len(ahead) > 3:
        raise ValueError()
    keys = [data["id"], *ahead]
    if any(not isinstance(k, str) or not MESSAGE_ID.fullmatch(k) for k in keys) or len(set(keys)) != len(keys):
        raise ValueError()
    return keys, data["unread"]


def clean(value):
    # Keep newlines and tabs, discard invisible direction overrides.
    return re.sub(r"[\x00-\x08\x0b-\x1f\x7f\u200b\u202a-\u202e\u2066-\u2069\ufeff]", "", value.replace("\r", ""))


class VisibleText(HTMLParser):
    """Keep the visible copy and paragraph boundaries. Never follow URLs."""
    ignore = {"head", "style", "script", "svg", "template", "noscript", "title", "iframe", "object"}
    blocks = {"p", "div", "table", "tr", "blockquote", "section", "li", "h1", "h2", "h3", "h4", "hr"}
    void = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self):
        super().__init__()
        self.skip = []
        self.text = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag not in self.void and (self.skip or tag in self.ignore or "hidden" in attrs or
                                    re.search(r"(display\s*:\s*none|visibility\s*:\s*hidden)",
                                              attrs.get("style") or "", re.I)):
            self.skip.append(tag)
        if self.skip:
            return
        if tag in self.blocks or tag == "br":
            self.text.append("\n")
        elif tag in ("td", "th"):
            self.text.append(" ")

    def handle_endtag(self, tag):
        if self.skip:
            if self.skip[-1] == tag:
                self.skip.pop()
        elif tag in self.blocks:
            self.text.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.text.append(re.sub(r"\s+", " ", data))

    def result(self):
        lines = [line.strip() for line in "".join(self.text).splitlines()]
        return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def decode(part, content_type):
    raw = part.get("body", {}).get("data", "")
    if not raw or len(raw) > PART_BYTES * 4 // 3 + 4:
        return ""
    try:
        data = base64.b64decode(raw + "=" * (-len(raw) % 4), altchars=b"-_", validate=True)
        message = Message()
        message["Content-Type"] = content_type
        try:
            charset = codecs.lookup(message.get_content_charset() or "utf-8").name
            return data.decode(charset, errors="replace")
        except (LookupError, UnicodeError):
            return data.decode("utf-8", errors="replace")
    except (ValueError, TypeError, LookupError):
        return ""


def content(row):
    files = []

    def visit(part, depth=0):
        if depth > 20:
            return ""
        headers = {h["name"].lower(): h["value"] for h in part.get("headers", [])}
        name = clean(part.get("filename", "")).strip()
        mime = part.get("mimeType", "").lower()
        disposition = headers.get("content-disposition", "").lower()
        if name or disposition.startswith("attachment"):
            if len(files) < 6 and not (disposition.startswith("inline") and mime.startswith("image/")):
                files.append((name or "Attachment")[:145])
            return ""
        if mime.startswith("multipart/"):
            parts = part.get("parts", [])
            if mime == "multipart/alternative":
                for child in sorted(parts, key=lambda p: p.get("mimeType") != "text/plain"):
                    text = visit(child, depth + 1)
                    if text:
                        return text
                return ""
            return "\n\n".join(filter(None, (visit(child, depth + 1) for child in parts)))
        if mime not in ("text/plain", "text/html"):
            return ""
        text = decode(part, headers.get("content-type", mime))
        if mime == "text/html":
            parser = VisibleText()
            try:
                parser.feed(text)
                parser.close()
            except (AssertionError, ValueError):
                # Broken HTML declarations can make HTMLParser reject a message.
                # Fall back to the provider's plain snippet rather than blocking the queue.
                return ""
            text = parser.result()
        return clean(text).strip()

    text = visit(row.get("payload", {}))
    snippet = not text and bool(row.get("snippet"))
    if snippet:
        text = clean(unescape(row["snippet"])).strip()
    raw = text.encode("utf-8")
    return {"text": raw[:TEXT_BYTES].decode("utf-8", errors="ignore"), "files": files,
            "partial": snippet or len(raw) > TEXT_BYTES}
