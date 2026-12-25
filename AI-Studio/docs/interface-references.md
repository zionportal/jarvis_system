# AVA interface field guide

**Start with one question and its sources.** Keep a searchable list on the left and the selected item on the right. The strongest combination for a future evidence board is the linked selection from 33, source relationships from 35 and the document controls from 21. For Audio, borrow the editing hierarchy from 37 and the legible progress states from 30.

This guide combines the separate Terra 6.1 Medium design review with a browser review on December 25, 2026. All 37 links below had visible previews, screenshots or frames. For 06 only the public stills and scene description were available. The middle column records what was visible. The right column proposes how AVA could use it. These are design references. No third-party components or assets were installed.

## One workspace across three displays

| Surface | Contents when requested | Focus behavior |
| --- | --- | --- |
| Laptop · primary | One dock, circular microphone with an accessible name, text input and a compact activity list | Direct commands to the selected item. Keep sensitive previews and approvals here by default. |
| TV · above | Four readable source panels on the left, related tasks above a calendar on the right | Use the space for comparison. Expand the selected panel and leave its neighbors in place. |
| Tablet · right | Two stacked messages or source excerpts beside the contacts list | Tap a person to narrow the sources. Keep a visible way back to the previous selection. |

The laptop must work by itself. The extra displays and HoloHands are a future direction. Pair and explicitly select a destination before displaying private content elsewhere. Keep secondary screens free of duplicate docks, pins and microphone labels.

## An example to prototype

1. Say or type “Show the sources for this episode.” Open the index and group the relevant emails, files and audio excerpts by topic. Leave their positions stable.
2. Select an email. Show a readable excerpt and its sender. Keep neighboring results at the edge. Link each suggested task back to its source.
3. Choose “Show supporting material.” Highlight only the related items. Open a PDF at its cited page or jump to the relevant audio line. Return to the same zoom, selection and scroll position.
4. Choose “Use this in a story.” Preview the chosen excerpts, confirm what will be copied and open the scene editor. Choose a voice for each role. Keep the source unchanged.

## What to try first

- **Next prototype** — try a resizable Library split, single-selection feedback and scene navigation with synthetic scripts. Verify keyboard, voice, text and touch reach the same item. Keep the existing one-window Audio editor.
- **Next board experiment** — link a small searchable list to a board with fixed positions. Test opening a source, filtering, switching focus and returning without losing context before introducing spatial gestures.
- **Later** — add scheduling, service health or measurements only when the underlying data exists. Defer decorative orbits and multi-device routing until selection works on one screen.

Use dark glass, opaque high-contrast text and one restrained cyan focus rim. Give important state both a symbol and words. Let reduced-motion users keep still controls. Avoid continuously moving targets. Use the existing CSS, icons, audio controls and local data first. Keep chargeable generation, mail changes and external actions behind an explicit review.

## Reference index

Numbers follow the supplied link order. Entries are grouped by use.

### Reading and organizing sources

| Reference | Observed in the preview | Possible AVA adaptation |
| --- | --- | --- |
| [01 · Glass Card · Smit Prajapati](https://21st.dev/@Smit-Prajapati/components/glass-card) | A compact monochrome card layers light around a corner badge. | Use the corner for the medium, such as audio or PDF. Keep the title large and use the bright edge only for selection. |
| [02 · Glass Card · Eduardo Calvo](https://21st.dev/@educalvolpz/components/glass-card) | A second translucent rim separates a panel from its background. | Apply one thin cyan rim to the active AVA window. Keep the script surface dark and steady while the pointer moves. |
| [03 · Glassmorphism Folder Cards](https://21st.dev/@kedhareswer/components/glass-folder-cards) | Two offset folder edges frame a name, count and open control. | Collapse a group of related sources to a named folder with a count. Expand in place and preserve the surrounding layout. |
| [04 · Glass Blog Card](https://21st.dev/@moumensoliman/components/glass-blog-card-shadcnui) | A visual, two small tags, headline, short excerpt and author form a clear reading order. | Use title, source and an excerpt on the right of Library. Show cover art only when the project already has it. |
| [05 · Frosted Folder Lookbook](https://21st.dev/@kedhareswer/components/frosted-folder-lookbook) | A numbered cover, exposed pages and an open cue make a collection feel tangible. | Try a single cover when opening a research collection on the TV. Keep the laptop index compact and searchable. |
| [09 · Info Card](https://21st.dev/@maxim.bort.devel/components/info-card) | A narrow highlighted corner frames a picture, title and two lines of context. | Mark the selected source with one bright corner. Show its type, title and last change even when it has no image. |
| [11 · Folder Components](https://21st.dev/@urmauur/components/folder-components) | A short label sits on a small folder with a page showing above it. | Use a compact folder symbol in Library if collections are introduced. Keep the accessible text label and existing scroll position. |
| [12 · Resizable Table](https://21st.dev/@isaiahbjork/components/resizable-table) | Dividers separate aligned columns and long values truncate. | Try a keyboard-adjustable split between index and excerpt. Enforce readable minimums, provide reset and stack the two panes on phones. |
| [21 · PDF Viewer](https://21st.dev/@extend-hq/components/pdf-viewer) | A small toolbar keeps page position, zoom and search together above the document. | Open a document at the cited page next to the board. Keep the page and selection when returning to the source list. |
| [24 · Tags Selector](https://21st.dev/@ln-dev7/components/tags-selector) | A search field sits above a short group of selectable labels. | Add removable topic or voice filters when the library grows. Support keyboard removal, Clear filters and equivalent spoken phrases. |
| [32 · 3D Folder](https://21st.dev/@jatin-yadav05/components/3d-folder) | A folder silhouette sits above a project name, item count and hover cue. | Use depth as a cue that a group can expand. Allow click, tap, Enter and voice to open it without hover. |
| [33 · Airtasker · task map](https://21st.dev/api/flows/file/airtasker/screens/01a0f36bc9ac817c.t.webp) | A filtered result list and a larger map share the same area beneath search controls. | Keep a searchable source index alongside the evidence board. Selecting either a row or a board item should highlight both. |
| [35 · Notebook · How it works](https://21st.dev/community/sites/notebook.google?section=03-section) | Different source types feed a single output through converging paths. | Select a claim to reveal only its supporting emails, pages and timestamps. Hide paths by default and let each citation open its source. |

### Audio, focus and motion

| Reference | Observed in the preview | Possible AVA adaptation |
| --- | --- | --- |
| [07 · Waitlist Hero](https://21st.dev/@minhxthanh/components/waitlist-hero) | The center holds one field and action while edge icons fade. | Keep the empty desktop quiet. Let the central microphone and a nearby typing option carry the interaction. |
| [17 · Orbiting Carousel](https://21st.dev/@olovajs/components/orbiting-carousel-with-animated-icons) | One contact card has previous and next controls. Other portraits sit at the edges. | Offer related people around a selected thread on request. Keep the contact list available and stop movement when a person is selected. |
| [18 · Avara Orbit Carousel](https://21st.dev/@algorizetech/components/avara-orbit-carousel) | The facing item is legible. Foreshortened neighbors suggest what comes next. | Use shallow offset edges for neighboring emails. Wheel, arrow, swipe, voice and text should all select the same next message. |
| [19 · Orbiting Circles](https://21st.dev/@abushaidislam7/components/orbiting-circles) | Two thin rings separate groups of service icons around a center. | Experiment with still rings for direct and secondary sources only on request. Label the groups and keep the microphone unobstructed. |
| [29 · Orbiting Skills](https://21st.dev/@olovajs/components/orbiting-skills) | A central symbol and two tinted rings divide surrounding icons. | If spatial controls prove useful, group actions by what they affect. Provide the same labeled actions in a stationary menu. |
| [30 · Order Tracking](https://21st.dev/@javierdev0/components/order-tracking) | A vertical trail distinguishes completed, current and pending steps with timestamps. | For long jobs, show the real stage and current line, then WAV ready or retry. Never equate a completed render with a downloaded file. |
| [31 · Radar Effect](https://21st.dev/@manuarora700/components/radar-effect) | A radial sweep crosses faint arcs and a small group of icons. | Tie a single pulse to a real listening or search state. Stop immediately on cancel. Show a steady outline for reduced motion. |
| [37 · CleanShot · Video Editor](https://21st.dev/community/sites/cleanshot.com?section=06-section) | One preview sits above transport controls, a playhead and a strip of clips. | Keep one transport across audio modes. Place scene boundaries on the same time scale as the waveform and let users seek from the script. |

### Email, time and tasks

| Reference | Observed in the preview | Possible AVA adaptation |
| --- | --- | --- |
| [06 · Instantly · Auto Pilot 04](https://21st.dev/community/videos/instantly-auto-pilot/04) | The four public frames show stacked call rows beside an active task label. Playback requires sign-in. | Use a short stack of upcoming calls in Activity. Keep times aligned, avoid reordering a focused row and offer a still version. |
| [08 · Trello Kanban Board](https://21st.dev/@koustubhayadiyala36/components/trello-kanban-board) | Column headings include counts and each card has a short title. | For email follow-ups, try three columns for To do, Waiting and Done. Include a keyboard or voice move command. |
| [10 · Live Notification Feed](https://21st.dev/@dhxwhy/components/live-notification-feed) | A common frame holds source icons, time, a count and different row details. | Use a laptop activity list for renders and requested alerts. Collapse duplicates. Keep private mail excerpts hidden until requested. |
| [20 · Kanban Board](https://21st.dev/@uvain/components/kanban-board) | Richer cards add owner, due date, category and priority to the title. | Expand one task to show due time, owner and source email. Prefer the compact layout from 08 for the overview. |
| [22 · Alert Toast](https://21st.dev/@lavikatiyar/components/alert-toast) | An icon, a short outcome, a detail line and a close control form a compact message. | Announce routine saves once through a status region. Keep errors that need intervention next to the failed control. |
| [23 · Alert · light](https://21st.dev/@sean0205/components/alert-1/light) | A row combines a status icon, text, tint and dismiss action. | Use a persistent inline warning if Jupiter is offline. Offer retry and keep the written script. Never auto-switch to paid speech. |
| [25 · Apple Calendar Picker](https://21st.dev/@pulseawan/components/apple-calendar-picker) | Month navigation and a single highlighted day sit above a separate time field. | For date selection, show a full date and zone beside the time. Read back the intended event before any change. |
| [27 · Visualize Booking](https://21st.dev/@ln-dev7/components/visualize-booking) | Small counts sit inside day cells beside a pair of view controls. | Let a date open the day’s agenda while the source email remains selected. Use text for conflicts and keep the default read-only. |

### Setup, navigation and measurements

| Reference | Observed in the preview | Possible AVA adaptation |
| --- | --- | --- |
| [13 · Globe Analytics](https://21st.dev/@shuding/components/cobe-globe-analytics) | Small numeric labels sit on a dotted world globe. | Reserve this for genuinely geographic results with a list counterpart. Keep the ordinary evidence board on a flat plane. |
| [14 · System Monitor](https://21st.dev/@isaiahbjork/components/system-monitor) | Four small charts pair units and current readings with an exception badge. | Put Jupiter health in Settings. First show the age of the last verified connection. Add resource charts only if real readings exist. |
| [15 · Interactive Map](https://21st.dev/@lovesickfromthe6ix/components/interactive-map) | Search and zoom remain visible above outlined regions. | Let users pan and zoom groups of evidence. Offer Fit board, Back to selection, keyboard zoom and a searchable list. |
| [16 · Performance Benchmark Card](https://21st.dev/@kavikatiyar/components/performance-benchmark-card) | A main value sits beside a benchmark, a comparison list and a labeled range. | Compare elapsed render time per minute of finished audio under matching conditions. Omit estimates when there is no baseline. |
| [26 · Advanced Stats](https://21st.dev/@uilayout.contact/components/advanced-stats) | A period label and change figure sit over a compact trend line. | Show completed and interrupted renders for a chosen period only if a local history warrants it. Label missing data. |
| [28 · Line Charts 9](https://21st.dev/@sean0205/components/line-charts-9) | A headline value, range and period lead into a chart with highlighted points. | For a measured latency history, show seconds, date range and individual runs in a table. Keep sparklines out of the editor. |
| [34 · Melio · setup](https://21st.dev/api/flows/file/melio/screens/00f9bf86389df848.t.webp) | Progress and a checklist sit side by side. Each unfinished step has its own action. | Show account setup in Settings with the next unresolved permission. Distinguish configured, verified and reconnect required. |
| [36 · Onboarding Stages](https://21st.dev/@isaiahbjork/components/onboarding-stages) | A stage header groups checkmarked tasks with an explicit completion badge. | Offer an optional first-use sequence for choosing a voice, listening to a sample and exporting a WAV. Resume at the first incomplete step. |
