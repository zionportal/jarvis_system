"""US forecasts for Jarvis voice sessions."""
import re
import httpx
from datetime import datetime
from time import monotonic

CACHE = {}

PLACES = {
    "racine": ("Racine, Wisconsin", 42.7261, -87.7829),
    "cincinnati": ("Cincinnati, Ohio", 39.1031, -84.5120),
    "nashville": ("Nashville, Tennessee", 36.1627, -86.7816),
    "charlotte": ("Charlotte, North Carolina", 35.2271, -80.8431),
}


async def weather_forecast(location: str = "racine") -> dict:
    """Get the US National Weather Service forecast. Pass a five-digit US ZIP or one of Racine, Cincinnati, Nashville, Charlotte. Default to Racine for Zeus's home. Ask for a ZIP for other cities."""
    key = location.strip().lower() or "racine"
    if key in ("racine, wi", "racine, wisconsin"):
        key = "racine"
    cached = CACHE.get(key)
    if cached and monotonic() - cached[0] < 300:
        return cached[1]
    try:
        async with httpx.AsyncClient(timeout=8, headers={"User-Agent": "Jarvis-weather/1.0"}) as client:
            if key in PLACES:
                place, lat, lon = PLACES[key]
            elif len(key) == 5 and key.isascii() and key.isdigit():
                result = await client.get("https://api.zippopotam.us/us/" + key)
                if result.status_code == 404:
                    return {"error": "Unknown US ZIP code."}
                town = result.raise_for_status().json()["places"][0]
                place = town["place name"] + ", " + town["state"]
                lat, lon = float(town["latitude"]), float(town["longitude"])
            else:
                return {"error": "Ask for the US ZIP code."}
            response = await client.get("https://api.open-meteo.com/v1/forecast", params={
                "latitude": lat, "longitude": lon, "timezone": "auto", "temperature_unit": "fahrenheit",
                "current": "temperature_2m,apparent_temperature,weather_code,is_day,cloud_cover", "hourly": "temperature_2m,precipitation_probability",
                "daily": "sunrise,sunset,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
                "forecast_days": 4})
            data = response.raise_for_status().json()
            result = build_board(place, data)
            result["projects"].append(await radar_card(client, place, lat, lon))
            if len(CACHE) >= 64:
                CACHE.pop(next(iter(CACHE)))
            CACHE[key] = monotonic(), result
            return result
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        return {"error": "Weather service unavailable for this location. Do not guess the forecast."}


async def radar_card(client, place, lat, lon):
    card = dict(name="Local radar map", preview=place, source="National Weather Service",
                url=f"https://forecast.weather.gov/MapClick.php?lat={lat:.4f}&lon={lon:.4f}",
                items=[["Location", place]])
    try:
        if place == PLACES["racine"][0]:
            station = "KMKX"
        else:
            response = await client.get(f"https://api.weather.gov/points/{lat:.4f},{lon:.4f}", timeout=4)
            station = response.raise_for_status().json()["properties"]["radarStation"]
        if isinstance(station, str) and re.fullmatch(r"[A-Z0-9]{4}", station):
            card.update(photo=f"https://radar.weather.gov/ridge/standard/{station}_0.gif",
                        url=f"https://radar.weather.gov/station/{station.lower()}")
            card["items"].append(["Regional radar", f"Station {station}. See the frame time on the image."])
            return card
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        pass
    card["items"].append(["Radar unavailable", "Open the local forecast map below."])
    return card


def current_condition(current):
    code = current.get("weather_code")
    day = current.get("is_day")
    if code in (0, 1):
        if day == 1:
            return ("Sunny" if code == 0 else "Mostly sunny", "☀")
        return ("Clear" if code == 0 else "Mostly clear", "☾" if day == 0 else "○")
    if code == 2:
        return ("Mostly cloudy" if (current.get("cloud_cover") or 0) >= 65 else "Partly cloudy", "☁")
    if code == 3:
        return "Cloudy", "☁"
    if code in (45, 48):
        return "Foggy", "≋"
    if code in (51, 53, 55, 56, 57):
        return "Drizzle", "☂"
    if code in (66, 67):
        return "Freezing rain", "☂"
    if code in (61, 63, 65, 80, 81, 82):
        return "Raining", "☂"
    if code in (71, 73, 75, 77, 85, 86):
        return "Snowing", "❄"
    if code in (95, 96, 99):
        return "Thunderstorms", "ϟ"
    return "Condition unavailable", "–"


def build_board(place, data):
    current, hourly, daily = (data[key] for key in ("current", "hourly", "daily"))
    def temp(value):
        return f"{value:.0f} F" if value is not None else "unavailable"
    def clock(timestamp):
        return datetime.fromisoformat(timestamp).strftime("%I:%M %p").lstrip("0")
    def card(name, preview, items):
        return dict(name=name, preview=preview, items=items, source="Open-Meteo",
                    url="https://open-meteo.com/")
    def daily_range(i):
        return f"High {temp(daily['temperature_2m_max'][i])}, low {temp(daily['temperature_2m_min'][i])}"
    def chance(value):
        return f"{value}% chance of precipitation" if value is not None else "Precipitation chance unavailable"
    hours = [[clock(t), temp(hourly["temperature_2m"][i]) + ", " + chance(hourly["precipitation_probability"][i])]
             for i, t in enumerate(hourly["time"]) if t > current["time"]][:6]
    days = [[datetime.fromisoformat(daily["time"][i]).strftime("%A"), daily_range(i) + ", " +
             chance(daily["precipitation_probability_max"][i])] for i in range(1, 4)]
    rise, setting = clock(daily["sunrise"][0]), clock(daily["sunset"][0])
    cards = [
        card("Today", temp(current["temperature_2m"]) + " now. " + daily_range(0),
             [["Feels like", temp(current["apparent_temperature"])], ["Range", daily_range(0)],
              ["Precipitation", chance(daily["precipitation_probability_max"][0])]]),
        card("Daylight", f"Sunrise {rise} / sunset {setting}", [["Sunrise", rise], ["Sunset", setting]]),
        card("Next six hours", hours[0][0] + ": " + hours[0][1],
             hours),
        card("Three-day outlook", days[0][0] + ": " + daily_range(1), days)]
    condition, symbol = current_condition(current)
    value = current.get("temperature_2m")
    cards[0].update(condition=condition, symbol=symbol, degrees=f"{value:.0f}°" if value is not None else "—")
    return dict(place=place, updated=current["time"], timezone=data["timezone"], projects=cards)
