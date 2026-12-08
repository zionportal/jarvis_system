"""Keyless official alerts, seismic reports and reference exchange rates."""
import re
from datetime import datetime, timezone
from math import isfinite


def alerts(query, get):
    area = query.strip().upper()
    params = {"point": "42.7261,-87.7829"} if area in ("", "RACINE", "RACINE, WI") else {"area": area}
    if "area" in params and not re.fullmatch("[A-Z]{2}", area):
        raise ValueError("Use Racine or a two-letter US state code.")
    features = get("/alerts/active", params)["features"]
    rows = []
    for feature in features[:10]:
        p = feature["properties"]
        rows.append(dict(title=p["event"], url=feature["id"], area=p["areaDesc"], severity=p["severity"],
                         issued=p["sent"], expires=p["expires"], headline=p["headline"], total=len(features)))
    return rows


def earthquakes(query, get):
    period = query.strip().lower() or "day"
    if period not in ("hour", "day", "week"):
        raise ValueError("Use hour, day or week.")
    path = f"/earthquakes/feed/v1.0/summary/4.5_{period}.geojson"
    features = get(path)["features"]
    rows = []
    for event in features[:10]:
        p = event["properties"]
        timestamp = datetime.fromtimestamp(p["time"]/1000, timezone.utc).isoformat()
        rows.append(dict(title=p["title"], url=p["url"], magnitude=p["mag"], place=p["place"],
                         observed=timestamp, coordinates_lon_lat_depth_km=event["geometry"]["coordinates"]))
    return rows


def exchange(query, get):
    match = re.fullmatch(r"([A-Z]{3})[ /]+(?:TO )?([A-Z]{3})", query.strip().upper())
    if not match:
        raise ValueError("Supply base and quote currency codes, e.g. USD EUR.")
    base, quote = match.groups()
    path = f"/v2/rate/{base}/{quote}"
    row = get(path)
    if (row["base"], row["quote"]) != (base, quote) or not isfinite(row["rate"]) or row["rate"] <= 0:
        raise ValueError("Invalid provider rate.")
    return [dict(title=f"{base} to {quote} reference rate", url="https://api.frankfurter.dev"+path,
                 base=base, quote=quote, rate=row["rate"], observed=row["date"])]


PROVIDERS = {
    "weather.alerts": ("Official active weather warnings for Racine or a two-letter US state; up to ten", "https://www.weather.gov/documentation/services-web-api", "api.weather.gov", 60, alerts),
    "earth.earthquakes": ("Latest worldwide magnitude 4.5+ earthquakes; query hour, day or week", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php", "earthquake.usgs.gov", 60, earthquakes),
    "finance.exchange": ("Dated currency exchange reference rate; query USD EUR", "https://frankfurter.dev/", "api.frankfurter.dev", 3600, exchange),
}

def city(query, get):
    name = query.strip()
    if not 2 <= len(name) <= 60 or not all(c.isalpha() or c in " -',." for c in name):
        raise ValueError("Use a public city name, optionally followed by state or country.")
    data = get("/v1/search", {"name": name, "count": 5, "language":"en"})
    if not isinstance(data, dict) or ("results" not in data and "generationtime_ms" not in data):
        raise ValueError("Unexpected geocoding response.")
    return [dict(title=p["name"], region=p.get("admin1"), country=p.get("country"), latitude=p["latitude"],
                 longitude=p["longitude"], timezone=p.get("timezone"), attribution="Open-Meteo / GeoNames",
                 url=f"https://www.geonames.org/{int(p['id'])}/") for p in data.get("results", [])]


def events(query, get):
    categories = {"wildfires":"wildfires", "volcanoes":"volcanoes", "storms":"severeStorms", "floods":"floods"}
    key = query.strip().lower()
    params = {"status":"open", "days":30, "limit":5}
    if key in categories:
        params["category"] = categories[key]
    elif key not in ("", "all"):
        raise ValueError("Use wildfires, volcanoes, storms, floods or all.")
    rows = []
    for event in get("/api/v3/events", params)["events"][:5]:
        observed = max((g["date"] for g in event["geometry"]), default=None)
        rows.append(dict(title=event["title"], url=event["link"], observed=observed,
                         categories=[c["title"] for c in event["categories"]]))
    return rows


PROVIDERS.update({
    "geo.city": ("Public city coordinates and time zone; personal noncommercial requests only. Use a city name.", "https://open-meteo.com/en/docs/geocoding-api", "geocoding-api.open-meteo.com", 86400, city),
    "earth.events": ("NASA worldwide open natural events in the past 30 days. Query wildfires, volcanoes, storms, floods or all.", "https://eonet.gsfc.nasa.gov/docs/v3", "eonet.gsfc.nasa.gov", 900, events),
})

def air_quality(query, get):
    from weather_tool import PLACES
    key = query.strip().lower() or "racine"
    if key not in PLACES:
        raise ValueError("Use Racine, Cincinnati, Nashville or Charlotte.")
    place, lat, lon = PLACES[key]
    data = get("/v1/air-quality", {"latitude":lat, "longitude":lon, "current":"us_aqi,pm2_5,uv_index",
                                    "timezone":"GMT"})
    p = data["current"]
    if all(p[k] is None for k in ("us_aqi","pm2_5","uv_index")):
        raise ValueError("No modeled values supplied.")
    return [dict(title=f"Modeled air quality and UV for {place}", url="https://open-meteo.com/en/docs/air-quality-api",
                 modeled_at_utc=p["time"], us_aqi=p["us_aqi"], pm2_5=p["pm2_5"], uv_index=p["uv_index"],
                 units=data["current_units"], attribution="CAMS / Open-Meteo")]


def airport_weather(query, get):
    airport = query.strip().upper()
    if not re.fullmatch("[A-Z]{4}", airport):
        raise ValueError("Use a four-letter airport ICAO code, e.g. KMKE.")
    observations = get("/api/data/metar", {"ids":airport, "format":"json"})
    if not isinstance(observations, list):
        raise ValueError("Unexpected METAR response.")
    return [dict(title=f"{airport} airport weather observation",url=f"https://aviationweather.gov/data/metar/?id={airport}",
                 observed_utc=p["reportTime"], flight_weather_category=p.get("fltCat"),
                 station=p.get("name"), raw_report=p["rawOb"]) for p in observations[:1] if p["icaoId"]==airport]


PROVIDERS.update({
    "weather.air_quality": ("Modeled air quality, US AQI, PM2.5, UV index for Racine, Cincinnati, Nashville or Charlotte. Personal noncommercial only.", "https://open-meteo.com/en/docs/air-quality-api", "air-quality-api.open-meteo.com", 1800, air_quality),
    "travel.airport_weather": ("Official aviation weather observation and flight category for a four-letter ICAO airport code. No airline delay or flight status.", "https://aviationweather.gov/data/api/", "aviationweather.gov", 300, airport_weather),
})

def airport_delays(query, get):
    airport = query.strip().upper()
    if not re.fullmatch("[A-Z]{3}", airport):
        raise ValueError("Use a three-letter US airport code, e.g. MKE.")
    root = get("/api/airport-status-information")
    stamp = root.findtext("Update_Time")
    if root.tag != "AIRPORT_STATUS_INFORMATION" or not stamp:
        raise ValueError("Invalid FAA airport status feed.")
    rows = []
    for group in root.findall("Delay_type"):
        for entry in group.findall("./*/*"):
            if entry.findtext("ARPT") != airport:
                continue
            rows.append(dict(title=f"{airport}: {group.findtext('Name')}", reason=entry.findtext("Reason"),
                             updated=stamp, url="https://nasstatus.faa.gov/", details=[
                                 (node.tag,node.text) for node in entry.iter()
                                 if node.tag not in ("ARPT","Reason") and not len(node) and node.text]))
    return rows or [dict(title=f"No {airport} entry in FAA's reported airport programs",
                         updated=stamp, url="https://nasstatus.faa.gov/", limitation="Individual flight delays are possible.")]


PROVIDERS["travel.airport_delays"] = ("FAA US airport delays, closures and ground programs for a three-letter airport code; airport-level status", "https://nasstatus.faa.gov/", "nasstatus.faa.gov", 120, airport_delays)
