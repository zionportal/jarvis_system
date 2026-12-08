# World information credential checklist

The active DOT environment and separate Accounts registry were checked for provider-specific names on 2026-12-07. No unambiguous Tier 2 or Tier 3 provider credential appeared in the active DOT file. Accounts includes generic my_weather and MAPS_API_KEY names. Their provider, usable scope, entitlement and billing status are unverified. DOT also has a SerpApi setting used for keyword tracking. None of these keys were copied, displayed or tested against guessed providers.

## Optional configuration template

The following names are proposed local configuration slots for future adapters. Leave them unset until a named integration, permitted scope, rate limit and zero-cost entitlement have been verified. These lines are documentation and do not enable the adapter.

```dotenv
OPENROUTESERVICE_API_KEY=
TOMTOM_API_KEY=
GEOAPIFY_API_KEY=
ALPHAVANTAGE_API_KEY=
COINGECKO_API_KEY=
FRED_API_KEY=
TMDB_ACCESS_TOKEN=
RAWG_API_KEY=
USDA_FDC_API_KEY=
EIA_API_KEY=
SAM_GOV_API_KEY=
OPENTRIPMAP_API_KEY=
NASA_API_KEY=
NVD_API_KEY=
OPENALEX_API_KEY=
```

## Restricted and partner access

Travelpayouts, Amadeus, Duffel, OpenSky Network, Booking.com, Expedia, Airbnb and Vrbo remain unconfigured. Generic travel inventory, real estate listings and shopping platforms require a specific supplier and permitted use before choosing a credential format. Research links remain available through search. Airport status data, airfare and booking inventory represent different capabilities.

For each proposed registration record the owner, provider, approved scopes, geographic coverage, production versus sandbox, cost ceiling, refresh schedule, attribution and an independent acceptance check. Keep values in the protected runtime environment. Do not place keys in source or output. The absence of a configured key does not establish that every endpoint requires one.
