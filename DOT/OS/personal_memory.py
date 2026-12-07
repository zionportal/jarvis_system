"""Private, single-owner Mem0 profile on Jupiter."""
import json
import os
import re
import sys
from pathlib import Path

from dotenv import dotenv_values
from filelock import FileLock

os.environ["MEM0_TELEMETRY"] = "False"


def run(root, action, topic, value):
    from mem0 import Memory

    topic = re.sub(r"[^a-z0-9]+", "_", topic.lower()).strip("_")
    if not topic or len(topic) > 80 or action not in {"save", "create", "recall", "forget"}:
        raise ValueError("Invalid memory request")
    if action in {"save", "create"} and not 0 < len(value.strip()) <= 400:
        raise ValueError("Invalid memory value")
    config = dotenv_values(Path(__file__).resolve().parents[1] / ".env")
    os.environ.setdefault("GOOGLE_API_KEY", config.get("GOOGLE_API_KEY") or config.get("gemini_key") or "")
    root.mkdir(parents=True, exist_ok=True)
    profile = "ava-owner"
    with FileLock(str(root / "profile.lock"), timeout=15):
        memory = Memory.from_config({
            "llm": {"provider": "gemini", "config": {}},
            "embedder": {"provider": "gemini", "config": {"embedding_dims": 768}},
            "vector_store": {"provider": "qdrant", "config": {
                "path": str(root / "vectors"), "on_disk": True, "embedding_model_dims": 768}},
            "history_db_path": str(root / "history.sqlite"),
        })
        try:
            def matches():
                return memory.get_all(filters={"user_id": profile, "topic": topic})["results"]

            rows = matches()
            if not rows and action != "create":
                known = memory.get_all(filters={"user_id": profile}, top_k=100)["results"]
                topics = sorted({r.get("metadata", {}).get("topic", "") for r in known})
                if topics:
                    return ("No exact topic. Retry with the existing key if it means the same thing. "
                            "For a genuinely new fact use create. Available topic keys: " + json.dumps(topics))
            if action == "forget":
                for row in rows:
                    memory.delete(row["id"])
                if matches():
                    raise RuntimeError("Deletion unconfirmed")
                return "Forgotten."
            if action == "recall":
                return rows[0]["memory"] if rows else "No saved value for that topic."
            if rows:
                if rows[0]["memory"] != value:
                    memory.update(rows[0]["id"], text=value, metadata={"topic": topic})
            else:
                memory.add(value, user_id=profile, metadata={"topic": topic}, infer=False)
            saved = matches()
            if len(saved) != 1 or saved[0]["memory"] != value:
                raise RuntimeError("Save unconfirmed")
            return "Saved."
        finally:
            memory.vector_store.client.close()


if __name__ == "__main__":
    root = Path(os.environ["LOCALAPPDATA"]) / "DOT/Brain/personal-memory"
    print(json.dumps(run(root, *json.load(sys.stdin))))
