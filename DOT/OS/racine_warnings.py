"""Reconcile the official NWS active warnings for the Racine city-center point."""
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import httpx
from brain import local
from clinic_updates import setup

POINT = "42.7261,-87.7829"
URL = "https://api.weather.gov/alerts/active"


def warnings_from(payload, now):
    if payload.get("type") != "FeatureCollection" or not isinstance(payload.get("features"), list):
        raise ValueError("Invalid NWS collection")
    if payload.get("pagination", {}).get("next"):
        raise ValueError("Incomplete NWS collection")
    active = {}
    for feature in payload["features"]:
        p = feature["properties"]
        if (p["status"] != "Actual" or p["messageType"] not in ("Alert", "Update") or
                not p["event"].lower().endswith("warning") or p["severity"] not in ("Severe", "Extreme")):
            continue
        end = min(datetime.fromisoformat(t.replace("Z","+00:00")) for t in (p["expires"],p.get("ends")) if t)
        if end.timestamp() <= now:
            continue
        source = "weather/racine/" + p["id"]
        local_end = end.astimezone(ZoneInfo("America/Chicago")).strftime("%I:%M %p %Z on %b %d")
        active[source] = (f"National Weather Service: {p['event']} for the Racine area, in effect until {local_end}.",
                          int(end.timestamp()))
    return active


def reconcile(db, active, now):
    setup(db)
    db.execute("DELETE FROM clinic_updates WHERE source LIKE 'weather/racine/%' AND delivered IS NULL AND expires_at<=?",(now,))
    if active is None:
        return
    previous=db.execute("SELECT source FROM clinic_updates WHERE source LIKE 'weather/racine/%' AND source NOT LIKE 'weather/racine/drill/%' AND delivered IS NULL").fetchall()
    for (source,) in previous:
        if source not in active:
            db.execute("DELETE FROM clinic_updates WHERE source=?",(source,))
    for source,(message,end) in active.items():
        db.execute("""INSERT INTO clinic_updates(source,message,created,expires_at) VALUES(?,?,?,?)
                      ON CONFLICT(source) DO UPDATE SET message=excluded.message,expires_at=excluded.expires_at""",
                   (source,message,now,end))


def radar_board():
    card=dict(name="Local radar map",preview="Racine, Wisconsin",source="National Weather Service",
              url="https://radar.weather.gov/station/kmkx",photo="https://radar.weather.gov/ridge/standard/KMKX_0.gif",
              items=[["Regional radar","Milwaukee/Sullivan radar for the Racine area. See frame time on the map."],
                     ["Official warnings","Read the active NWS alerts for this location.",URL+"?point="+POINT]])
    return dict(kind="weather",label="Racine",action="open",selected=0,projects=[card])


def main():
    now=int(datetime.now(timezone.utc).timestamp())
    with local() as db:
        reconcile(db,None,now)
    response=httpx.get(URL,params={"point":POINT},timeout=10,headers={"User-Agent":"Jarvis-DOT/1.0 personal weather monitor"})
    active=warnings_from(response.raise_for_status().json(),now)
    with local() as db:
        reconcile(db,active,now)
    print(f"Racine active severe warnings: {len(active)}")


if __name__=="__main__":
    main()
