import os
from pathlib import Path

from dotenv import dotenv_values


def load_settings():
    config = Path(__file__).resolve().parents[1] / ".env"
    values = dotenv_values(config) if config.is_file() else {}
    for name in ("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"):
        if values.get(name):
            os.environ.setdefault(name, values[name])
        if not os.environ.get(name):
            raise RuntimeError(f"Set {name} in the environment or DOT credential file.")
    if values.get("GOOGLE_API_KEY") or values.get("gemini_key"):
        os.environ.setdefault("GOOGLE_API_KEY", values.get("GOOGLE_API_KEY") or values["gemini_key"])
