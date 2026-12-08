# Public search and travel research

The paired-owner world research route accepts a short public search topic and a category. Flights, hotels, vacation rentals, public transit, local businesses and products use the explicit DuckDuckGo text backend. Government results require an HTTPS .gov hostname. News reuses the existing dated news and cache workflow. Result URLs are discovery links. Dates and party size can narrow searches, but prices, fees, live inventory and status require supplier confirmation. Failed searches include a manual DuckDuckGo link and unavailable status.

Verified the upstream method signature and attribution fields on December 7, 2026. Two fixture tests passed. A live Cincinnati hotel search returned unavailable on Jupiter; no live quote was obtained. No travel, Geoapify, TomTom or OpenWeather credential names matched in DOT/.env. No account or subscription is necessary for this search adapter. Supplier availability adapters remain proposed pending authorized access. [DDGS documentation](https://github.com/deedy5/ddgs)

Use only public topics. Avoid precise home addresses, private messages, credentials and passenger details. The returned snippets are untrusted. This adapter makes no reservations, purchases or provider-page requests. Availability of automated search varies and no provider SLA has been established.

## GDELT structured headlines

news.coverage queries the GDELT DOC article list for the past week and returns original publisher links, titles, language and index timestamps. Publisher and event dates remain unknown unless separately verified. The adapter uses a five-minute cache policy, requests 12 results, excludes unsafe schemes and removes repeated URLs. The fixture test passed. The December 7 live Wisconsin lookup timed out during TLS setup, so live availability from Jupiter remains unverified. Use the existing dated news lookup when GDELT is unavailable. [GDELT DOC documentation](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/)
