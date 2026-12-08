# Jarvis world information

Paired desktop and phone voice sessions can discover operation names and query formats through world_information. Ask a question in ordinary language. When the provider returns linked evidence, the worker publishes up to four citation pills on the existing desktop citation channel.

## Status and operating limits

Jupiter smoke-tested 20 of the 21 structured operations successfully on December 7, 2026. GDELT timed out. The news route falls back to the existing dated news lookup. A live DuckDuckGo hotel test returned unavailable. Hotel, flight, vacation rental and product search results are discovery links. Live inventory, total prices and booking require separate supplier verification. FAA lookup covers reported airport programs; an individual flight may have its own delay.

The existing forecast and radar board uses Open-Meteo and the National Weather Service. Deterministic math, dates, holidays and daylight still go through the native registry. Live search with Gemini and keyword tracking with SerpApi keep their existing uses.

New structured calls go to fixed HTTPS hosts, share a pooled client, refuse redirects, and bound response bytes and timeouts. FAA XML parsing disallows DTDs and external entities. The Brain's SQLite index stores cached result packets, retrieval time, daily usage and successful provider checks. Queries are hashed as cache keys. Freshly retrieved and cached packets carry separate labels. The local daily limit is 100 requests per host, with spacing, HTTP throttling cooldowns and a zero-spend policy. Search listing budgets count invocations of the underlying search workflow. Results should be attributed and observation or publication dates should be preserved when available.

Run the diagnostic from DOT/OS using Jupiter's voice Python environment.

```powershell
python world_info.py
python world_info.py weather.alerts Racine
python world_info.py finance.exchange "USD EUR"
python -m unittest discover -s tests -p "test_world*.py"
```

## Catalog

| Operation | Input and coverage | Documentation | Cache seconds |
|---|---|---|---|
| earth.earthquakes | Latest worldwide magnitude 4.5+ earthquakes; query hour, day or week | [earthquake.usgs.gov](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) | 60 |
| earth.events | NASA worldwide open natural events in the past 30 days. Query wildfires, volcanoes, storms, floods or all. | [eonet.gsfc.nasa.gov](https://eonet.gsfc.nasa.gov/docs/v3) | 900 |
| economy.indicator | Historical GDP in current USD, population, or annual inflation; example USA GDP. | [api.worldbank.org](https://datahelpdesk.worldbank.org/knowledgebase/articles/898581-api-basic-call-structures) | 86400 |
| entertainment.artists | Search MusicBrainz artists by name for identity and country | [musicbrainz.org](https://musicbrainz.org/doc/MusicBrainz_API) | 86400 |
| entertainment.television | Find TV series by name, status and premiere date | [api.tvmaze.com](https://www.tvmaze.com/api) | 3600 |
| finance.exchange | Dated currency exchange reference rate; query USD EUR | [api.frankfurter.dev](https://frankfurter.dev/) | 3600 |
| geo.city | Public city coordinates and time zone; personal noncommercial requests only. Use a city name. | [geocoding-api.open-meteo.com](https://open-meteo.com/en/docs/geocoding-api) | 86400 |
| government.notices | Recent US Federal Register documents matching a public topic. | [www.federalregister.gov](https://www.federalregister.gov/developers/documentation/api/v1) | 900 |
| household.barcode | Identify packaged food by UPC or EAN barcode | [world.openfoodfacts.org](https://openfoodfacts.github.io/openfoodfacts-server/api/) | 86400 |
| news.coverage | Recent worldwide news headlines about a public topic; past week. | [api.gdeltproject.org](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/) | 300 |
| reference.books | Search books by title for authors and first publication year | [openlibrary.org](https://openlibrary.org/dev/docs/api/search) | 86400 |
| reference.definition | Find the meaning and part of speech of an English word | [api.dictionaryapi.dev](https://dictionaryapi.dev/) | 86400 |
| reference.entities | Search Wikidata public knowledge entities, people, places and concepts | [www.wikidata.org](https://www.wikidata.org/wiki/Wikidata:Data_access) | 86400 |
| research.papers | Search research publication metadata by topic or title | [api.crossref.org](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) | 3600 |
| software.package | Public Python package release and known security fixes. Supply name and optional version. | [pypi.org](https://docs.pypi.org/api/json/) | 900 |
| space.imagery | Search NASA image catalog records by mission or topic | [images-api.nasa.gov](https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf) | 86400 |
| space.launches | Next scheduled rocket launches; pass next or a phrase such as SpaceX | [ll.thespacedevs.com](https://thespacedevs.com/llapi) | 3600 |
| travel.airport_delays | FAA US airport delays, closures and ground programs for a three-letter airport code; airport-level status | [nasstatus.faa.gov](https://nasstatus.faa.gov/) | 120 |
| travel.airport_weather | Official aviation weather observation and flight category for a four-letter ICAO airport code. No airline delay or flight status. | [aviationweather.gov](https://aviationweather.gov/data/api/) | 300 |
| weather.air_quality | Modeled air quality, US AQI, PM2.5, UV index for Racine, Cincinnati, Nashville or Charlotte. Personal noncommercial only. | [air-quality-api.open-meteo.com](https://open-meteo.com/en/docs/air-quality-api) | 1800 |
| weather.alerts | Official active weather warnings for Racine or a two-letter US state; up to ten | [api.weather.gov](https://www.weather.gov/documentation/services-web-api) | 60 |

## Gaps and account checklist

- [Credential checklist and blank configuration template](WorldCredentials.md). No accounts, purchases, reservations, or billing were enabled.
- [Environmental, geographic and FX source details](WorldEarth.md), [reference and media terms](WorldReference.md), and [search and travel verification](WorldSearch.md).
- Jupiter checks the NWS active alerts for the Racine city-center point every minute through the Windows task DOT Racine severe weather warnings while the owner is signed in. Actual warnings classified Severe or Extreme enter the shared notification queue. The idle widget shows the gold glow. The paired voice session announces a pending warning at a conversational pause and opens the local radar. Cancelled or expired pending warnings are removed.
- Next coverage gaps are verified travel inventory, transit timetables by agency, individual flight status, and region-specific commercial pricing. The remaining sources in the supplied brief are candidates for incremental integration.
- PyPI supplies release-specific advisory IDs and fixed versions when recorded. A response with no advisories is limited to PyPI's coverage. No code from packages is downloaded or executed.
