# AI Studio

**Continuing AI BOX?** Start with the [Jupiter handoff](docs/jupiter-handoff.md) to resume development on the tower. The [laptop guide](docs/laptop-handoff.md) covers operating the displays and reconnecting.

The existing AI Studio web app, packaged alongside—but separate from—the original desktop DOT application in this repository. The current production site is <https://jupiter-voice-studio.vercel.app/>.

Audio opens to Library, with **Narration | Podcast | Story** in the same window. The desktop also keeps the existing DOT conversation, Live voice, owner settings, inbox and calendar. Saved conversations stay in Supabase. The audio index is local to the browser.

## Project layout

- `index.html`, `style.css`, `os.css` and `hud.css` provide the desktop interface.
- `app.js` and `audio-studio.css` provide the shared Audio window. Include `audio-library.js`, `audio-scripts.js` and `audio-engine.js` before `app.js` on every deployment. `audio-scripts.js` defines the three editors, scene data, examples, text import and validation.
- [The dock and desk task log](docs/tasklog.md) keeps the design decisions and open questions together. `cabinet.js`, `cabinet.css`, `notebook.css` and `api/_lib/cabinet.js` implement the private folders.
- [Windows](electron/README.md), [Android](android/README.md) and [Roku](roku/README.md) each have their own build instructions. Installed clients run independently of the Git checkout.
- `cabinet-files.js`, `cabinet-files.css` and `bridge/cabinet_files.py` provide the project brief and file index.
- The [interface field guide](docs/interface-references.md) maps the 37 design references to AVA and separates proposed work from existing features.
- `api/`: Vercel serverless endpoints for Gemini and the owner workspace.
- `orb-states.png`: the original DOT orb artwork.
- `database/ai-studio-vibe-schema.example.sql`: a redacted reference template, not an automatic migration.
- `tests/`: isolated tests with simulated providers and microphone input.

The original `DOT/` directory remains the desktop application and is not modified by this folder.

## Existing deployment and configuration

The production app is an existing Vercel project deployed separately; adding this folder to GitHub does not itself connect GitHub to Vercel or deploy a new version. If a future deployment is connected to this repository, use `AI-Studio` as the project root and review the existing project's settings first. Do not create a second production project or replace the current deployment without an explicit decision.

The application reads the following server-side environment variables. `.env.example` lists their names only:

- `GEMINI_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`)
- `AI_STUDIO_OWNER_EMAIL`
- `AI_STUDIO_BRIDGE_KEY` for production Jupiter access with the existing Supabase publishable key
- `AI_STUDIO_HOME_TAG` for optional pre-pair display hints on the [home network](#screens)
- `SUPABASE_SECRET_KEY` from the existing server integration for the signed inbox sync only. Keep it off Jupiter and out of client scripts.

Keep actual values in an approved secret store, never in Git, client code or chat. The production project already has its own configuration. Studio expects an authenticated, confirmed Supabase user whose email matches the configured owner and whose trusted app metadata contains the `super_admin` role. The example SQL contains an owner placeholder: review the current database and its policies before using it, and never blindly apply it to an existing database.

The current email sign-in link redirects to the existing production URL in `api/workspace.js`. Moving the app to another hostname requires reviewing that redirect, the Supabase allowed redirect URLs, and the endpoint origin checks. Do not reuse this configuration unchanged for a different host.

## Ava personality and local time

Open **Settings → Personality** or say or type **“Ava, open personality settings.”** Write a rule of up to 500 characters, change **Call me** to a name or title, or leave it blank. The default is **sir**. **Use rule** pauses the rule without erasing it. The six style switches control warmth, humor, brevity, explanations, constructive challenges and next steps. The example responds to the switches locally. Choose **Save changes** to apply, including after a reset. “Ava, call me David” and “Turn on light humor” open a draft for review.

**Time-aware greeting** uses the signed-in device’s clock on Home and in an empty conversation. Morning starts at midnight, afternoon at noon and evening at 5 PM. It updates on the minute and when the app regains focus. Try “Good morning, Ava,” “What time is it?” or “What’s today’s date?” The quick microphone uses Jupiter’s local speech recognizer and can read the answer aloud with a local English voice. Typed requests stay quiet. Startup is silent.

Preferences are stored in this browser or desktop profile. Keep private information out of the rule. Simple greetings, date and time questions use local replies. Generated chat and new live sessions send the active preferences and device time zone to Gemini. With live Jupiter reads enabled the client and server omit the written rule. The time lookup returns only the device date, time, zone abbreviation and part of day. It grants no account access. To apply changes to an active live conversation, end it and start a new one.

Include `personality.js` and `personality.css` with the desktop. The authenticated workspace handler also uses `personality.js`. AI BOX connects to Gemini Live directly for optional live voice. The original DOT application has its own LiveKit integration.

## Resting Displays

The [Events and Calendar comparison](docs/general-screens/agenda.html) uses sample appointments and opens locally. See the [source inventory](docs/resting-sources.md) for all 35 cards and the optional, unprovisioned database design.

**Events on three screens.** From signed-in Home, say or type **Preview events** for the laptop only. Say **Close Events preview** to return. To test the full group, leave the desk clear and both remembered displays Ready. On Jupiter, use the installed connector’s Python with `-B tablet.py events-status`. Only when it reports `ready`, run `-B tablet.py preview-events` once. Monitor `events-status` and `review-context`. If the launch expires, check the current screen labels before retrying. Never replace an open project.

The five-minute sample uses three fixed appointments. A shows a bridge and the next appointment, B shows an agenda, C shows the bridge above two compact cards and D compares durations. When the group starts, all three displays use Jupiter’s start time to change every 24 seconds. Tap a letter to hold it on one device. Play rejoins the current rotation. Reduced motion starts paused. On Roku use **Up** or **Down** to step and **OK** to hold or resume. The labels above each card are its dimensions in that display’s layout.

**Local viewer.** From AI-Studio run `python -B bridge/review/viewer.py` with the existing Playwright environment. The viewer opens a local window. Choose **Check displays** for a new snapshot or A–D for an offline comparison. Use `--demo A` for an entirely offline session or `--tablet-only` when the TV is occupied. With an explicit test invitation, `--capture-tv` allows only the enrolled foreground AVA developer app during the fixed sample. Add `--snapshot <new-file.png>` outside the repository to save a single check. The viewer never opens an input, controls a remote or captures a desktop.

A display receipt confirms the app acknowledged a sample. A measured replay renders that sample using the reported viewport and compares its card rectangles with the device report. It cannot prove brightness, physical visibility, fonts or exact pixels. A Roku capture shows app output. Reports older than 28 seconds disappear from the current state. The viewer stores no private screen text and opens no network listener.

**Samsung Agenda comparison.** While other screens are in use, send the tablet sample only. From the installed connector folder check `tablet.py status` with the installed Python. When ready, a single `tablet.py show` with the UTF-8 JSON from `screen_pair.events_sample_v1()` on standard input and only its subtitle changed to `Sample data · Agenda sizes` shows three local variants for up to five minutes. The controls are Agenda right, Agenda left and Full width in landscape. They change to below and above in portrait. Tap any variant to hold and Play to resume the 24-second rotation. The next appointment and list use a two-to-one split in landscape. The labels measure each box in CSS pixels. No live events or shared A–D timing are used. The console deliberately reports no geometry for this separate sample. An acknowledgement establishes receipt only. A connected Home screen can stage the matched reader during an idle interval. Reopening Home is optional if an older receiver still shows plain text.

**Olympian and single-screen web.** Home keeps the workspace and dial until you request cards. Say or type **Show resting displays**. On first use the 12×6 desktop grid opens on **Everyday** with eight cards. **Briefing**, **Creator**, **Business**, **Travel** and **Personal** are independent layouts. The laptop dock and existing voice and text controls stay outside the grid. Choosing a project, opening Audio, viewing mail or switching to a shared work surface takes priority over Home. The minus button restores the large Ava dial.

- **Cards** searches the 35 names and the seven content sizes. Pick a card and an equal-size slot. If needed, the chooser names a different layout with room for it. The eighth shape is the reserved 1×4 toolbar. **Arrange** supports drag, arrow keys and selecting a card to replace it. **Done** finishes placement. **Cards → Reset** restores only the selected layout. Narrow web views reflow to a scrollable four-column list.
- From Home say or type **“Show resting displays,” “Hide resting displays,” “Show briefing layout,” “Show everyday layout,” “Move the clock to the top left,” “Replace tasks with reminders”** or **“Reset resting displays.”** These commands work on the current desktop. They never authorize a new screen or send a card to one.
- The clock, calendar, daily reading references, prompts, time zones, day progress and landscape illustrations work offline once the interface loads. The gallery and slides use three built-in prints. Notes and Journal share a scratchpad. The scratchpad, tasks and reminders last only for this signed-in session. They clear on reload, sign-out or exit. They do not schedule alerts. Only the layout, visibility and card choices persist in this browser.
- Weather and local news reuse the signed-in day overview. Select **Check weather** or **Check headlines** to load the existing source on demand. A recent result can be reused for 15 minutes. Events, Email and Contacts open existing tools on request. Keyword Tracker, SERP Rankings and Content Calendar open the project chooser. The Etsy, Upwork, Leads, Finance and Notifications cards lead into the relevant workspace or overview.
- **No source** marks unconnected feeds for Latest Post, Video, YouTube Analytics, Latest Comments, Maps, Recipes, Stock Ticker, Website Traffic, Subscription Monitors and Train Tracker. Security Cam shows **Camera off**. The [card inventory](docs/tasklog.md#resting-displays) lists sizes. The [offline sample](docs/general-screens/index.html) uses example values.

**Samsung Home.** A remembered Home connection first clears shared content. After a matching idle reply and at least 12 seconds with no content, the tablet shows a separate 10×6 public layout. It adapts to portrait. The tablet reads its own clock and built-in material and never loads desktop notes, inbox, login state or client files. Sharing takes over immediately. A clear receipt restarts the delay. Lock, disconnect or a lost connection removes the layout. A temporary pairing or the web viewer stays empty.

**Release.** The desk uses `resting-layout.js`, `resting-desktop.js` and `resting.css`. Samsung Home can refresh the matching `screen-view.js` and `screen-view.css` at idle. A full Home load also picks up the receiver shell that reports layout measurements. The Events review uses the signed Home API, the matching Jupiter connector and native Roku 1.0.11. The Android APK and Electron shell stay in place. The [TV example](docs/general-screens/index.html) remains an offline preview.

## Quiet updates

AI BOX on Windows and the tablet's External browser load the same hosted app. The next normal launch picks up the update logic. For subsequent releases, `studio-updates.js` reads a short deployment fingerprint from Studio responses and checks it again with a credential-free HEAD request. A visible, signed-in empty desk can refresh after 90 seconds of inactivity. A browser with no normal traffic checks after 15 quiet minutes. Idle updates wait through work, dialogs, media, unsaved scripts, recording, voice and display sessions. Returning to the same deployment does nothing. Site data and cookies stay in place.

Tablet **Home** reads the release fingerprint from existing Jupiter relay replies. A waiting tablet can reload the full page between sessions after two matching replies and a quiet minute with an empty, unfocused form. A remembered tablet can reconnect before that window. When it is connected, blank and idle for a quiet minute, it can refresh just the matching display script and stylesheet without disconnecting. It attempts this once per new release. A visible view, changing revision, touch or failed check cancels the switch. If an older tablet still shows the plain card, return to Ava Display’s two buttons and choose **Home** once. The Windows extended TV does not reload independently.

These releases cover the hosted application. Native Electron and Android package changes have separate installation and signing requirements. Keep the existing native installations. The [private Roku release procedure](roku/README.md#private-updates-on-jupiter) uses the approved TV, its local installer and the existing Jupiter process.

Keep `api/_lib/release.js` and `studio-updates.js` in the web deployment. The release signal uses the [Vercel deployment identifier](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_deployment_id) or deployment URL. It carries no target URL or device instructions. Missing metadata defers updates until the next normal load.

## Settings and sign-in

Use the gear in the dock for **Settings**. The owner can sign in with a password or an email link. The server checks the confirmed email and trusted role. It keeps the current browser session in Secure, HttpOnly, SameSite=Strict host cookies. The renewal cookie lasts up to 30 days from the last renewal, subject to Supabase session limits and revocation. After sign-in Studio verifies that the browser kept the session. On refresh or in another tab, Studio checks for an existing session. If a tab missed a login notification, Ava checks again before showing the sign-in form. Failure to load the conversation offers a retry without asking for a new password. Clearing site data or ending a private browsing session removes it.

The old app kept only a short-lived access grant. A valid old tab can migrate until that grant expires. Sign in once with this version to enable renewal. **Sign out** in Settings clears this browser's session and alerts other open Studio tabs on the same origin. Other devices keep their own sessions.

`session.js` removes email credentials from the URL fragment and serializes renewal across tabs where Web Locks are available. `api/_lib/session.js` checks the owner for every protected operation. Only a pre-dispatch 401 can trigger a single retry. Keep both files in the deployment and never cache workspace API responses.

## Screens

On a signed-in AI BOX desktop, the strip at the top checks Jupiter automatically. Select **TV** or **Tablet** to manage that display, or say or type **“What's connected?”** or **“Which displays are online?”**. Checking does not change the current view, approve a request or extend another window's connection. The browser and the tablet's External mode do not run the ambient check.

| Light | Meaning |
| --- | --- |
| Cyan | Jupiter answered, or this window has an approved display with a fresh signal. |
| Amber diamond | Check the device. It may be waiting to pair, verifying, losing signal or in use by a different controller. |
| Hollow circle | No signal has reached Jupiter for that display. Powering on a device alone is insufficient. |
| Dash | The connection cannot be verified yet. Check Jupiter and the network. |

Open **AVA Display** on the Roku or **Home** on the Samsung. Each previously remembered display checks in with Jupiter independently, even with the laptop closed. The tablet shows **Connected to Jupiter** before its [resting layout](#resting-displays) appears. Roku 1.0.8 briefly shows **TV connected** and goes dark when idle. Press **OK** on a connected TV to see its status. The signed-in desktop can attach to either idle display. A waiting hint or a device on the same network alone cannot receive views.

To work from the laptop, keep Studio open there. Use **Settings → Screens** or say or type “Open screens.” The laptop keeps the dock, microphone, keyboard and original editors. In [AI BOX for Windows](electron/README.md), press **Ctrl+Shift+D** and click the device to open its controls. The browser and desktop use separate sign-ins and pairings.

For the [Samsung app](android/README.md), choose **Home** to receive views or **External** to open the full Studio web app. The [native Roku channel](roku/README.md) works independently of Windows Extend. A local build can be newer than the download in Studio.

### Expand a campaign across screens

On the signed-in AI BOX laptop, open a campaign in **Explode** and click **All screens**, or say or type **“Ava, expand Blue Coast Report.”** The longer **“Ava, expand Blue Coast Report across all screens”** also works. Use the full title of one project in your Cabinet. With the board open, **“Spread this project across all screens”** reuses the selected campaign and keyword. The laptop icon marks the desk where the dock, editor, microphone, text input and approval controls stay.

| Display | What appears |
| --- | --- |
| Laptop | The dock and interactive tools. After both displays acknowledge the campaign, the editor widens beside Research angles and Source files. |
| TV above | A rank dial for the selected keyword, keyword watch, dated history, reviewed competitors ahead, next move and media status. The native dashboard needs Roku 1.0.8. Older channels show the text cards. |
| Tablet right | The active keyword, next saved item, schedule and production stages, or the open top-three plan. A single item highlights Planned, Draft or Ready. Stage hints describe possible work. Only saved items count toward progress. The bridge is an illustration. The Jupiter label identifies the Home route. |

With the campaign open, **“Ava, expand”** uses the same destinations. A new workspace opens on Article. Expanding an existing board preserves your selected format. Use **Full board** or **Focus editor** by button, voice or text while both receivers show the campaign. If a display drops, the full board returns on the laptop.

The TV uses saved campaign evidence. A first reading has no movement until there is a comparable earlier observation. Conflicting measurements stay marked. Competitor names require a reviewed result ahead of the selected keyword. Missing evidence stays visible as a gap. No additional search or content generation runs when you expand.

**Ready** on a remembered Home screen means you can share directly. **Expand** sends the campaign to those screens already connected when you asked. **All screens** does the same. A green ring on the laptop marks each screen following this campaign. Your first command starts sharing and also allows updates for this open campaign on those same connections. A mixed set that includes a manual or one-visit link still shows a review. In that case, check the project, selection and destinations, then choose **Confirm sharing** or **Cancel** within 45 seconds.

- Say or type **“Next keyword”**, **“Previous keyword”**, **“Select keyword two”** or **“Select keyword [full tracked phrase]”**. Try **“Next angle”** or **“Previous angle”**. Clicking in Full board works too. The TV follows the selected rank, and the tablet follows the corresponding saved plan.
- Save a status, schedule or plan in the normal editor. After the save is verified, the relevant displays update. The external views only include the approved summary fields. Text being edited and rejected saves stay local. A refreshed ranking report can update the TV without reloading the plan. Unchanged views cost no additional sends.
- **“Stop syncing”** or **“Gather from all screens”** clears the expanded views and leaves the laptop board open. **Gather** on the board also returns to the folder. Leaving that board or changing campaigns ends the share. A separately shared replacement view stays in place.
- A skipped, cleared, disconnected or returning receiver gets no automatic share. Expand again to include it. The other approved screen can keep following while the laptop returns to Full board.

When folder or campaign names are ambiguous, select the project and campaign first. Finish edits and close open or minimized mail before changing workspaces. Opening by name reads saved project information. **Browse Drive** loads the file index on demand. The display views exclude notebook entries, file links, editor fields and draft text. The standalone web app keeps its single-screen workflow.

### Open Roy Boyd Law from Jupiter

Leave AI BOX visible and signed in on Olympian. For a three-screen launch, both remembered Home screens must be attached to that same desktop and clear. Leave Overview or an idle Cabinet visible. An open editor draft, active microphone, dialog, mail window, manual link or occupied receiver can block opening. The laptop keeps the only dock.

On Jupiter, use the installed connector directory in PowerShell.

```powershell
Set-Location -LiteralPath (Join-Path $env:LOCALAPPDATA 'AI-Studio')
.\.venv\Scripts\python.exe -B tablet.py roy-status
.\.venv\Scripts\python.exe -B tablet.py expand-roy
.\.venv\Scripts\python.exe -B tablet.py roy-status
```

1. Wait for **ready** before requesting a launch. **Unavailable** means Jupiter cannot currently verify that desk and both Home links. **Busy** means existing work takes priority. Neither queues a launch for later.
2. **Requested** waits for the laptop's normal presence check, usually within 12 seconds. **Opening** means the laptop collected the request. It can wait up to 32 seconds for the saved report to render and rechecks both original displays before sending. Check status again before retrying. A request expires within 30 seconds if unclaimed or 75 seconds after pickup without a receipt. An opened session never needs a second expansion to switch keywords.
3. **Synced** requires confirmation from the laptop and matching, acknowledged Roy campaign views on both receivers. **Changes** counts different keywords acknowledged by both since launch, starting at zero. **Updating** means a change is still settling. **Partial**, **declined** and **expired** are not a confirmed launch. Check the existing views before making a fresh request.

**If the launch stops**, check the laptop before trying again. A manual expansion leaves the original receipt unchanged. Jupiter receives only a fixed status and a count.

- **report-pending** means the ranking request is still open. **board-timeout** means the desk exceeded its time budget.
- **board-hidden**, **board-unsaved** or **board-panels** mean the saved tracker and plan couldn’t both be read. Bring the campaign to the front and finish any drafts.
- **board-label**, **board-market**, **board-tracker**, **board-keyword**, **board-plan** or **board-frame** identify a missing or mismatched field or an unsafe summary. Check the indicated part of the saved project on the laptop. No partial summary is sent.
- **interrupted**, **project-unavailable**, **desk-changed** or **displays-changed** indicate a change in the workspace or its connections.

**Use just Olympian and Samsung.** When the TV is in use elsewhere and only the remembered Home tablet is attached to the desktop, use these commands in the same directory. Wait for **ready** on the first check.

```powershell
.\.venv\Scripts\python.exe -B tablet.py roy-status --tablet-only
.\.venv\Scripts\python.exe -B tablet.py expand-roy --tablet-only
.\.venv\Scripts\python.exe -B tablet.py roy-status --tablet-only
```

This keeps the keyword tracker and full editor on Olympian and the campaign plan on Samsung. The tablet can show the saved plan once its visible keyword and plan match, while the laptop is still fetching rankings. **Synced** with this flag verifies the desktop and tablet only. Without the flag the command still requires both receivers. No launch is queued for the TV. If a display arrives later, sharing with it requires a fresh instruction.

Only the local signed connector can initiate this specific action. The request carries a single-use identifier bound to the selected Home links. It cannot supply a URL, arbitrary commands or a different project. Olympian resolves the existing saved campaign and uses its usual sharing controls. Jupiter's console reports status and a count without exposing the keywords. Say or type **“Stop syncing”** on Olympian to bring the work back to the laptop.

### Remember a home screen

1. Sign in to AI BOX on the laptop. Open AVA Display on the Roku or **Home** on the Samsung. Stay on your configured home network. Leave the receiver on the waiting screen. On older Roku 1.0.6, leave the keypad empty.
2. Select the TV or Tablet light, or say or type **“Remember the TV”** or **“Remember my tablet.”** Compare the three words shown on both screens. Choose **Words match** only if all three agree. For voice or text, answer **“Words match”** while the review is open. **“Cancel connection”** dismisses it. No digits are needed.
3. On subsequent launches the TV and tablet each connect to Jupiter on their own. Keep the laptop app visible to use the desktop controls. Allow about 30 seconds to reconnect, or up to 90 seconds if the previous session closed abruptly. Look for **Ready** on the laptop. Each display starts with no shared content. Say **“Move this up”** or **“Move this right”** to share directly with a remembered display. Reconnecting alone sends no content.
4. **“Disconnect the TV”** pauses automatic connection for the current desk. **“Reconnect the TV”** resumes it. **“Forget the TV”**, then **“Confirm forget”**, removes the saved connection on Jupiter. Substitute **tablet** for the Samsung. A forgotten screen must be verified again.

The signed-in desktop can remember one receiver in each position for up to 179 days from ticket issuance. After expiry, clearing the receiver's data, or replacing it, verify the words again. If another screen is already remembered for that position, forget it before approving its replacement. Where persistent storage is unavailable, **Connect once** applies only to this visit. External mode remains standalone.

### Manual pairing and Windows Extend

- **Tablet to the right.** Choose **Pair tablet** on the laptop. In Samsung Home or the [browser viewer](https://jupiter-voice-studio.vercel.app/screen.html), tap **Use a code instead** and enter the eight digits. **Back to Home** restores automatic recognition. Scanning the QR opens a browser session. No Google or Studio login is required on the receiver.
- **TV above.** Press **OK** on the Roku waiting screen and choose **Pair Roku TV** on the laptop. Enter the eight digits using the remote. Press **Back** on an empty keypad to return to automatic connection. For first-time setup follow [Roku's installer guide](https://developer.roku.com/dev/docs/developer-setup) and the [channel guide](roku/README.md). Check the ZIP manifest before uploading. The hosted download can lag the local build. Keep the device password private and preserve any unrelated developer app.
- **Extended Windows TV.** As an alternative to the Roku channel, connect with Windows + K, select Extend in Windows + P, then **Open Windows TV window** in Screens. Move the empty window onto the TV or allow window placement. Confirm only when the TV shows the separate “TV above” window. Double-click for full screen. Duplicate shows everything on the laptop.

For manual setup, select **Use a code instead** if a word match is offered. Compare the four digits on each device with the laptop before pressing **Numbers match**. Codes last three minutes and work once. Keep displays visible. Leaving the viewer, refreshing the laptop, signing out or losing the connection can end a session. Manual connections need a new code afterward. The laptop and Jupiter must be online for independent displays.

“Move this up” transfers the selected view to the TV. “Show my contacts on the tablet” copies a reading view. An explicit Show or Move sends the selected view directly to a Ready, remembered Home display. Check that the screen is private before sharing. For one-visit or manual links, check the contents and destination, then say or type “Confirm sharing” or “Cancel sharing.” Manual sessions offer a per-session skip option for individual moves and copies. Try “Next page on the TV”, “Move this from the TV to the tablet”, “Bring it back from the tablet”, “Clear both screens” or “Disconnect all screens”. A move waits for a receipt before hiding or clearing its source.

Each display shows one bounded reading view. Supported views include the day overview, Cabinet and campaigns, Research, Bible Study, income, Radar, Calendar, mail headers, the focused message, contacts and Audio Library. Long lists and excerpts can be shortened. Market Radar can advance while that same board is open. Expanded campaigns follow the approved selection. Other views are snapshots. Repeat the command to update one. No external Windows apps, file contents, attachments, live media streams, editing forms or owner sessions are mirrored.

The authenticated controller uses the existing Jupiter connection. The viewer may announce availability, join, listen or leave. Its grant stays in memory, independent of the browser's Studio sign-in. Jupiter holds one session per zone in memory with a 45-second active heartbeat limit and an eight-hour maximum. An approved receiver with no fresh check-in for 28 seconds loses its ready light on the next poll. Restarting a receiver stream from zero clears an acknowledged frame and requires a new instruction. Viewer waits use separate relay capacity. No new database tables, public Jupiter listener, model API or scheduled task are required. Disconnect displays before leaving the workspace.

### Project from Jupiter with the laptop closed

Open **AVA Display** on a remembered Roku or **Ava Display → Home** on a remembered Samsung. Jupiter uses the existing hosted display relay and requires internet access, the Home network and an unexpired match. Keep each receiving app in the foreground. This sends AVA views. It does not capture the Windows desktop.

On Jupiter, in the installed connector directory, run `.\.venv\Scripts\python.exe -B tablet.py status` for the tablet or `.\.venv\Scripts\python.exe -B tablet.py status --tv` for the TV. The result contains only state and controller. **ready** means a trusted, empty display acknowledged its view and checked in within 28 seconds. **jupiter** means no desktop is attached. **desktop** means a signed-in desk has attached. **busy**, **showing**, **connecting**, **quiet**, **offline** and **unavailable** are not clear to project. Checking does not extend the session.

- Use **identify** for a 15-second test on an idle display. Add **--tv** after any command to target the Roku. An omitted flag always selects the Samsung. **show** reads one bounded UTF-8 JSON display frame on standard input for up to five minutes. Use only an explicitly requested, display-safe summary. Neither command takes over desktop content. Both require the viewer’s next poll to report success.
- **clear** removes a tower projection early. The signed-in desk can still take over with an explicit show. The tower cannot renew a desktop’s heartbeat or turn a previous view into a new share. Failure to confirm a send means check status before trying again.
- The console signs single-use requests using the current Windows user's existing protected key. Only the local listener accepts them. The web relay, manual code sessions, temporary devices and External browser have no access to these commands. No new network listener is needed. Leave Home to stop or use **Forget tablet** to revoke the saved match.

**Home signal configuration.** The optional production-only `AI_STUDIO_HOME_TAG` is the lowercase hex result of the existing `relay.derive` with the bridge key and the label `screens/home/v1/` followed by the home internet address as seen by [Vercel](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for). Calculate it privately on Jupiter and save only the digest as a sensitive server setting. Never log it, the address or the key. Recalculate and redeploy when the public address or bridge key changes. A VPN, a different address family, a missing setting or a changed network can suppress the hint. Normal pairing still works. A shared address can give a false hint and never establishes identity or gives access.

The code-entry screen checks in about every 20 seconds. Legacy anonymous hints expire after 33 seconds. For remembered connections the server issues a sealed, zone-specific device ticket. The Roku registry or the tablet's IndexedDB retains only that ticket. A ticket cannot read a frame or act as the owner. The signed-in AI BOX desktop receives a short-lived offer for an initial match or an available, empty receiver. A returning trusted display first opens its own read-only connection and acknowledges a blank revision. The phrase rotates after three minutes and stale offers lapse after 40 seconds. Jupiter stores only the approved owner and device fingerprints, zone and expiration in the Windows-protected `screen-trust.dpapi`. Never put that file or tickets into Git. A new session still needs a fresh viewer grant and an acknowledged blank display before a sharing command can send content. The production domain and home network are required on both ends. Authenticated desktop checks run about every 12 seconds while visible and back off on failure. The local Windows TV window uses its existing private message port.

Run `python roku/build.py` before deploying. Include the generated `ava-roku.zip` in the web release. The build packages the manifest, two tile sizes and the SceneGraph application only. Keep `roku/` source off the web server. Update `bridge/screen_pair.py`, `bridge/relay.py`, `bridge/tablet.py` and `bridge/jupiter.py` together in the installed connector with the pinned QR dependency. Restart the existing connector. For rollback restore the preceding connector and web deployment. Restarting clears all display sessions.

## Cabinet

Select the brass drawer below Overview, or say or type “Open the Cabinet”. The closed folders slide onto the desk as Cabinet shrinks to the lower right. With reduced motion enabled the covers appear immediately. Select a cover or, when there’s only one, say or type “Open the folder”. Only then does Studio fetch its contents.

Select the small Cabinet or use “Restore the Cabinet” to browse the drawers. **Back to desk** returns to the covers. **Esc** steps back from an editor, the board, an open folder or the drawers, then leaves the desk. **Refresh Cabinet** reloads the list so you can see new projects.

Use “Open the [project name] folder” to go straight to a project. A shorter two-word name works when it uniquely identifies a folder. Ambiguous names leave the choice to you. “Explode” and “Gather” switch between the two inside covers and a board over the same items. Closing Audio returns to the folder if you started there. Audio's browser-local library is still separate.

### Campaign tracker

Open a folder with a campaign or say or type “Open [project name] campaign tracker”. A folder without campaigns starts in the notebook. Choose **Campaigns** there to start a private campaign. Give it a name, a market and the first keyword. The campaign selector switches plans in the same folder. **Notebook** returns to the existing project notes, links and tasks.

Use the main microphone or the text field for the same commands.

| Goal | Try saying or typing |
| --- | --- |
| Spread out the plan and bring it back | “Explode”, “Gather the board” or “Collapse” |
| Explore rankings | “Show rankings”, “Show opportunities”, “Inspect keyword fourteen”, “Compare site one”, “Go back” |
| Find untracked phrases | “What keywords are we missing in River City, Georgia?”, “Show opportunity two”, “Why this one?”, “Track this keyword” |
| Follow a lead | “Research coastal walks”, “Open related keyword one”, “Show sources”, “Cancel”, “Work on this keyword” |
| Build a private ranking plan | “Build me a plan to get Blue into the top 3”, “Show step two”, “Save plan” |
| Add a keyword from Drive titles | “Show Drive ideas”, “Track keyword coastal trails”, “Save changes” |
| Change focus | “Select keyword two”, “Show angles”, “Select angle one” |
| Record a manual search position | “Record rank eight”, “Set date to 2026-12-10”, “Save changes” |
| Prepare a draft | “Open video”, “Edit script”, “Set headline to Coastal trails”, “Set script to Welcome to the coast”, “Save changes” |
| Plan a deliverable | “Show campaign plan”, “Open video”, “Set status to ready”, “Save changes” |
| Review the evidence | “Show sources”, “Search sources for trails”, “Open source one” |
| Keep a reference in the selected draft | “Link source one”, “Save changes”. Use “Unlink source one” and save to detach it. |
| Take a narration to Audio Studio | “Open audio”, “Edit script”, “Set script to Welcome to the coast”, “Save changes”, “Open in Audio Studio” |
| Export the selected work | “Download”, or select the download icon. |

Each keyword has its own dated rank observations and angles. Each angle has a private note and six independent items for an article, narration, video, thumbnail, blog image and Pinterest pin. The ready count refers to this angle. New items start as plans. Choosing a status or a date has no effect on publishing or Calendar. Review form edits, then save or cancel. Reusing an observation date replaces that day's position. A reviewed city result appears first when available. Research keeps manual observations separate. File counts measure matches in Drive titles. Search volume is unknown.

**Source files** uses the folder’s verified Drive index. It suggests files with the keyword’s words in their titles and can omit a two-letter market abbreviation. The file-type buttons narrow those matches. Open **Project folder** to search the entire index. Suggestions make no claim about document contents. Saving a selection records only file IDs on that item. Unavailable IDs never become clickable links. Drive access stays read-only. Opening the folder reads the index. While keyword research or the empty Drive suggestion form is visible, the app rechecks titles after 30 minutes. It defers changes during keyword entry and ignores late results after you switch views. Closing research stops these checks. No rank lookups are consumed by file counts.

The browser can download text for articles and narrations, PNG designs and a six-second silent WebM title card on compatible browsers. Artwork uses a supplied template. Change crop, review and save to retain a variation. **Open in Audio Studio** copies a saved script to a narration editor with a local voice. Audio generation and library saves are separate actions. Closing Audio returns to the campaign. These commands use the existing local recognition path and deterministic logic. No new provider, tracking subscription or background worker is required.

**Storage and recovery.** Apply [the campaign schema](database/ai-studio-campaigns.sql) once after the Cabinet schema, in a transaction with the verified owner set locally through a bound `app.studio_owner` value. It adds an owner-scoped table, access policies and a revision trigger. Do not place the owner, project titles, Drive IDs or seed data in the release bundle. The signed-in API uses `campaign-list` and `campaign-save` with a Cabinet folder ID. Save checks the expected revision before changing data. A conflict keeps the form open so edits can be copied before refreshing. Restoring the previous web deployment leaves campaign records intact and ordinary notebook data available.

### Search baseline

Open a campaign in Cabinet or on the Explode board. Select **SEO** or say or type “Show SEO baseline”. **Review headings** lists the keywords mapped to a page with a missing H1 or a generic “Home” H1. “Show all keywords”, “Show reported keywords”, “Show missing keywords”, “Select keyword two”, “Refresh baseline” and “Close baseline” work in the report. Numbers refer to the original campaign order, even in a filtered list. Selecting a keyword returns to the campaign without recording a rank or changing the draft.

**Reading the report**

- Suggested pages come from a dated review of public site content. The suggested URL is a topic match. A Google query row describes the whole property, so it cannot confirm which page ranked.
- **Access needed** means the verified account could list sites but could not see an eligible property. Ask the property owner for [Restricted user access](https://support.google.com/webmasters/answer/7687615?hl=en) and refresh. **Check account** indicates a grant or identity problem. An unavailable or inaccessible report leaves measurements blank.
- [Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) uses 28 inclusive Pacific dates, final Web data, all countries and devices and the query dimension. The approved list is matched literally, ignoring case. Totals cover only exact rows returned by Google. Weighted CTR is total clicks divided by total impressions. An omitted row has unknown values. Average position is distinct from a manual rank or a local map measurement.

**Private setup on Jupiter**

1. Reuse the reviewed Cabinet Drive root, a local account alias and its existing Windows-protected DOT grant. Verify identity and readable Search Console properties before setup. Only a domain property for that host or its canonical HTTPS root URL prefix qualifies. The domain takes priority. No new consent flow is started.
2. Keep `search-projects.json` in `%LOCALAPPDATA%\AI-Studio` beside `accounts.json`, outside Git and Vercel. Its top-level keys are approved Drive root IDs. Each value contains `account`, `site` (canonical HTTPS origin with trailing slash), `checkedAt`, `start`, `end` (ISO dates), `pages` (objects with `url`, `title`, `h1`, `marketMentioned`) and `matches` (objects with `term`, `url`). Use up to 50 unique reviewed terms and same-site pages. Leave the URL empty for a reviewed term without a page. End at least three days before the check. Keep the dates fixed for the baseline.
3. Include `bridge/search_console.py` and the updated `bridge/recognize.py` vocabulary with the adapter. The owner-only `campaign-baseline` action accepts only campaign and folder IDs. It verifies membership in Supabase and resolves the single reviewed Drive link before signing the internal `campaign-seo` request. Jupiter chooses the account, site, period and literal terms. Access is checked on each read. The API returns only terms in the selected campaign. The report uses the existing tables and requires no model calls or Drive writes.
4. A nonempty report at least seven days past its end is stored as a Windows-protected local snapshot keyed by project, alias, property, period and targets. A recent or empty report is checked again on refresh. The initial window stays fixed even if permission arrives later. Restore the previous web release and adapter together to roll back. Preserve private mappings, snapshots and grants.

### Keyword research

Select **Research** in the folder or open the magnifying glass in the keyword tracker. Both the microphone and the direction field route through the same parser. The left pane lists original campaign numbers and organic positions. The right pane shows the observation date and depth, result title, suggested page, related terms and the first five domains when available. A suggested page comes from the site review. The result title alone cannot identify a specific URL.

- **Outside top 3** includes observed positions below third and terms absent from the checked results. “Show conflicts” isolates conflicting same-day observations. An unknown position stays unknown. The summary counts one observation per term from the named source.
- **Compare site one** narrows the list to terms where that domain appeared in the top five. Compare its position to yours, select another keyword or use “Open related keyword one”. “Open site” visits the domain's homepage in a new tab. “Open suggested page” opens the reviewed page. “Go back” retraces this session. “Show all keywords” clears filters.
- **Show sources** opens project files. **Add a note** or **Add an angle** edits the selected campaign context. Review and say or type “Save changes” or “Cancel” to return. **Work on this keyword** brings the selection to the Explode board. **Show Drive ideas** opens the separate title suggestions. Adding a campaign keyword does not give Jupiter permission to query the provider for it.

**Optional city updates on Jupiter**

1. Update the existing connector with `bridge/jupiter.py`, `search_console.py`, `rank_provider.py` and `rank_refresh.py`. In the existing private project entry, supply a reviewed `organic` snapshot with `site`, `market` (city, state, United States), `device` (desktop), `source` (serpclean or serpapi), ISO `day` and `rows`. See the [validator tests](tests/test_search_console.py) and [per-project template](docs/opportunity-review.md#weekly-movement).
2. Enable `refreshOrganic` for the exact reviewed matches (up to 20). Separately, `refreshOpportunities` enables up to ten reviewed opportunities and their optional shorter wordings. Each wording costs one lookup. The adapter uses Jupiter's existing `SERPAPI_KEY` and checks the [free allowance](https://serpapi.com/account-api) before each group. Groups share a reserve of 50 searches across projects. Paid, unknown or insufficient plans pause collection.
3. With `backgroundRanks` enabled, the existing Jupiter connector checks at startup and every 30 minutes while running, even with the browser closed. A group becomes due after seven local calendar days. If Jupiter is offline, it can catch up on the next eligible check. Without this opt-in only authorized campaign reads can start a due refresh. The visible campaign checks every 30 minutes and polls an active batch every 30 seconds. “Refresh rankings” observes the same safeguards. No new scheduled task is required.
4. Only a complete valid group replaces its previous snapshot. The adapter checks phrase, city, device, date and contiguous organic positions on the first US English Google results page. Ads and Maps are excluded. An interrupted search preserves the previous report and defers the group for a week. A failed account preflight can retry the next day. Search volume retains its own source and measurement date.
5. Disable `backgroundRanks` to stop unattended checks. Disable both refresh flags to stop all new lookups. Preserve the Windows-protected cache and allowance ledger. For full rollback restore the protected project mapping, web release and adapter together. No campaign rows or Google files need to change.

**Read the changes.** In a campaign, say or type “Which keywords moved up or down and what should we tackle next?” or select **Show keyword movement** in Explode. Use “Show gains”, “Show drops”, “What should we tackle next?”, “Read that back” and “Back to campaign”. Only consecutive numeric positions for the same query and provider contribute to movement. First observations, same-day conflicts and searches outside the results checked stay separate. Search Console averages and manual entries remain independent.

### Day overview

From the main microphone or text box, ask **“Ava, give me an overview of the day”**, **“What’s new?”**, **“Show me my day”** or **“Let’s get some work done.”** The sunrise control on the Cabinet desk opens the same view. Explicit mail and calendar questions still open the requested tool.

- **Today** shows one first action and its rationale, overnight saves, and every signed-in Cabinet project. **“What changed overnight?”** focuses the activity. **“What should we tackle first?”** shows the next five suggestions. **“Read that back”** uses a local English browser voice when available.
- Say **“Open project two”**, **“Open update one”** or **“Open next item one”** to inspect the corresponding project briefing. Select the sunrise in that briefing to return. **“Refresh my day”** rereads saved work. Escape or **“Close day overview”** returns home. Unsaved campaign work blocks a project switch.
- Uses existing owner-scoped reads with a narrow overview projection. Only a saved search report is requested from Jupiter. No polling, model generation, Drive scan, live video fetch, publication or provider search is started by the overview. The work list stays in memory. See [how priorities and the time window work](docs/opportunity-review.md#day-overview-across-projects).

**Installation.** After the Cabinet and campaign schemas, run [the save-time migration](database/ai-studio-day.sql) once in a transaction on the verified project. Check the owner and role policies, test synthetic inserts and edits in a rolled-back transaction, and verify direct timestamp writes are denied. Existing saves are left undated. Install the matching rank refresh and Search Console adapter modules on Jupiter. For rollback restore the previous app and adapter together. The additive nullable timestamps can stay in place with the old clients.

### Drawers, income and research

Say or type **“Show [name]’s projects”** to deal that drawer onto the desk. Use a unique folder name or “Open folder two”. Every owner folder participates in Today. The Cabinet opens the matching notebook, including its campaign selector when several markets share one project.

**Income.** “Show income ideas” lists avenues across the Opportunities drawer. Choose a number, then choose an idea in that folder. “Explode” puts the selected experiment at the center of the research board. “Gather” returns to the same experiment. “Edit idea”, “Set next step to …”, “Set review date to tomorrow” and “Save idea” use the same private notebook as the form. Cancel discards the draft. An offer starts as a hypothesis. Record demand evidence separately from paid sales. The next check moves from testing the offer to finding a second buyer and evaluating whether the economics justify a larger test.

Enter cumulative confirmed gross and costs in USD. A blank is unknown. For “What did we earn last night?” optionally break out receipts already included in gross. Use one line per **morning**, for example `2026-01-20 12.80` covers Jan 19 at 6 PM through Jan 20 at 8 AM Central. “Set overnight receipts to 12.80” sets today's morning line while editing. Include “for YYYY-MM-DD” before “to” to select another morning. The sum cannot exceed gross. No sales provider is connected by these entries. A saved note, a price estimate and an invoice are insufficient evidence of a receipt.

**Study.** Use the book on the dock or “Open Bible Study”. “Open Research Desk” opens a separate general board. “Open research board” inside a project uses that project's sources. Create nested subjects, add sources, label what supports or disputes a claim and keep interpretations and personal notes distinct. Try “Add subject Geography”, “Set question to Where was this found?”, “Save subject”, “Add source”, “Set title to …”, “Set citation to …”, “Link to …” and “Save source”. Only mark a citation checked after reading it. Links remain in the folder. Checking a source records your review, without adjudicating the claim. Unsaved edits block navigation.

**Data and recovery.** These views use existing owner-scoped Cabinet tables. The reserved drawer names are `Opportunities` and `Research`. An income idea and a study card are versioned notes with optimistic revision checks. Research refers to the saved idea ID, so renaming it preserves the link. The book targets the uniquely named `Bible Study` folder. Keep enrolled folders, approved Drive IDs, contact notes and actual business records out of source control. Use a rolled-back rehearsal and read back owner and outsider results before provisioning. Give imported items negative positions and leave campaign save times null to avoid backdating new activity. Adding a campaign does not authorize any provider spend or rank checks.

The authenticated `cabinet-day` endpoint batches projected owner reads and shares one saved report per Drive root. A failure falls back to individual project reads, with a partial overview warning. The separate `day-context` read fetches public NWS weather, Google News local headlines and BBC World RSS when Today opens. It uses a reviewed `Local forecast` link with a city/state label and a coarse National Weather Service city point, or optional server settings `STUDIO_DAY_CITY` and `STUDIO_DAY_POINT`. No project text goes to those feeds. Successful reads are cached for up to ten minutes. Missing or stale feeds leave the other sections usable. Roll back the site and local connector together. Leave owner records intact.

**Leads.** “Show Upwork leads” opens the associated Opportunities folder. “Review lead one” prepares a private draft with the observed listing, time and verification step. “View listing” opens the original in another tab. “Save idea” keeps the draft. A repeated listing ID reopens its saved idea while the source link remains in its evidence. No proposal, payment or contact is initiated. The owner-only action accepts no parameters. Jupiter reads only its existing local opportunity report, discards private fields and returns up to four distinct public Upwork listing links observed within 48 hours. A report older than 24 hours is unavailable. The observation time is when the index saw a result. Check that the listing is still open and review its terms. No scout runs on demand.

**News and breaks.** After “Show local news”, try “Investigate local story one”. The Research Desk prepares an unchecked source with a URL, date and headline. Save it after review or cancel. The same link will reopen that source. “What should we play?” opens two choices. “Quick match” and “I feel like exploring” use only the preference you give in this view. Games are suggestions only.

### Market Radar

Open the circular radar icon between Cabinet and Bible Study, or say or type **“Open the marketing scanner”**. Select any source on the dial or in the list. The center counts visible signals. It does not score demand. Headlines rotate every ten seconds until paused, focused, hovered or hidden. Reduced motion turns off rotation. Use “Show Pinterest trends”, “Next signal”, “Pause rotation”, “Resume rotation”, “Read that back” or “Investigate signal two”. Investigate prepares an unchecked source in the Research Desk. Review and save it, or cancel and return to the radar.

| Source | Automatic coverage | Initial interval |
| --- | --- | --- |
| Google Trends | US trending searches from its public RSS. Approximate traffic is distinct from monthly search volume. | 12 hours |
| YouTube | Official reports on culture, trends and creators | 48 hours |
| Amazon | Shopping and seller reports from Amazon Retail. Use **Best Sellers** to check the live list yourself. | 48 hours |
| Pinterest, Google Search, Instagram | Publisher announcements and reports | 72 hours |
| Bing Search | Official Bing reports | Weekly |
| X / Twitter | Manual review only. Use Explore X, then “Mark reviewed” and “Confirm review”. | Review every 72 hours |

Only Google Trends provides a search activity signal here. Report feeds do not establish demand, sales or social engagement. Publisher reads use fixed HTTPS hosts, no account credentials and no metered search or model calls. A baseline has no gain indicators. The next successful read flags URLs absent from the previous list. An expired trend drops out after 48 hours and a publisher report after 120 days. Last check means a successful read. A failed read keeps unexpired data and shows the next retry.

**Watchlists.** “Edit watchlist”, “Set topics to gardening and travel”, “Set frequency to every three days”, “Set next check to tomorrow at 10 AM”, “Save watchlist”. Each source can prioritize up to eight private title matches. Selecting a topic or saying “Look up topic one” explicitly opens a search on that platform. No topic is sent in the background. Use Central time for the next check. Intervals are elapsed hours, so the local hour can move at a daylight saving change. Use “Pause checks” or “Resume checks” in the editor, then save. Manual refresh has a ten-minute cooldown. **Add signal** records a dated observation and a public source link. The latest ten observations per source stay in the rolling cache. Save important evidence to the Research Desk for longer retention.

**Operation.** Deploy `radar-data.js`, `market-radar.js`, `market-radar.css`, `radar-desk.js` and `radar-desk.css` with the app and workspace handler. Install `bridge/market_signals.py`, `bridge/market_radar.py` and `bridge/jupiter.py` together on the existing connector. The first owner request initializes `market-radar.dpapi` in its private Windows directory. The existing connector checks the cache once a minute while running, with at most three simultaneous reads. It picks up overdue checks after restart. No browser tab, new scheduler, database grant, OAuth sign-in or subscription is needed. A sequence of failed checks backs off from 15 minutes to at most the source interval or eight hours. An unavailable Jupiter cannot refresh the radar. Sign-out clears the page. Restore the prior site and adapter together for rollback. Retain the protected cache outside Git.

### Project morning briefing

From the desktop, say or type **“Ava, how’s [project name] doing?”**. A unique word from a folder title also works. “Give me a morning briefing for [project name]” works for projects named after a channel or platform. In an open project, select the sunrise button or say **“Show my morning briefing”**. The full question, voice recording and keyboard use the same signed-in route. Voice requests read the summary using a local English browser voice when one is available. Typed requests stay quiet until “Read that back”.

- A unique title selects one authorized folder. If several titles fit, choose the folder by name or number. A direct launch with multiple campaigns asks which campaign to open. Within an active campaign, the briefing follows that selection. A project with no campaign can show open and completed tasks from its notebook.
- On the first reading, check coverage, conflicts, the next eligible date and one priority. After two comparable dates, the panel highlights the largest confirmed gain and drop. A difference between a phrase and its shorter version is a separate clue. The progress panel counts saved assets, saved plan steps, open tasks and comparable link measurements.
- Ask **“What changed?”**, **“Show gains”**, **“Show drops”** or **“What should we tackle next?”** to inspect the evidence. “Stop” ends readback. “Back to campaign” or Escape returns to the board. On a notebook briefing use “Back to notebook”. The briefing saves, publishes and sends nothing.

The owner-only `campaign-briefing` request resolves a folder and campaign on the server and signs a saved-only read for Jupiter. It cannot choose a provider, site, query list or Drive root. It never queues a search, reads Search Console live or enumerates Drive files. The existing project connector handles approved weekly work separately. Opening a full campaign restores its usual data access. See the [reusable project checklist](docs/opportunity-review.md#project-briefing-template).

### Keyword discovery

Open a campaign. Use the lightbulb in **Keyword tracker** or say or type “What keywords are we missing?” from the folder, Explode, Research or an investigation. A named location must match the campaign market, including the state when one is configured. The same question rechecks available evidence. Use “Show opportunities” in Research to see **tracked** terms outside the top three, and “Show missing keywords” inside SEO for exact Search Console rows missing from the report.

Explode keeps the current draft and displays the shortlist, one recommendation and its dated evidence. “What do you recommend?”, “Show opportunity two”, “Next opportunity”, “Previous opportunity”, “Why this one?”, “Read that back”, “Stop” and “Back to campaign” work with either input. The order stays fixed until you ask again. Spoken answers use an available local device voice.

- Compare the current tracker with reviewed site headings and titles, Google related searches when available, organic result titles and relevant project file titles. Exclude tracked phrases after matching case, punctuation and market variations. Prefer new reviewed topics, then observed related searches, alternative wording, result titles and Drive leads. Corroboration from different sources can move an idea up. Equal evidence keeps source order.
- The tracker alone can suggest up to three combinations when two other topics use both endings after the same noun. These appear as **Phrase to test**. A file title indicates possible material only. A missing phrase can already rank well. Discovery never generates volume, traffic, difficulty or rank.
- “Track this keyword” or “Track opportunity two” opens a review. “Cancel” keeps the current idea. “Save changes” adds one private keyword with a source note and no ranking to the existing Supabase campaign, subject to its 50-keyword cap and revision check. Replacing the proposed phrase drops its source note. Reopening discovery removes tracked ideas. The reviewed provider list, site and Drive stay unchanged.

**Project setup and recovery.** Use the same private search mapping, Drive root and owner checks as the baseline. No changes to the owner database or credentials are needed. To include an extra reviewed page, add its canonical page record under `pages`, with `marketMentioned` true and `discoveryMarket` set to the reviewed campaign market. Keep the review date accurate. The server exposes these additional same-site pages only to a matching market containing all the reviewed targets. Never add an unapproved search to `matches`. Remove the optional page records to retire a source.

Discovery makes no additional provider or model requests. When the existing opt-in weekly check runs, Jupiter retains at most three [related search phrases](https://serpapi.com/related-searches) per approved Google query from the same successful batch. It keeps these in the existing Windows-protected cache alongside the report. Incomplete batches do not replace the previous evidence. No extra search, timer or scheduled job is introduced. An older cache or missing provider data simply omits this signal. Each response filters suggestions to the campaign's own observed seeds and matching market. The campaign still works with only its own tracker and files.

Release `campaign-market.js` with both the web UI and the SEO function. Update `bridge/rank_refresh.py` and `bridge/search_console.py` together on Jupiter. Restore the preceding site and matching adapter modules for rollback. Older versions ignore optional page metadata and the extra cache field. Leave the protected allowance ledger intact. Reviewed keywords and notes use the existing campaign format.

### Compare measured opportunities

Say or type “Show keyword priorities” or “Which keyword opportunities should we go after first?” in a campaign. Explode shows a dated review when the project, market and wording match. Ask “Where do we rank?” or “What is the search volume?” about the selection. The evidence includes the ranking URL, domains ahead and the source of the demand estimate. “0 reported” may reflect low or suppressed activity. “Unknown” means no usable measurement.

For paired local searches, compare both wordings from the same city. Focus on the wording with the higher reported demand. When both estimates match, use the shorter phrase. Each row keeps its own rank, page and estimate. Protect first-place results. Among remaining opportunities, prioritize positive demand, then positions 4–10, larger or unresolved gaps and existing top-three positions. Shared leaders can suggest related work. The order is a research recommendation. Weekly rank checks for the review require a separate opt-in. See the [reusable decision sheet and private format](docs/opportunity-review.md).

### Top three plans

Use the main voice or text control in a campaign, keyword research or an investigation. Say “Build me a plan to get Blue into the top three” for a project named Blue Coast. A named subject must match the open project. To specify a keyword, add “for coastal trail map”, select it in the tracker or ask from its investigation. The target button on **Campaign plan** and **Build top 3 plan** in **Next steps** use the same action.

An explicit keyword or the current investigation takes priority. On a fresh board, Ava can reopen the sole existing plan. Otherwise she uses the nearest undisputed organic position outside the top three. A reviewed comparison for a matching page breaks a tie only when it identifies one keyword. Choose a term if the match is ambiguous. Missing, mismatched, conflicting and already top-three results cannot seed a new plan. Existing work stays accessible when a later reading changes.

Explode shows the six steps in **Campaign plan** and the selected step in the center. These are private, editable targets for a single change. The two weekly review dates assume approval on the proposed day. Adjust them if the actual change happens later. A saved starting rank remains dated and separate from new readings in the tracker. Compare like providers. Two comparable top-three readings are the proposed success criterion. Completing tasks never changes a measured rank.

- “Next step”, “Read step two”, “Complete step one” and “Reopen step one” navigate and update the draft.
- “Edit step three”, “Set title to Test one heading”, “Set details to Compare the previous wording”, “Set date to January 9, 2027” and “Apply to draft” prepare a change.
- “How are we doing the keyword research?” opens **Evidence**. Drive titles measure file coverage only. A reviewed URL is a suggested destination. Confirm the actual landing page and get owner approval before making changes.
- “Open content studio” returns to the original assets. “Show my top three plan” returns to your work. Use **Save plan** or say “Save plan” before leaving the campaign. Only this explicit action saves the plan under the selected keyword in the existing owner-only Supabase campaign. No Calendar, website, Drive or publishing action runs. Creating the plan uses the current report and local rules, with no new search or paid model request.

**Recovery.** No SQL migration is needed. After saving a plan, keep the API validator that understands the optional `rankPlan` field when rolling back the UI. An older strict validator cannot read a campaign with this field. Keep the owner records intact.

### Campaign investigations

Open a campaign in its folder or on the Explode board. Ask with the main microphone or the direction field. A question such as “Okay Ava, let's go down that coastal trail rabbit hole. Where do we rank, who's beating us and what are they doing that we're not?” opens the same investigation either way. **Investigate** in the keyword tracker starts with the current keyword.

- A broad topic matches tracked terms by word. If several matches share a reviewed destination other than the homepage, the brief includes related searches for the same page. An exact keyword stays exact. Use “Show keyword four”, “Show the whole topic” or “Go back”. The trail is local to this open investigation.
- Try “Who's ahead of us?”, “Compare competitor two”, “What are they doing differently?”, “How do you know?”, “What changed?” and “What should we do next?”. **Evidence** shows dates, disagreements and source links. A competitor can appear once per search in the recorded top five. Discussion of a page requires a separate review. Position alone cannot establish which URL ranked or why.
- “Draft an angle” opens an editable suggestion for the working keyword. Review the wording and sources, then say or type “Save changes” or “Cancel”. “Work on keyword four” returns to the board. No question publishes content, sends a message or modifies a provider.
- In a campaign, dictation accepts up to 24 seconds with a pause of about two seconds to finish. Audio is split near pauses into existing short local requests. A missing fragment, cancellation or campaign change discards the whole request. Typed questions and complete transcripts go to the same local parser. A small in-browser matcher can select a read-only evidence view for a paraphrased follow-up. It cannot issue writes. Answers are based on current records. There is no open-ended web crawl or paid model step.
- Spoken questions use an available local English device voice for the answer. “Read that back” and “Stop” work from the direction field too. If the browser has no local voice, use the displayed answer. The inquiry stores no recording or transcript.

**Reviewed comparisons on Jupiter**

The optional `reviews` list in the existing private project mapping holds up to six dated page pairs. Each record has an ISO `day`, `terms` from the reviewed campaign, `ownUrl` matching the reviewed destination, a public HTTPS `otherUrl`, optional `otherName`, and short `shared`, `difference` and `next` fields (220 characters each). See [the synthetic examples](tests/test_search_console.py). Verify the source pages before recording a difference. Revisit the pages before changing a recommendation. Weekly rank updates do not recheck page copy. Jupiter and the server both validate and filter the records. Invalid reviews are omitted independently of the search report.

**Performance**

1. Ask “What do our video metrics look like?” or “How is Pinterest doing?”. Say “Link a video” or “Link an item”. Choose the tracked keyword and channel, supply your own title and a canonical public link without tracking parameters. For YouTube, use a watch, Shorts or youtu.be link. Use “Check YouTube” to preview public counts and “Save link” to store the link.
2. The owner-only `campaign-videos` request checks the signed-in campaign and revision. The existing Workspace connection on Jupiter reads public video IDs in one batch. It never follows a submitted link. Views and comments are transient. Reopening Performance uses the active session cache for the Central calendar day. A visible view rechecks at the next day boundary within 30 minutes. “Refresh YouTube counts” requests a new reading. No background service is required.
3. For your own reporting, use “Update item one”, “Set views to 150”, “Set clicks to 7”, “Set responses to two”, “Set date to January 8, 2025” and “Save reading”. Video, YouTube, Pinterest, Bluesky, Reddit, Twitch, Etsy and website totals can be recorded manually. Only public YouTube links can be saved without totals. Use your own measurements. YouTube API responses are never copied to the campaign. Other platforms have no automatic import.
4. “What's working?” compares the two latest totals per link and highlights differences only within a common channel and date range. Unknown values stay blank. Views are separate from conversions. Up to 24 links with 60 dated measurements each fit within the existing 256 KiB campaign limit. One reading per link, tracked term and Central calendar date is allowed.
5. The existing Supabase campaign JSON accepts an optional `tracking` field under the same owner checks, row policies and revision guard. No SQL change is needed. Deploy the updated Jupiter adapter and the web files together. Keep the matching validation code and `campaign-metrics.js` when rolling back the UI after the first saved link. Older validators reject campaign rows containing the new field. Never drop recorded measurements to downgrade.

### Inside a folder

- **Left pocket.** Select a shortcut or open the front card. The lighthouse marks a Photos folder when there’s a single matching shortcut. It’s AVA artwork. The browser doesn’t download any client images. Use “Open the pocket” for the full list of links and notes. “Close the pocket” or **Esc** tucks it away again.
- **Right notepad.** Select the handwriting or say or type “Open the notepad” to edit the current note. “New note” starts a blank page. Use the page arrows, “Next note” or “Previous note” to browse. The contact card stays separate from notebook pages. Switching between the board and the folder keeps your page.
- **Writing and tasks.** “Save note” saves the title and full body. Cancel discards the draft. Select a checkbox to review a task before confirming a change. The notebook uses the existing owner records and adds no background jobs or new storage.
- On narrow screens the pad sits below the pocket. Editing a note gives the pad the available space. Reduced motion skips the cover turn.

- Reviewed sources and selected files open in a separate tab. Studio never downloads the documents or executes instructions from them.
- The project tray groups one reviewed Google Drive link titled **Project folder**, its referenced folders and a Sheets link. Say or type “Show project files” to focus the tray, “Open the Articles folder” to follow a named link, or “Open the project sheet”. The new tab uses the browser’s signed-in Google account. If the browser blocks the tab, select the highlighted link. “Open the contact note” displays the saved project contact.
- The project contact note is a saved copy with the exact Cabinet name as its title and only the contact email in its body. It stays with the project and is separate from Contacts. The Drive references and note are owner-only Supabase rows. This setup adds no Google grants or background sync.
- Use **+ Note** or **+ Task** to prepare an entry. Try “Add a note Review dates”, “Set the note text to Check the report” and “Save note”. Open an existing task to review it, then choose **Complete task** or **Reopen task**. Changes affect the Studio copy only. Cancel leaves the stored item alone.
- Items load from Supabase on demand. Refresh the folder to see changes from another device. A stale edit is rejected. Copy unsaved text before refreshing. Signing out clears the private views. The initial inventory is a dated snapshot. No background file import, mail action or publishing job is enabled.

### Project brief and Drive files

Open a project with one approved Drive root. While you read the notebook, Jupiter checks for files. Click the stack of papers or the file count for the project brief. The number beside a shortcut counts files under that folder. Click the number to browse inside the cover or the folder name to open Drive.

- **Find work by title.** The brief groups matching names after removing known format extensions. Select a title to see individual files, dates and locations. Each keeps its own Drive ID. A match says nothing about contents, approval or publication. Studio draws the colored paper icons from file types without requesting file contents or thumbnails.
- **Use voice or text.** Try “Show the project brief”, “Show PDFs”, “Show documents”, “Show spreadsheets”, “Show files in Articles”, “Show files about the launch”, “Next files”, “Open file two”, “Back to files”, “Back to the pocket” or “Refresh project files”. Numbers restart on each page. Opening a group shows its files. Opening a file takes you to Drive. If a browser blocks a new tab, select the focused link.
- **Keep your place.** Explode and Gather keep the filter and note page. The file list stays in memory only for this project. Sign-out, leaving the project or refreshing Cabinet clears it. There is no polling or copy of the files. The notepad and saved links still work when Jupiter is offline.

The owner-only `cabinet-files` action accepts a Cabinet folder ID and an optional saved link ID for an office. Vercel resolves a single reviewed **Project folder** URL from the owner's Supabase rows. Only canonical `https://drive.google.com/drive/folders/<id>` links qualify. A partial scan lets you browse offices independently. Jupiter checks ownership and direct parentage before and after each office scan. General Jupiter actions cannot issue a `cabinet-index` ticket. The existing encrypted relay carries the read. Previews use fixtures because the production connector key is absent.

To enable a project, verify its Drive identity and folder. Add the approved root ID to `cabinetRoots` for exactly one profile in Jupiter’s private `accounts.json` and restart the connector. Never commit this file. Ambiguous or missing mappings fail closed. The adapter verifies identity, root ownership, child relationships and folder membership. It includes only owned, non-trashed items and skips shortcuts. A scan allows 48 folders including the root, 512 files, six levels, 20 listing pages and 46,000 response bytes. Partial results are labeled. Use Drive for the full view if a limit is reached. Concurrent edits can change the list between reads.

Update `bridge/jupiter.py` and `bridge/cabinet_files.py` together before releasing the web files. Restore matching adapter modules with a rollback. The index needs no new database objects.

### Cabinet storage

The one-time [Cabinet migration](database/ai-studio-cabinet.sql) targets the same Supabase project as the confirmed Studio owner. Use a trusted database administration session. Verify the project and owner first. Apply the file in one transaction with `app.studio_owner` set locally using a bound parameter. The migration creates two new tables with owner-specific row policies and an update guard. It does not include client records. An existing schema or an ambiguous owner aborts setup. Do not rerun it on an initialized project.

Provision reviewed folders and source links privately under the verified owner's ID. Keep project data out of this repository and deployment assets. The app only uses the verified user's token for Cabinet operations. It cannot create folders, change reference destinations, transfer ownership or delete items. Each saved note or task has a unique ID and a revision to guard against duplicates and stale changes.

For a release, check the owner view, denied access for another identity, and a synthetic edit in a rolled-back transaction. Run the UI tests with fixtures. Include the Cabinet scripts and styles, `notebook-illustration.png`, `caveat.woff2` and [the Caveat license](caveat-license.txt) in the existing deployment. The handwriting uses [Caveat](https://github.com/googlefonts/caveat) served from the app. If needed, restore the prior Vercel deployment and leave the tables intact so saved work is preserved.

## Audio

Choose the waveform in the dock or say or type “Open audio studio.” Library opens first. A minimized window resumes the editor. Use the microphone's keyboard menu for **Conversation**, saved messages, **Start live voice** and recording input. Short directions use the same parser from the microphone, a WAV question and the text field.

### Library and editing

- The left index filters saved titles, scripts and voices. Selecting a row shows the excerpt on the right or below the index on phones. Examples are labeled separately and never counted as saved work. Choose **New** for a blank script, **Open script** to resume, or **.txt** for a portable text copy.
- Save the script with the disk icon or say “Save script.” A successful render also saves the script, voices, pace and speaker turns. Editing a saved item creates a separate version when saved. **Remove** requires review and affects that browser's entry and tab audio only.
- The owner opens the encrypted IndexedDB index through an authenticated, non-cacheable workspace operation. The server derives a separate subkey for this owner and purpose. It never sends the connector secret. The browser imports the subkey for AES-GCM and clears its working state on sign-out. Each item uses a fresh IV and its ID as authenticated data. Library records never enter conversation history.
- The index is specific to the site, signed-in owner and browser profile. Clearing site data, ending a private session or changing the owner or connector key can make the old index unavailable. Export important scripts before rotation. Earlier versions kept no durable index, so expired recordings cannot be imported automatically.
- WAVs stay in memory for 30 minutes in the current tab. Use **Download WAV** before reloading or closing the tab. After expiration, open the indexed script to render again. If browser storage is unavailable the UI reports tab-only storage.
- Narration supports 0.6× to 1.5× and 10,000 characters. Podcasts have two to five speakers. Choose a voice in each speaker’s dropdown. Press the small play button to preview it, or select the name to rename the speaker and search voices. The selector beside each line assigns the speaker. Changing a voice affects that speaker’s lines throughout the script.
- Story starts with a narrator. Add up to four characters with **+**. Use **Add scene** to start another scene and **Add line** to add dialogue to the selected scene. The cross beside a later scene title merges its lines into the previous scene. Scene titles appear in the excerpt and timestamps and are never spoken.
- Podcast and Story each support up to 40 speaking turns and 10,000 script characters including labels. Enter adds a turn, Shift+Enter continues the same turn. The timeline seeks to the actual speaking boundaries.
- Import a plain text file using a name and colon for each speaker. In Podcast, use names already in the cast. In Story, start scene headings with `# `. Unlabeled prose goes to the narrator. Story imports recognize named characters and reuse voices for matching names. Use two leading spaces to continue a line. Text exports retain names and scenes. Voice assignments stay in the browser Library.
- Try “Find scripts about solar glass,” “Next creation,” “Open this script,” “New podcast,” “Set guest voice to David,” “Switch to narration,” “Set the speed to 1.2,” “Generate audio,” “Play audio” and “Download WAV.” Generation opens a review. Approval stays on the screen so an unrelated phrase cannot spend credits.

### Story example

```text
# The signal
Narrator: A light blinked across the lake.
Eli: Three flashes. That was our code.
# The crossing
Narrator: At dawn, a paper boat reached the shore.
```

Try “New story,” “Add a character named Eli,” “Use David for Eli,” “Add a scene called The signal,” “Add a line for Eli saying I see it,” “Previous scene,” “Show my stories” or “Generate story.” Voice and text share these commands. **Draft with Ava** offers an optional, separately requested writing step. Review the proposed script before using it.

### Speech and cost

**Use Jupiter · Free** uses the installed Microsoft Zira Desktop and David Desktop voices. Blank scripts use these two voices by default. Casts of more than two can reuse voices. When studio voices are selected, the free option preserves existing local assignments and shows the proposed substitutions before rendering. The existing signed connection sends short passages to `bridge/local_speech.py`, which supplies plain text on stdin to Windows speech synthesis. No new service or software is required on this Jupiter installation. Each reply carries at most 15 seconds of mono PCM in a WAV. Longer text splits into smaller passages, and the browser assembles one 24 kHz WAV. Remote speech replies travel in individually authenticated parts of up to 120,000 base64 characters. This keeps even a full passage below the [Realtime broadcast limit](https://supabase.com/docs/guides/realtime/limits) per message. The server checks the request ID, expiry, offset and total length before returning one complete WAV. The direct loopback route still uses one reply. Release `api/_lib/relay.js` with the web app and update the existing adapter with `bridge/jupiter.py`, `bridge/local_speech.py` and `bridge/relay.py`. A failed local request stops without calling a cloud model.

Studio voices, cloud voice samples, script writing and optional narration word timestamps can use AI credits. The server verifies the owner before dispatch. Repeated identical turns can reuse audio for up to 30 minutes in the current tab, including completed turns after an interruption. A changed line needs only its own new request while the others remain cached. Podcast and Story timestamps come directly from the rendered clips. Connecting Live voice remains a separate explicit choice. The chat and provider services have their own usage terms.

## Jupiter connections

Choose **Settings → Connections** or open [Connections](https://jupiter-voice-studio.vercel.app/#connections). Sign in as the Studio owner. Select a profile and service. Studio checks existing Google grants automatically. **Connected** means the provider answered a read for that profile. Choose **Check now** for results. A working grant needs no new consent.

| Service | Available read | Example conversation input |
| --- | --- | --- |
| Calendar | First ten primary calendar events today, tomorrow or over the next seven days in Jupiter local time | `/calendar tomorrow` |
| Drive | Eight recently modified matching names | `/drive invoice` |
| Gmail | Desktop focus and split reading. Manual search returns up to five headers and supports Gmail search syntax | `/inbox is:unread` |
| Google Contacts | Saved names, organizations, email addresses and phone numbers on Workspace | Use Ask Ava on Home |
| YouTube | Selected channel's public video count and five recent owner-visible uploads | `/youtube` |
| Cloud Storage | Eight objects in the shared image library by case-sensitive prefix, independent of profile | `/images roofing/` |

The default profile is Workspace. Choose a different one before a lookup. Profile and voice selections last until logout or reload. Only the selected profile is used for Google reads. The storage library is shared. No send, edit, delete or publish tools exist. Any future write must preview its exact target and content and require separate owner approval before execution.

### Email focus view

Home opens quietly. Sign in as the owner, select **Workspace** in **Settings → Connections**, and press the main **Ask Ava** microphone. Speak after “Listening” appears. You can also open the text control by the microphone and press Enter. These two inputs share the same short-command parser.

| Ask Ava | On the desktop |
| --- | --- |
| “Check my emails” | Open the newest unread inbox message and preview the next three |
| “Show my contacts” | Open the saved address book without opening email |
| “Show my top five emails” | Limit the queue to the newest five inbox messages, including read mail |
| “Pin this email” | Hold this message in place for the next selection |
| “Pin this one and bring up the next one beside it” | Pin and open the next message together |
| “Next email” or “Previous email” | Cycle through the queue, skipping the pin |
| “Unpin” or “Single view” | Keep the current message and release the pin |
| “Scroll down” or “Scroll up” | Move through the current message |
| “Check my calendar and my unread emails” | Show a calendar summary beside a short mail queue |
| “Minimize email” or “Close my inbox” | Pause updates or clear mail from this tab |

Roll the mouse wheel down for the next email or up for the previous one. The wheel cycles through the current selection, skipping a pinned message. When you roll quickly, the reader previews available headers and loads the body where you stop. Follow-ups such as “Only this sender” use the email you land on. Hold **Shift** while rolling to scroll text inside a message. You can also expand a message and scroll normally.

Use the arrow keys, arrows beside the count or a preview to change the active message. **Split view** pins the current email and advances. On narrow screens the pinned email becomes a compact header above the active email. Tap its expand control to read it. Escape restores the layout, clears a highlight or closes the reader.

**Draft reply** is a temporary local note per email. Copy the text before closing the reader or leaving the tab. **Check calendar** reads the selected period. **Snooze** sets a message aside locally for ten minutes. Restore it early with the on-screen control. These actions leave Gmail and Calendar unchanged. Opening a message does not mark it read. Attachment names are shown for reference.

#### Prepared mail

Say **“Check my emails”** or type it under Ask Ava. Select the unread count to narrow the current page. “Which emails need a reply?”, “What needs my attention?”, “Show emails for review” and “Show routine emails” do the same thing. Hover over a badge or a preview for a short extract. Say “Show all unread” to reset. The categories are suggestions. They never change Gmail labels or send a reply.

The existing Jupiter connector checks the verified Workspace inbox about every 30 seconds while the Windows user is signed in and online. It processes new or changed unread messages, reconciles removals and replaces a single encrypted page in the Studio Supabase project. The inbox remains closed until asked. **Refresh open inbox** only controls the open reader.

The local agent uses Gmail labels and text rules for immediate sorting. When available, the existing offline Gemma runner can refine ambiguous messages one at a time using a short, redacted excerpt. Only an allowed label is accepted. The model has no tools. Preparation and these desktop commands make no paid AI calls. Opt-in live conversation and other existing generation features are separate.

#### Narrow the unread inbox

Try “Hide promotions”, “Only from Nina”, “Just today”, then “Undo”. Select a filter to clear it. “Light up this sender” counts matches and highlights visible matches. “Keep those” applies the filter. “Clear lights” removes the highlight. Other choices include “Only this sender”, “Hide this sender”, “Only important ones”, “With attachments”, “Only starred”, “About invoices”, “Primary”, “Yesterday”, “This week” and “Last ten days”. Time filters use Jupiter's clock. The email week starts on Monday.

Each page holds up to 500 IDs. A plus after the count means another page is available. Say “Next page” or “Previous page”. A numbered request can ask for one to five emails. **Settings → Refresh open inbox** controls minute-by-minute checks while the first unread page is open on the visible desktop. Minimizing pauses checks. Closing the reader, changing page or profile, leaving the tab or signing out clears the reader and local drafts. A new session starts without mail on screen.

#### What the reader uses

The first unread page can include up to 500 IDs, a page cursor and prepared messages. Only an authenticated Workspace desktop request can receive prepared text. It lives in tab memory until the reader clears. The wheel, previews, pin and category picker reuse the current page. A refresh with the same revision checks the timestamp without retransmitting the page. A missing, unreadable or stale page (over three minutes since a successful check) falls back to the live reader. Sorting requires a fresh prepared page.

Gmail searches, numbered requests including read mail, later pages and overflow use the existing live reads. `mail-focus` retrieves one message and up to three preview headers. Both paths check inbox labels and use the same inert text extraction. Text is capped at 20,000 UTF-8 bytes per message. No attachment content, remote images or active markup enter the page. The prepared payload is bounded to 1.9 MB before compression. Messages that do not fit remain accessible by ID.

### Contacts in Email

The address book sits below the next and previous arrows. On small screens or when the calendar takes that space, use the Contacts icon in the email toolbar. Expand the panel for a larger list. The wheel scrolls the list independently. Search by name, organization, email or phone. Select a row to see the details, copy a value or filter unread mail by a saved address. The filter keeps your other selections. Undo restores the previous filter.

The list loads separately from the reader through Jupiter. The Google People API returns saved contacts for Workspace in first-name order. It excludes directory and suggested contacts. Studio reads up to eight email addresses and eight phone numbers per person. Very large lists offer **Load more contacts**. Search covers the loaded entries. A failed contact lookup leaves mail usable. Retry or check **Settings → Connections → Google Contacts**. If the provider requires consent, use the existing Google sign-in flow on Jupiter.

Contact details stay in memory while the reader or standalone address book is open. Closing or minimizing the reader, hiding the tab, changing profiles and signing out clear the list. No contact table or additional background task is required. The list does not enter chat history, prepared inbox storage or the Live tool response. Selecting **Unread mail** sends the chosen address as a Gmail sender filter. Studio never edits contacts or sends email.

### Ask by voice or text

The icon-only microphone uses Jupiter's local recognizer. The nearby menu also offers **Start live voice** and **Ask with a recording**. The short commands above work without Gemini and never fall back to it. A typed question skips microphone capture and transcription. The full unread view and its navigation commands belong to the desktop. Conversation and Connections keep their short results. Opt-in Gemini Live receives short Gmail results and shows headers in the reader. Use **Read email** to load the focused message privately on the desktop.

**Ask Jupiter** in Connections listens for one short English question and shows the answer on screen. For example, ask “What’s on my calendar today?”, “Check my emails”, “Any new emails in my inbox?” or “Check my calendar tomorrow and my unread emails.” Calendar defaults to today. “This week” covers the next seven days. New or unread means up to five unread inbox headers. Only the Workspace profile offers Gmail. Other profiles never fall back to another mailbox.

Allow the microphone and speak after “Listening” appears. Recording stops after a short silence. The time limit for mic and WAV questions is 24 seconds in an active campaign and six seconds elsewhere. Cancel, close the panel or leave the tab to stop recording. The paperclip accepts a WAV question at least 0.3 seconds long, up to 2 MB. The browser sends only normalized mono samples through the authenticated Studio server and encrypted relay to Jupiter. The adapter transcribes them in memory using an existing local English model. The browser matches a limited set of phrases before making a separate read. An unsupported phrase shows a retry prompt. This path makes no Gemini requests and writes no audio, questions or answers to Studio history. Supported questions also work when typed in Vibe. Other free-form Vibe chat can use Gemini and save history.

**Live voice** remains available for conversation and spoken answers. In Connections, enable **Allow live voice to read these services** and select **Start voice**. Try “What’s on my calendar tomorrow?” or “Find Drive files with invoice in the name.” Stop voice before changing profiles. Gemini Live has separate provider usage and privacy terms. Keep this option off to use Ask Jupiter alone.

### Connect or renew Google access

**Connect with Google** and **Reconnect with Google** initiate consent for the selected service. The installed client opens the Windows default browser **on Jupiter**, even if you pressed the button on another device. Choose the matching identity and channel. Complete consent within five minutes or select **Cancel sign-in**. Studio owner sign-in is separate. Voice tools cannot start OAuth.

The adapter uses a random loopback callback, state, PKCE S256 and the selected service's read scope plus OpenID and email. Drive requests metadata, Calendar requests event reads, Contacts requests `contacts.readonly`, YouTube requests channel reads and Gmail requests read access for search. The manual Gmail search returns headers. The owner’s desktop reader can also retrieve message text. The adapter checks the new grant, identity, provider response and applicable channel before saving a Windows-protected Studio grant. Existing DOT grants remain intact. Denied, mismatched or expired attempts leave the previous grant in place. Shared images use the existing Vault connector.

### Transport and privacy

Jupiter must be awake, online and signed in with the Windows user holding the grants. Other devices can use the hosted site. The adapter makes an outbound WebSocket connection to the existing Studio Supabase Realtime project. The server checks the confirmed owner and trusted role before signing each operation for 45 seconds. The adapter separately authenticates to obtain only the project's publishable Realtime settings. This handshake cannot authorize user requests.

Broadcasts use an opaque topic and AES-256-GCM with separate request and response keys. The topic alone grants no access. The adapter checks the signature, expiry, in-memory replay cache, account and service allowlist. The live relay uses no public tunnel or Google credential on Vercel. Prepared unread mail uses the separate table described below. Manual lookups do not enter Vibe history. Opting into voice sends requested results to Gemini. Spoken summaries can enter saved conversation history.

If remote access fails, **Try again** in Connections reconnects. On Jupiter, **Use this computer** provides a direct fallback. Allow local network access if prompted. Only the production origin can use the loopback HTTP adapter at 127.0.0.1 port 47631. Both paths use the same provider checks.

### Operation and recovery

The existing user Startup shortcut runs `.venv\Scripts\pythonw.exe -B jupiter.py` in `%LOCALAPPDATA%\AI-Studio`. Use Python 3.12 and install `bridge/requirements.txt` into its private virtual environment. To update, stop only this adapter, copy the Python modules from `bridge/` into that directory and relaunch the shortcut. Include `api/_lib/relay.js` with the Vercel functions. Verify remote and direct reads. To roll back, restore the previous adapter from Git and promote its matching deployment on the existing project. Preserve all grants.

Include `quick-voice.js` in the web deployment and `bridge/recognize.py` alongside the other installed adapter modules. Ask Jupiter reuses the existing `%LOCALAPPDATA%\ZeusASR\venv\Scripts\python.exe` with faster-whisper and NumPy and the cached `Systran/faster-whisper-tiny.en` snapshot under `~/.cache/huggingface/hub`. Its vocabulary hint includes the audio modes and the installed voice names to help distinguish Zira from “zero.” The isolated CPU worker processes one clip at a time, times out after 20 seconds and never downloads a model. If the runtime or cache is missing, manual lookups and Gemini Live remain independent. Update the adapter before releasing the web app. Existing signed requests remain compatible.

Keep these local files and all Windows-protected Studio renewals outside Git and deployment bundles.

- `accounts.json` maps workspace, stacks and creator to verified label and email fields, plus channel for YouTube profiles. Recheck the provider before changing a mapping.
- `bridge.dpapi` contains 32 random bytes protected for the Windows user by DOT's account_store.protect. Rotate together with the base64 encoding of those bytes in the production-only sensitive Vercel setting AI_STUDIO_BRIDGE_KEY. Redeploy after rotation.
- Existing DOT/OS account_store and cloud_storage modules access Windows-protected OAuth grants and the Pantheon Vault connector. No Google credentials are needed on Vercel. Preview deployments intentionally lack the bridge key.

#### Enabling the prepared inbox

1. Verify the existing Studio project, confirmed owner, trusted role and current database policies. In a single transaction set `app.studio_owner` locally to the configured owner email with a bound parameter, then run `database/ai-studio-inbox.sql` once. The migration aborts on an existing table or missing/ambiguous owner. It leaves Vibe, authorization roles and existing data untouched. Verify the row and RLS before committing.
2. Deploy `api/_lib/inbox.js` with the workspace server and updated reader. Signed sync requests can only replace, resume, refresh or clear the one ciphertext. The writer key stays inside the Vercel server. Owner reads use the user's token and row policy. The connector seals compressed data under a distinct key derived from the existing bridge key. Conditional writes reject older timestamps. No mail goes into chat history through this path.
3. With the adapter stopped, install `bridge/mail_agent.py` with the matching connector modules. Create the empty opt-in file `prepare-unread.enabled` in the connector directory and restart the existing shortcut. This uses the same Gmail identity and startup process. There is no additional scheduler. Confirm a fresh count and a second check without a new body read.
4. Gmail history cursors recover after a restart. Expired history triggers a new first-page read. Failed checks back off to five minutes. A recognized authorization failure requests a cache clear. On disconnection, stale data stops serving after three minutes. The encrypted row remains until cleared or replaced. To disable preparation remove the opt-in file and restart the adapter. To purge the prepared copy, clear the three cache fields to their defaults on the single row as database administrator with the adapter stopped. Leave the owner binding and other tables intact. The previous connector and deployment ignore this table.

For an unavailable connector, check the signed-in user, adapter process, system clock, WebSocket reachability and provider grant.

The existing narration, writing and transcription endpoints do not currently enforce per-user usage limits.

## Optional local help on Jupiter

For development, an agent with access to Jupiter can use the existing helpers in the desktop `DOT/OS` checkout. They run separately from AI Studio, Vercel and the hosted agent. No local model is required to build or run the app.

1. Start with Git search and the checks below. If the right file is unclear, use `local_embeddings/bge.py` with its own Python environment and a reviewed list of up to 100 tracked code or test filenames. Split words at hyphens and underscores for matching. Inspect the suggested files before editing.
2. For a second opinion, give `local_coder/qwen_local.py` one small synthetic example, such as two date commands on opposite sides of a leap-year boundary. Check its answer against the intended behavior and write a regression test. Never execute generated output directly.
3. Coordinate one local inference at a time across agents. Both helpers share the Gemma lock. If busy, continue other work. See each helper's README for invocation.

BGE can echo inputs and Qwen temporarily writes its prompt to disk. Keep secrets, client records, messages, raw logs and unreviewed file contents out of both tools.

The [local evaluation guide](tests/local_models/README.md) covers fitting small classifiers for test selection and command examples on Jupiter. The ordinary suite checks the reviewed commands directly without loading the models.

## Checks

Use Node.js and Python with Playwright, Chromium and the bridge requirements. Run these checks from this directory.

For a display handoff, `python -B tests/check_laptop.py` checks the source offline. On the tower, add `--jupiter` to compare installed connector modules without starting the service. Use `--live` to compare the public web files and Roku ZIP. A mismatched channel fails the check and lists changed files. This does not inspect the installed TV app.

On Jupiter, `python -B -X utf8 tests/test_screens.py --local-voice` also exercises the regular microphone button with synthetic audio. It needs the Windows David desktop voice, the existing ZeusASR runtime and the cached English speech model. The browser uses a test origin and simulated displays. No live mic, credentials, downloads or paid inference are needed. Run the default test below on other machines.

```sh
node tests/test_vibe_workspace.js
python -B -X utf8 tests/test_personality.py
node tests/test_personality_api.js
node tests/test_screen_intent.js
node tests/test_screen_api.js
python tests/test_screen_pair.py
python tests/test_screen_content.py
python tests/test_screen_view.py
node --test docs/general-screens/boxes.test.cjs
python -B -X utf8 tests/test_resting_desktop.py
python -B -X utf8 tests/test_resting_cards.py
python -B -X utf8 tests/test_resting_tablet.py
python tests/test_screen_receiver.py
python tests/test_screens.py
python tests/test_screen_presence.py
python tests/test_display_release.py
python tests/test_screen_contacts.py
python -B -X utf8 tests/test_tablet_home.py
python -B -X utf8 tests/test_tablet_campaign.py
python -B -X utf8 tests/test_tablet_roundtrip.py
python -B -X utf8 tests/test_tablet_cli.py
python -B -X utf8 tests/test_tablet_external.py
python tests/test_ava_install.py
node tests/test_tickets.js
node tests/test_prepared_inbox.js
node tests/test_relay.js
node tests/test_voice_commands.js
node tests/test_sessions.js
node tests/test_audio_owner.js
node tests/test_audio_scripts.js
node tests/test_cabinet.js
node tests/test_campaign_commands.js
node tests/test_campaign_analysis.js
node tests/test_campaign_discovery.js
node tests/test_campaign_intent.js
node tests/test_campaign_plan.js
node tests/test_campaign_followups.js
node tests/test_campaign_metrics.js
node tests/test_campaign_voice.js
node tests/test_campaigns.js
node tests/test_seo.js
python tests/test_search_console.py
python tests/test_rank_provider.py
python tests/test_rank_refresh.py
python tests/test_google_consent.py
python tests/test_dictation.py
python tests/test_cabinet_files.py
python tests/test_speech_relay.py
python tests/test_mail_headers.py
python tests/test_mail_agent.py
python tests/test_mail_session.py
python tests/test_unread_inbox.py
python tests/test_mail_center.py
python tests/test_quiet_voice.py
python tests/test_connections.py
python tests/test_desktop_cards.py
python tests/test_audio_studio.py
python tests/test_cabinet_ui.py
python tests/test_campaign_ui.py
python tests/test_campaign_seo.py
python tests/test_campaign_layout.py
python tests/test_campaign_research.py
python tests/test_campaign_inquiry.py
python tests/test_campaign_discovery.py
python tests/test_campaign_priority.py
python tests/test_campaign_movement.py
node tests/test_briefing_intent.js
node tests/test_campaign_briefing.js
python tests/test_project_briefing.py
node tests/test_day_overview.js
node tests/test_day_portfolio.js
node tests/test_day_context.js
node tests/test_opportunity_desk.js
node tests/test_study_board.js
node tests/test_radar_data.js
python tests/test_market_signals.py
python tests/test_market_radar.py
python tests/test_radar_ui.py
python tests/test_cabinet_rooms.py
python tests/test_day_overview.py
python tests/test_campaign_plan.py
python tests/test_campaign_videos.py
python tests/test_campaign_voice_ui.py
python tests/test_campaign_export.py
```

The audio browser suite can use the installed desktop voices by setting `STUDIO_TEST_SPEECH` to `windows`. It also accepts `STUDIO_TEST_SITE` to check deployed static assets. All cloud operations still use fixtures. Preview deployments intentionally omit production credentials.

These tests mock network services and microphone input. They do not establish that a physical microphone, speakers or a real provider session works on another machine. For a live check, sign in as the owner, select the Workspace profile, and use Ask Jupiter to compare today's calendar and unread mail to Check now. Verify that the recording indicator clears, that an unrecognized question performs no read, and that no results appear in saved history. Use only authorized speech samples and keep test recordings out of Git.
