"""Public evidence for Ava's Cincinnati Bengals board."""
import asyncio
from datetime import datetime, timezone

import httpx
from news_search import recent_news

TEAM = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/cin"
STANDINGS = "https://site.api.espn.com/apis/v2/sports/football/nfl/standings?level=3"
FORECAST = "https://api.weather.gov/gridpoints/ILN/35,38/forecast"


async def load_topics():
    async with httpx.AsyncClient(timeout=8, headers={"User-Agent":"Ava-Workbench/1.0"}) as client:
        async def get(url):
            response = await client.get(url)
            response.raise_for_status()
            return response.json()

        async def standings():
            data = await get(STANDINGS)
            division = next(g for c in data["children"] for g in c["children"] if g["name"]=="AFC North")
            rows = []
            for entry in division["standings"]["entries"]:
                stats = {s["name"]:s["displayValue"] for s in entry["stats"]}
                rows.append([entry["team"]["displayName"], stats["overall"] + " overall · " + stats["divisionRecord"] + " division"])
            return next(r[1].split(" ·")[0] for r in rows if r[0]=="Cincinnati Bengals"), rows

        async def roster():
            data = await get(TEAM+"/roster")
            rows = [[a["fullName"],a["position"]["abbreviation"]+" · "+group["position"],str(a["id"])]
                    for group in data["athletes"] for a in group["items"]]
            return f"{len(rows)} players listed", rows

        async def stadium():
            venue = (await get(TEAM))["team"]["franchise"]["venue"]
            addr = venue["address"]
            return venue["fullName"], [["Home field",venue["fullName"]],["Location",addr["city"]+", "+addr["state"]+" "+addr["zipCode"]],["Playing surface","Grass" if venue["grass"] else "Artificial turf"]]

        async def weather():
            periods = (await get(FORECAST))["properties"]["periods"][:6]
            rows = [[p["name"],f'{p["temperature"]}°{p["temperatureUnit"]} · {p["shortForecast"]} · Wind {p["windSpeed"]} {p["windDirection"]}'] for p in periods]
            return rows[0][0]+": "+rows[0][1].split(" · Wind")[0], rows

        async def news():
            stories = await asyncio.to_thread(recent_news,"Cincinnati local news Ohio")
            return stories[0][0], [[s[1],s[0],s[3]] for s in stories]

        specs = [
            ("Standings","ESPN · AFC North","https://www.espn.com/nfl/standings",standings),
            ("Roster","ESPN","https://www.espn.com/nfl/team/roster/_/name/cin",roster),
            ("Stadium","ESPN","https://www.bengals.com/stadium/",stadium),
            ("Cincinnati weather","National Weather Service","https://forecast.weather.gov/MapClick.php?lat=39.095&lon=-84.516",weather),
            ("Local news","Cincinnati coverage","",news),
        ]
        async def topic(name,source,url,fetch):
            try:
                preview, rows = await fetch()
                if not rows: raise ValueError()
            except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, RuntimeError):
                preview, rows = "Update unavailable", [["Source unavailable","Ask for the latest again to refresh."]]
            return dict(name=name,preview=preview,source=source,url=url,items=rows)
        return await asyncio.gather(*(topic(*spec) for spec in specs))

async def load_player(row):
    name, position, athlete_id = row
    profile = dict(name=name, source="ESPN", url=f"https://www.espn.com/nfl/player/_/id/{athlete_id}",
                   photo=f"https://a.espncdn.com/i/headshots/nfl/players/full/{athlete_id}.png",
                   items=[["Roster",position]])
    endpoint = f"https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/{athlete_id}/overview"
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.get(endpoint)
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError):
        data = {}
    stats = data.get("statistics") or {}
    season = next((s for s in stats.get("splits",[]) if s.get("displayName")=="Regular Season"),{})
    values = list(zip(stats.get("displayNames",[]),season.get("stats",[])))
    profile["items"].append([stats.get("displayName") or "Season stats",
                             " · ".join(f"{k}: {v}" for k,v in values) or "No regular-season stat line available from ESPN."])
    articles = sorted(data.get("news") or [], key=lambda n:n.get("published") or "", reverse=True)
    news = [[(n.get("published") or "")[:10]+" · ESPN",n["headline"],n["links"]["web"]["href"]]
            for n in articles if n.get("headline") and n.get("links",{}).get("web",{}).get("href")][:3]
    if not news:
        try:
            found = await asyncio.to_thread(recent_news, '"'+name+'" Cincinnati Bengals')
            news = [[s[1],s[0],s[3]] for s in found if name.casefold() in (s[0]+" "+s[2]).casefold()]
        except Exception:
            news = []
    profile["items"].extend(news or [["Latest news","No recent player story available."]])
    return profile
