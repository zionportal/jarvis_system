"""Bounded, metadata-only Drive inventory for a separately authorized root."""
import datetime as dt
import json
import re
import time
import unicodedata

ID = re.compile(r"[A-Za-z0-9_-]{10,128}\Z")
FOLDER = "application/vnd.google-apps.folder"
SHORTCUT = "application/vnd.google-apps.shortcut"
BASE = "www.googleapis.com/drive/v3/files"
MAX_BYTES = 46000
MAX_FOLDERS, MAX_FILES, MAX_DEPTH, MAX_PAGES = 48, 512, 6, 20


def valid_root(query):
    return isinstance(query, str) and bool(ID.fullmatch(query))


def clean(value):
    if not isinstance(value, str):
        return ""
    return "".join(c for c in value if unicodedata.category(c) not in ("Cc", "Cf", "Cs"))[:180].strip()


def stamp(value):
    if not isinstance(value, str) or len(value) > 40:
        return None
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            return None
        seconds = int(parsed.timestamp())
        return seconds if 0 <= seconds <= 253402300799 else None
    except (ValueError, OverflowError, OSError):
        return None


def size(result):
    return len(json.dumps(result, ensure_ascii=False).encode("utf-8"))


def parent_filter(ids):
    return "(" + " or ".join("'" + key + "' in parents" for key in ids) + ") and trashed = false"


def verify_tree(get, folders):
    """Fail closed if a folder moved during the scan. Never follow shortcuts."""
    edges = {key: folders[parent][0] for key, _, parent in folders[1:]}
    parents = list(dict.fromkeys(edges.values()))
    for offset in range(0, len(parents), 10):
        query = parent_filter(parents[offset:offset + 10]) + " and mimeType = '" + FOLDER + "'"
        params = dict(q=query, pageSize=100, fields="nextPageToken,incompleteSearch,files(id,parents,ownedByMe)",
                      supportsAllDrives=True, includeItemsFromAllDrives=True)
        for _ in range(3):
            data = get(BASE, **params)
            if data.get("incompleteSearch"):
                raise ValueError("Unable to verify folder membership")
            for item in data["files"]:
                key = item["id"]
                if key in edges and item.get("ownedByMe") is True and item.get("parents") == [edges[key]]:
                    del edges[key]
            if not edges:
                return
            if not data.get("nextPageToken"):
                break
            params["pageToken"] = data["nextPageToken"]
    if edges:
        raise ValueError("Drive folder changed during listing")


def scan(get, root):
    if not valid_root(root):
        raise ValueError("Invalid folder ID")
    row = get(BASE + "/" + root, fields="id,name,mimeType,trashed,ownedByMe,capabilities(canListChildren)",
              supportsAllDrives=True)
    if (not isinstance(row, dict) or row.get("id") != root or row.get("mimeType") != FOLDER or
        row.get("trashed") is not False or row.get("ownedByMe") is not True or
        not isinstance(row.get("capabilities"), dict) or row["capabilities"].get("canListChildren") is not True or
        not clean(row.get("name"))):
        raise ValueError("Root folder unavailable")
    result = {"folders": [[root, clean(row["name"]), -1]], "types": [], "files": [],
              "partial": False, "checkedAt": int(time.time())}
    seen = {root}
    batches = [(0, [root])]
    indices = {root: 0}
    pages = 0
    while batches:
        if pages >= MAX_PAGES:
            result["partial"] = True
            break
        depth, frontier = batches.pop(0)
        query = parent_filter(frontier)
        token = ""
        next_frontier = []
        while True:
            if pages >= MAX_PAGES:
                result["partial"] = True
                break
            params = dict(q=query, pageSize=100, orderBy="modifiedTime desc",
                          fields="nextPageToken,incompleteSearch,files(id,name,mimeType,modifiedTime,parents,trashed,ownedByMe)",
                          supportsAllDrives=True, includeItemsFromAllDrives=True)
            if token:
                params["pageToken"] = token
            data = get(BASE, **params)
            pages += 1
            if not isinstance(data, dict) or not isinstance(data.get("files"), list):
                raise ValueError("Invalid Drive response")
            if data.get("incompleteSearch") is True:
                result["partial"] = True
            for item in data["files"]:
                if not isinstance(item, dict):
                    result["partial"] = True
                    continue
                key, name, mime = item.get("id"), clean(item.get("name")), item.get("mimeType")
                parents = item.get("parents")
                if (not valid_root(key) or not name or not isinstance(mime, str) or not mime or len(mime) > 180 or
                    not isinstance(parents, list) or len(parents) != 1 or parents[0] not in frontier or
                    item.get("ownedByMe") is not True or item.get("trashed") is not False):
                    result["partial"] = True
                    continue
                if key in seen:
                    result["partial"] = True
                    continue
                seen.add(key)
                if mime == SHORTCUT:
                    result["partial"] = True
                    continue
                parent = indices[parents[0]]
                if mime == FOLDER:
                    if len(result["folders"]) >= MAX_FOLDERS or depth + 1 >= MAX_DEPTH:
                        result["partial"] = True
                        continue
                    result["folders"].append([key, name, parent])
                    if size(result) > MAX_BYTES:
                        result["folders"].pop()
                        result["partial"] = True
                        continue
                    indices[key] = len(result["folders"]) - 1
                    next_frontier.append(key)
                else:
                    modified = stamp(item.get("modifiedTime"))
                    if modified is None:
                        result["partial"] = True
                        continue
                    if len(result["files"]) >= MAX_FILES:
                        result["partial"] = True
                        continue
                    new_type = mime not in result["types"]
                    if new_type:
                        result["types"].append(mime)
                    result["files"].append([key, name, result["types"].index(mime), modified, parent])
                    if size(result) > MAX_BYTES:
                        result["files"].pop()
                        if new_type:
                            result["types"].pop()
                        result["partial"] = True
            following = data.get("nextPageToken")
            if not following:
                break
            if not isinstance(following, str) or len(following) > 2048 or following == token:
                raise ValueError("Invalid Drive page")
            token = following
        batches.extend((depth + 1, next_frontier[i:i + 10]) for i in range(0, len(next_frontier), 10))
    verify_tree(get, result["folders"])
    result["checkedAt"] = int(time.time())
    return result
