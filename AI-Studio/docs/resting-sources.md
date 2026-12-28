# Resting Displays source inventory

Studio source review, December 28, 2026. All 35 cards are selectable. Eight render built-in content, three hold session data, two can fetch an outlook, eleven open other tools and eleven lack a connected feed. A working code path does not establish a current account grant, a successful live read or a deployed release.

The first column matches `resting-layout.js` exactly. Desktop behavior comes from `resting-desktop.js` in `render`, `clickCard`, `actions` and `scratch`. Paths are relative to `AI-Studio/`. Next steps are proposals.

**Projection** describes suitable content for an unattended screen. Keep private details on the laptop by default. A deliberate share through `screens.js` and `screen-content.js` is a separate action. Samsung Home uses the passive renderer in `screen-view.js` and the eligibility checks in `screen-receiver.js`. Layout changes never grant provider access. Leave an occupied TV alone.

## Built-in and session cards

| ID and card | What works today | Practical next step | Projection |
| --- | --- | --- | --- |
| `clock` Clock | Central time from the device clock | Reuse `screen-view.js` time and ticker | Public clock |
| `calendar` Calendar | Month grid. Selecting it asks for today's events | Keep the grid independent of the account read below | Dates only |
| `travel` Travel | Los Angeles and New York times | Reuse the time zone formatters for chosen cities | Clocks only |
| `activity` Activity | Percentage of the day elapsed in Central time | Personal activity would need a separate source | Day progress only |
| `gallery` Image Gallery | Three built-in landscapes | `bridge/jupiter.py` lookup lists image names only. Select approved images before adding previews | Built-in prints only |
| `slides` Slides | The same prints with prompts and manual advance | Start with an owner-selected deck and check display rights | Built-in material only |
| `scripture` Daily Scripture | Rotating reference and theme. Opens Bible Study | Reuse the selected study in `cabinet-rooms.js` for a private reading | Reference and theme only |
| `journal` Logs / Journal | Daily prompt. Opens the same scratchpad as Notes | Offer explicit save to a selected Cabinet notebook | Prompt only |
| `notes` Notes | Session scratchpad | Reuse note creation and revision checks in `api/_lib/cabinet.js` on explicit save | Private |
| `tasks` Tasks | Session checklist with completion and removal | Read open tasks from a chosen Cabinet folder. Keep edits explicit | Private |
| `reminders` Reminders | Separate session checklist. No alerts | A scheduled alert needs a due time, time zone, delivery choice and approval | Private |

The browser saves card choices, positions and visibility. Reloading, closing the app or signing out clears the scratchpad and both lists.

## Existing reads and shortcuts

| ID and card | What works today | Practical next step | Projection |
| --- | --- | --- | --- |
| `weather` Weather | On-demand National Weather Service forecast | Reuse `api/_lib/day-context.js` with the configured city and coarse center. Show issue time | Approved city forecast only |
| `news` RSS / Local News | First local Google News RSS headline on request | Reuse the dated local stories in the same response. Label missing or stale results | Approved public headlines only |
| `events` Events | Opens today's Google Calendar read | Use selected-profile results from `jupiter.js` and `bridge/jupiter.py` lookup. Up to ten events | Private |
| `email` Email | Opens unread mail | Reuse `mail-center.js` and `api/_lib/inbox.js` after an explicit request. A page count can be partial | Private |
| `contacts` Contacts | Opens saved Workspace contacts | Reuse `bridge/jupiter.py` contact_page with its existing account checks | Private |
| `notifications` Notifications | Opens the day overview | Reuse due items and recent changes from `day-overview.js`. No push delivery | Private |
| `finance` Finance | Opens the income overview | Reuse recorded gross receipts and costs in `opportunity-desk.js`. Bank balances and net income need separate evidence | Private |
| `leads` Leads | Opens the income overview | Reuse `api/_lib/day.js` opportunity-leads. Up to four cached Upwork listings. Verify availability | Private |
| `upwork` Upwork Overview | Opens the matching Cabinet folder if present | Show the same listing cache with check time. Proposals and earnings need account evidence | Private |
| `etsy` Etsy Scanner | Opens the matching Cabinet folder if present | Import a dated Etsy-specific keyword report. The trends in `radar-data.js` cannot establish Etsy search volume | Private |
| `keywords` Keyword Tracker | Opens the project chooser | Use saved terms from `api/_lib/campaigns.js` and dated Search Console results for that project | Private |
| `rankings` SERP Rankings | Opens the project chooser | Reuse validated organic snapshots from `api/_lib/seo.js`. Label market, date, depth and source separately from average position | Private |
| `content` Content Calendar | Opens the project chooser | Use asset dates and planned, draft or ready states from `campaign.js`. Require a publication receipt to mark published | Private |

Weather and news share the signed-in `day-context` action in `api/workspace.js`. `cabinet.js` can supply the same results. The desktop reuses them for up to 15 minutes. Folder shortcuts depend on a matching folder and current access.

## Cards without a connected feed

| ID and card | What works today | Practical next step | Projection |
| --- | --- | --- | --- |
| `latest` Latest Post | Publishing source missing | Choose one publication and its public feed. Verify permalink and publication time | Approved public title only |
| `video` Video | Library missing | `bridge/jupiter.py` lookup returns recent upload names and dates. Verify channel, public status and playback rights separately | No autoplay |
| `youtube` YouTube Analytics | Analytics feed missing | Reuse `campaign-videos` in `api/_lib/campaigns.js` for linked public video views and comment counts. Retention needs authorized Analytics access | Private |
| `comments` Latest Comments | Comment feed missing | Counts lack text and dates. Choose a channel, verify read scope and filter untrusted text | Private |
| `traffic` Website Traffic | Analytics feed missing | `bridge/search_console.py` provides search clicks and impressions for tracked terms. Sitewide sessions require a verified analytics property | Private |
| `maps` Maps | Map source missing | Start with a selected public map and permitted attribution. Avoid automatic device location | Public map only |
| `train` Train Tracker | Rail feed missing | Choose an operator, route and station. Distinguish published schedules from timestamped real-time arrivals | Public route only |
| `stocks` Stock Ticker | Market feed missing | Verify symbols, exchange, display terms, quote time and delay before enabling a feed | Approved symbols only |
| `recipes` Recipes | Collection missing | Start with an owner-selected Cabinet note or approved recipe collection | Selected recipe only |
| `subs` Subscription Monitors | Renewal list missing | Start with confirmed provider, amount, renewal date and currency in a private record. No automatic billing changes | Private |
| `camera` Security Cam | Camera off | Verify ownership, viewing permission and authenticated local access before any preview | Keep off |

## Suggested order

1. **Reuse available reads.** Start with dated outlook cards, selected-project deadlines and saved rank checks. Keep check times, empty results, stale data and unavailable sources distinct. Use the same action for voice and text.
2. **Add private summaries on request.** Start with Cabinet tasks, lead freshness, recorded receipts and linked video counts. Keep drafts temporary unless the owner chooses a save destination. Avoid an extra provider request when a recent result exists.
3. **Pilot one new source at a time.** Begin with a public publication feed or transit timetable. Verify the account, permitted fields, refresh interval, display rights and any cost before enabling new provider access. Leave camera and financial integrations off until separately approved.

For offline regression checks, use `tests/test_resting_cards.py`, `tests/test_resting_desktop.py` and `tests/test_resting_tablet.py`. Verify no provider reads on layout changes, no private data in passive displays and immediate handoff when shared work arrives.

## Optional database preparation

[The migration](../database/ai-studio-resting.sql) is a local design. It does not enable a provider, publish a card or change a live database. Before a future deployment, verify the Cabinet tables and the same confirmed owner used by the Cabinet migration. In a reviewed database transaction set the local `app.studio_owner` from that account and apply the file. Check both owner policies and grants before committing. Roll back the transaction on any mismatch.

A trusted server would select an exact folder override, including a disabled one, before a general source. A refresh would write one approved plain summary with matching check times and an expiry of at most 24 hours. An unavailable, disabled or stale source has no current reading. A client has no write grant. Keep credentials, source documents and private conversations out of these rows. Reading a summary never authorizes projecting it. A new feed needs an approved account, display audience, freshness limit and safe public fields.

Use `node tests/test_resting_schema.js` for the catalog contract. With an isolated copy of `@electric-sql/pglite` 0.3.14 on the Node module path, run `node tests/verify_resting_postgres.cjs` for the in-memory PostgreSQL checks. They exercise the Cabinet schema, reapplication, owner access, expiry and failures with synthetic accounts. No Supabase endpoint is used.
