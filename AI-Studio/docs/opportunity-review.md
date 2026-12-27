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

## Project briefing template

Each project uses the same briefing. Use its existing Cabinet folder, campaign and notebook. The checklist below describes the information to keep there. It is safe to start with tasks alone.

| Input | What belongs in the project | What Ava can report |
| --- | --- | --- |
| Identity | A distinctive Cabinet folder title and a recognizable name for each campaign | Which project and campaign the answer covers |
| Work | Open tasks in priority order, saved steps with target dates, saved drafts and ready assets | First open task in a notebook, plan progress, earliest unfinished step and saved content counts |
| Results | A tracked link and at least two dated readings of the same measure on that link | A comparison for the most recently measured comparable link. Responses take precedence over clicks, then views |
| Search, when relevant | An approved site, consistent market and reviewed search groups on Jupiter | Dated coverage, source disagreements, confirmed gains and losses, one suggested next check |
| Decision | A proposed change, responsible person, success measure and review date recorded in a task or plan | A next action to review with the owner. The briefing itself cannot execute that action |

For a shop, track comparable listing or campaign responses. For a video channel, use the same video and metric on both dates. For a utility site, use the same page and measurement period. Keep the interpretation platform-specific. A view is not an order, and a search estimate does not count people. These examples use saved measurements. New integrations require their own approved data sources.

**Verify a new project.** From Overview ask “How is [folder name] doing?” by voice and keyboard. Confirm the folder and selected campaign. Compare any highlighted changes with the underlying dated evidence. An empty project should show an empty notebook. A missing feed should leave work visible. If names overlap, verify the chooser before any campaign data loads. Use “Read that back”, then return to the project. Record a decision only after review.

## Day overview across projects

Each authorized Cabinet folder is one numbered project. All its saved campaigns and notebook tasks contribute to priority. A folder can start with tasks alone. Add another folder through the existing owner provisioning workflow. Unlinked drives, accounts and unprovisioned projects are outside the overview.

1. **Time window.** Use yesterday at 6 PM through today at 8 AM in America/Chicago, ending early at the current time during the night. Include the start, exclude the 8 AM boundary. Compare local wall times so daylight saving transitions do not shift the cutoff.
2. **Evidence.** Use creation times and the latest server-stamped save per item or campaign. Keep note bodies, links, editor instructions and drafts inside the project. A rank refresh appears only when Jupiter saved a complete, validated batch in that window. The change compares the two dated positions, which may be a week apart. An attempted check, a date without a time, a deadline and a first reading cannot establish overnight movement. Multiple edits to a record collapse into its latest save. This view is not a historical audit log.
3. **Order.** First handle overdue unfinished plan steps and content, oldest deadline first. Next handle today's targets, confirmed fresh search declines, and recent declining link metrics. Then consider work ready for review, measured search opportunities, open tasks, other fresh evidence, upcoming deadlines and drafts. Stale or conflicting observations call for verification. Equal priorities use stable project names and folder IDs. This is a suggested order, with no automatic execution.
4. **Handling missing data.** Show a warning for an unavailable notebook, campaign list or linked report. Other folders stay available. Refresh reads the saved records again. A selected campaign is rechecked in its folder before opening. Changed revisions cannot carry forward an obsolete recommendation. A signed-out session clears the view.
5. **Verification.** Use the day tests with a synthetic folder that sorts first by name, a second with an overdue step and an overnight task, and a separate same-day target. Verify the priority and date cutoffs, return from the selected item, test keyboard and local voice, and check that no draft, email, publication, file scan or paid lookup occurs.

## Weekly movement

For each new project, choose one platform, audience, location, device, metric and success measure. Record who authorized the checks, their limit and the review interval. Keep the site's identity, reviewed terms, snapshots and permissions in that project's private record. Reuse the following settings only after reviewing each group. An example for two approved groups follows.

```json
{
  "refreshOrganic": true,
  "refreshOpportunities": true,
  "backgroundRanks": true
}
```

1. Add these flags beside `organic` and `opportunityReview` in Jupiter's private `search-projects.json` entry for the approved Drive root. Leave unused groups off. Match the organic snapshot to the reviewed matches exactly. Keep opportunity phrases unique and separate from the tracked group. The provider list changes only through a reviewed mapping change.
2. Plan the shared allowance before enrolling. Twenty tracked phrases and ten opportunities with two wordings use up to 40 free searches a week. Five runs can consume 200 searches. Every project draws from the same allowance. The adapter verifies the free plan before each group, serializes collection and protects the last 50 searches. A later group may have to wait for renewal.
3. Verify that the existing connector is running under the Windows account that owns the data. Check the protected `rank-status.dpapi` receipt for a recent check, expected group counts, snapshot days and due dates. Verify the same dates in **Show keyword movement**. Opening several tabs must not schedule extra lookups. A startup check with fresh data should consume no searches.
4. At the next comparison, verify a sample against both dated results. Moving from 7 to 4 is a gain of three positions. Moving from 4 to outside eight has an unknown size. Two sources on the same day establish agreement or a conflict. Only two dated numeric observations of the same wording, provider, site, market and device support a change. Monthly estimates keep the date of the original volume study.
5. Review declines, source conflicts and opportunities close to a useful threshold. Record the page, one proposed change, its owner and the outcome to measure. Obtain approval before publishing. For platforms without an adapter, follow the same review using the platform's own measures. Keep the refresh flags off.

**Recovery.** Preserve the previous private mapping before edits. Keep `rank-budget.dpapi` and the encrypted snapshots in place between releases. If a group pauses, check the free allowance, project approval, scope and provider availability. A failed group retains the last complete result. Disable `backgroundRanks` to return to checks on use. Turn off the two refresh flags to pause all requests. See [Jupiter setup](../README.md#keyword-research) for timing and rollback.
