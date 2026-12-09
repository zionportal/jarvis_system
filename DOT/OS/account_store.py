"""DOT Google refresh tokens, protected by Windows for the signed-in Jupiter user."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import tempfile

DIRECTORY = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "accounts"
PORTAL = DIRECTORY / "portal_credentials"
MORGAN = DIRECTORY / "morgan_credentials"


class Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_ubyte))]


def protect(data, decrypt=False):
    buffer = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    source, result = Blob(len(data), buffer), Blob()
    api = ctypes.windll.crypt32
    operation = api.CryptUnprotectData if decrypt else api.CryptProtectData
    if not operation(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.cast(result.data, ctypes.c_void_p))


def token_path(group):
    if group not in {"Gmail", "Workspace", "YouTube", "Business", "Cloud", "Photos", "Keep", "CaptainMorganStacks"}:
        raise ValueError("Unknown Google account group")
    folder = MORGAN if group == "CaptainMorganStacks" else PORTAL
    return folder / ("google-" + group.lower() + ".dpapi")


def save_token(group, client_id, token):
    path = token_path(group)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = protect(json.dumps([client_id, token]).encode())
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_bytes(data)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def read_token(group, client_id):
    path = token_path(group)
    # An authorization window opened before migration can finish at the old path.
    legacy = DIRECTORY / path.name
    if not path.exists() and legacy.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            legacy.rename(path)
        except FileExistsError:
            pass
        except FileNotFoundError:
            if not path.exists():
                raise
    if path.exists():
        identity, token = json.loads(protect(path.read_bytes(), decrypt=True))
        if identity == client_id:
            return token
    from keyring.backends.Windows import WinVaultKeyring
    key = "DOT Gmail" if group == "Gmail" else "DOT Google " + group
    return WinVaultKeyring().get_password(key, client_id)
