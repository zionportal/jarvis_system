"""Refresh a small set of expiring voice passes from Jupiter."""
import json
import os
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import psycopg
from livekit import api
from voice_settings import load_settings


def refresh():
    load_settings()
    login = Path(os.environ["LOCALAPPDATA"]) / "DOT/voice-host/brain-login.json"
    with psycopg.connect(**json.loads(login.read_text()), connect_timeout=8) as db:
        if not db.execute("select pg_try_advisory_xact_lock(5363019)").fetchone()[0]:
            return
        db.execute("delete from ava_mobile.passes where issued_at < now() - interval '30 seconds'")
        remaining = db.execute("select count(*) from ava_mobile.passes").fetchone()[0]
        for _ in range(4 - remaining):
            token = (api.AccessToken().with_identity(f"mobile-{uuid4().hex}")
                     .with_ttl(timedelta(minutes=3))
                     .with_grants(api.VideoGrants(room_join=True, room=f"ava-{uuid4().hex}",
                                  can_subscribe=True, can_publish_sources=["microphone", "camera"], can_publish_data=False))
                     .with_room_config(api.RoomConfiguration(agents=[api.RoomAgentDispatch(agent_name="dot-workbench")]))
                     .to_jwt())
            db.execute("insert into ava_mobile.passes(token,endpoint) values (%s,%s)",
                       (token, os.environ["LIVEKIT_URL"]))


if __name__ == "__main__":
    refresh()
