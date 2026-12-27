# Campaign opportunity review

Use one copy per project, market, platform and review period. Keep filled copies in the private project folder. Record the owner, intended audience, offer, conversion event, time budget and approved spending limit. Do not publish client or account details in this repository.

## Decision sheet

| Question | What to record |
| --- | --- |
| What are we testing? | Exact query or audience need, intent, offer, destination and group of related searches |
| How much demand is there? | Measure, unit, source, location, period, collection date and any grouping or suppression |
| How visible are we? | Platform and surface, date, device, observed position and checked depth or another native measure |
| What appeared? | Actual result link, intended link, leading alternatives and one verifiable difference |
| What would we change? | One hypothesis, material to reuse, approximate effort, dependency and required approval |
| How will we tell? | Baseline, target, comparison group, owner, review date, result and next decision |

Use **unknown** for missing data. Keep a provider-reported zero intact. An estimate can represent several close variants. Do not add overlapping estimates. Count each landing page once when planning work. Searches, impressions, people, visits and qualified responses answer different questions.

## Choose the right evidence

| Project | Demand and visibility | Success measure |
| --- | --- | --- |
| Local service | City search estimates, organic positions and actual URLs. Keep Maps and Search Console separate. | Qualified calls, bookings and accepted leads |
| Shop or marketplace | Product searches on the selling platform, competing listings and relevant visits | Orders per visit and contribution per order |
| Video or livestream | Platform search traffic, impressions, watch time and retention against comparable uploads | Returning viewers and attributable responses |
| Utility or lead generation | Repeated problems, competing solutions and qualified traffic | Successful uses, qualified leads and service cost |

## Decide what goes first

1. **Verify** weak or conflicting signals. For local search, check the service phrase with and without a city name while keeping the same geographic target. Keep the two results separate.
2. **Test** one change where demand, a relevant audience and a measurable gap coincide. Estimate cost and effort. A close ranking alone is a reason to investigate.
3. **Protect** strong results. Reuse an existing page before planning another one. Compare qualified responses as well as visibility.
4. **Hold** duplicates and poor fits. Note which new evidence would change the decision.

For a follow-up, use the same platform, region, device, result type and reporting period. Record changes and competing explanations. Stay within approved search allowances. Obtain approval for publication, expense or external changes. A project note alone does not grant approval.

## AI Studio local search format

The first live adapter covers Google desktop organic search in US cities. Other project types use the decision sheet above with their own platform measurements. No marketplace, video or lead data is inferred from Google.

After an authorized check, put the following optional object under `opportunityReview` in the **existing private** Jupiter search project. Use the actual reviewed market and site. This fictional example shows the field names.

```json
{
  "source": "serpapi",
  "site": "https://example.org/",
  "market": "River City,Georgia,United States",
  "device": "desktop",
  "day": "2026-01-15",
  "volume": {
    "source": "google-ads",
    "provider": "keyword-planner",
    "market": "River City,Georgia,United States",
    "checkedAt": "2026-01-15",
    "months": 12
  },
  "rows": [
    {
      "term": "Coastal trail access in River City, GA",
      "position": 4,
      "depth": 9,
      "top": ["guide.org", "trail.org", "river.org", "example.org", "shore.org"],
      "url": "https://example.org/access/",
      "monthly": 0,
      "local": {
        "term": "Coastal trail access",
        "position": null,
        "depth": 8,
        "top": ["guide.org", "trail.org", "river.org", "forest.org", "shore.org"],
        "url": "",
        "monthly": 10
      }
    }
  ]
}
```

- Record one complete dated snapshot for up to ten unique opportunities. Check the provider timestamp and location, the first five organic hosts, the first owned result and the full page depth. Exclude ads and Maps. When absent, use `position: null` and an empty URL. Preserve any additional evidence privately.
- The optional `local` object records a separate lookup with the city suffix removed. Keep the same geographic target and date. Omit the object if the second query was never checked. Do not transfer a rank, page or count between wordings. The highlighted wording drives the recommendation. Tracking from a review proposes the original discovery phrase and includes both measurements in the note.
- The volume field records the trailing 12-month average from Google Ads. Supported providers are `keyword-planner` and `itseo`. Supply an integer for each reported number, including zero. Use `null` for unavailable measurements. Omit the volume object if no measurements exist.
- Verify the project, city, approved keywords, URL and dates. Keep the weekly comparison and Search Console lists unchanged. Preserve a protected rollback copy. Confirm the matching campaign shows the correct position, URL, month unit and date. Confirm a nonmatching campaign exposes none of the review.
- Open **Show keyword priorities** by voice or text. Choose an opportunity and ask **Where do we rank?** or **What is the search volume?**. A tracker save is a separate action. No search runs from the review itself.
