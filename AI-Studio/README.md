# AI Studio

The existing AI Studio web app, packaged alongside—but separate from—the original desktop DOT application in this repository. The current production site is <https://jupiter-voice-studio.vercel.app/>.

The application provides a minimal workspace, a floating dock, the DOT conversation interface, Gemini Live voice, script writing, narration, podcasts, voice samples, audio downloads and an owner account. Vibe conversation history is stored in Supabase. Browser-generated audio is temporary and must be downloaded to retain it.

## Project layout

- `index.html`, `style.css`, `os.css` and the JavaScript files: browser interface and audio tools.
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

Keep actual values in an approved secret store, never in Git, client code or chat. The production project already has its own configuration. Vibe expects an authenticated, confirmed Supabase user whose email matches the configured owner and whose trusted app metadata contains the `super_admin` role. The example SQL contains an owner placeholder: review the current database and its policies before using it, and never blindly apply it to an existing database.

The current email sign-in link redirects to the existing production URL in `api/workspace.js`. Moving the app to another hostname requires reviewing that redirect, the Supabase allowed redirect URLs, and the endpoint origin checks. Do not reuse this configuration unchanged for a different host.

## Settings and sign-in

Use the gear in the dock for **Settings**. The owner can sign in with a password or an email link. The server checks the confirmed email and trusted role. It keeps the current browser session in Secure, HttpOnly, SameSite=Strict host cookies. The renewal cookie lasts up to 30 days from the last renewal, subject to Supabase session limits and revocation. After sign-in Studio verifies that the browser kept the session. On refresh or in another tab, Studio checks for an existing session. If a tab missed a login notification, Ask Ava checks again before showing the sign-in form. Failure to load the conversation offers a retry without asking for a new password. Clearing site data or ending a private browsing session removes it.

The old app kept only a short-lived access grant. A valid old tab can migrate until that grant expires. Sign in once with this version to enable renewal. **Sign out** in Settings or Vibe clears this browser's session and alerts other open Studio tabs on the same origin. Other devices keep their own sessions.

`session.js` removes email credentials from the URL fragment and serializes renewal across tabs where Web Locks are available. `api/_lib/session.js` checks the owner for every protected operation. Only a pre-dispatch 401 can trigger a single retry. Keep both files in the deployment and never cache workspace API responses.

## Jupiter connections

Choose **Settings → Connections** or open [Connections](https://jupiter-voice-studio.vercel.app/#connections). Sign in as the Studio owner. Select a profile and service. Studio checks existing Google grants automatically. **Connected** means the provider answered a read for that profile. Choose **Check now** for results. A working grant needs no new consent.

| Service | Available read | Example Vibe input |
| --- | --- | --- |
| Calendar | First ten primary calendar events today, tomorrow or over the next seven days in Jupiter local time | `/calendar tomorrow` |
| Drive | Eight recently modified matching names | `/drive invoice` |
| Gmail | Five inbox senders, subjects and unread flags. Supports Gmail search syntax | `/inbox is:unread` |
| YouTube | Selected channel's public video count and five recent owner-visible uploads | `/youtube` |
| Cloud Storage | Eight objects in the shared image library by case-sensitive prefix, independent of profile | `/images roofing/` |

The default profile is Workspace. Choose a different one before a lookup. Profile and voice selections last until logout or reload. Only the selected profile is used for Google reads. The storage library is shared. No send, edit, delete or publish tools exist. Any future write must preview its exact target and content and require separate owner approval before execution.

### New mail bubbles

While the signed-in Overview desktop is visible, the Workspace profile checks for the five newest unread Gmail inbox messages about once a minute. It also checks when the desktop reopens. Each envelope opens three separate pills for the sender name, email address and subject. On the right edge, they fan out to the left of the chosen envelope. On narrow screens they open below the envelopes. Select it again, click outside or press Escape to close. This does not mark mail read. **Settings → New mail bubbles** switches the feature off for this browser.

The read-only `mail-bubbles` request uses the existing Workspace Gmail grant. Jupiter compares the latest unread IDs and skips the header fetch if the list is unchanged. A change requests only From, Subject and label metadata. Messages never go to Gemini or saved history. Headers stay in memory and clear when leaving the desktop, changing profile, hiding the tab or signing out. There is no background notification service. Deploy the compatible `bridge/jupiter.py` before the web UI and include `mail-bubbles.js` in the site.

### Ask by voice or text

Press the main **Ask Ava** microphone on the desktop and speak when it says **Listening**. Try “Check my calendar and my unread emails.” There is no need to open Connections first. This uses the same short, locally recognized questions as Ask Jupiter. The default profile is Workspace. Other profiles can be selected in Connections.

Ask “Show me my top 5 emails.” Up to five envelope bubbles fly out from the microphone, newest on the left. A mint dot means unread. Select a bubble to drop three separate pills from that envelope. The sender name and email address appear side by side above the subject, stacking on narrow screens. Choose another bubble to switch messages, or select the same one, click outside or press Escape to close the pill. This works even when **New mail bubbles** is off. Calendar events still appear on individual cards.

**Gather** hides the results. Use **Show** above the microphone to bring them back. The × in the sender name pill or an event card dismisses that item from the desktop. The × beside Gather clears all results. These controls only affect the display. Switching tabs, profiles or workspace pages, starting a new question, and signing out also clear the desktop results. The layout stacks on small screens and respects reduced motion.

For a silent check, open the arrow beside **Ask Ava**, type “Show me the top 5 emails from my inbox” and press Enter or tap the send arrow. The text goes through the same command parser and displays the same bubbles and cards as a spoken request. It skips microphone capture and transcription. The desktop sends only the lookup parameters to Studio and never falls back to Gemini or saves the question to history. Vibe also recognizes these requests and shows a text list in the conversation.

“Top” means newest first. You can ask for one to five results, including “Show my last two unread emails.” Studio limits the display to the requested count from the existing five-header Gmail read. Checking the inbox leaves read status unchanged.

The arrow also offers **Start Gemini Live** and **Ask with a recording**. Short questions never automatically switch to Gemini. Gemini Live uses the existing voice session and only receives Jupiter lookups if the owner has enabled them. Those voice tools show Calendar cards and Gmail bubbles on the same desktop.

**Ask Jupiter** in Connections listens for one short English question and shows the answer on screen. For example, ask “What’s on my calendar today?”, “Check my emails”, “Any new emails in my inbox?” or “Check my calendar tomorrow and my unread emails.” Calendar defaults to today. “This week” covers the next seven days. New or unread means up to five unread inbox headers. Only the Workspace profile offers Gmail. Other profiles never fall back to another mailbox.

Allow the microphone and speak after “Listening” appears. Recording stops after a short silence or six seconds. Cancel, close the panel or leave the tab to stop recording. The paperclip accepts a WAV question lasting 0.3 to 6 seconds, up to 2 MB. The browser sends only normalized mono samples through the authenticated Studio server and encrypted relay to Jupiter. The adapter transcribes them in memory using an existing local English model. The browser matches a limited set of phrases before making a separate read. An unsupported phrase shows a retry prompt. This path makes no Gemini requests and writes no audio, questions or answers to Studio history. Supported questions also work when typed in Vibe. Other free-form Vibe chat can use Gemini and save history.

**Gemini Live** remains available for conversational voice and spoken answers. Enable Gemini Live reads in Connections and select **Start voice**. Try “What’s on my calendar tomorrow?” or “Find Drive files with invoice in the name.” Stop voice before changing profiles. Gemini Live has separate provider usage and privacy terms. Keep this option off to use Ask Jupiter alone.

### Connect or renew Google access

**Connect with Google** and **Reconnect with Google** initiate consent for the selected service. The installed client opens the Windows default browser **on Jupiter**, even if you pressed the button on another device. Choose the matching identity and channel. Complete consent within five minutes or select **Cancel sign-in**. Studio owner sign-in is separate. Voice tools cannot start OAuth.

The adapter uses a random loopback callback, state, PKCE S256 and the selected service's read scope plus OpenID and email. Drive requests metadata, Calendar requests event reads, YouTube requests channel reads and Gmail requests read access for search. Gmail results include headers only. The adapter checks the new grant, identity, provider response and applicable channel before saving a Windows-protected Studio grant. Existing DOT grants remain intact. Denied, mismatched or expired attempts leave the previous grant in place. Shared images use the existing Vault connector.

### Transport and privacy

Jupiter must be awake, online and signed in with the Windows user holding the grants. Other devices can use the hosted site. The adapter makes an outbound WebSocket connection to the existing Studio Supabase Realtime project. The server checks the confirmed owner and trusted role before signing each operation for 45 seconds. The adapter separately authenticates to obtain only the project's publishable Realtime settings. This handshake cannot authorize user requests.

Broadcasts use an opaque topic and AES-256-GCM with separate request and response keys. The topic alone grants no access. The adapter checks the signature, expiry, in-memory replay cache, account and service allowlist. No public tunnel, new database table or Google credential on Vercel is needed. The server processes results in memory. Manual lookups do not enter Vibe history. Opting into voice sends requested results to Gemini. Spoken summaries can enter saved conversation history.

If remote access fails, **Try again** in Connections reconnects. On Jupiter, **Use this computer** provides a direct fallback. Allow local network access if prompted. Only the production origin can use the loopback HTTP adapter at 127.0.0.1 port 47631. Both paths use the same provider checks.

### Operation and recovery

The existing user Startup shortcut runs `.venv\Scripts\pythonw.exe -B jupiter.py` in `%LOCALAPPDATA%\AI-Studio`. Use Python 3.12 and install `bridge/requirements.txt` into its private virtual environment. To update, stop only this adapter, copy the Python modules from `bridge/` into that directory and relaunch the shortcut. Include `api/_lib/relay.js` with the Vercel functions. Verify remote and direct reads. To roll back, restore the previous adapter from Git and promote its matching deployment on the existing project. Preserve all grants.

Include `quick-voice.js` in the web deployment and `bridge/recognize.py` alongside the other installed adapter modules. Ask Jupiter reuses the existing `%LOCALAPPDATA%\ZeusASR\venv\Scripts\python.exe` with faster-whisper and NumPy and the cached `Systran/faster-whisper-tiny.en` snapshot under `~/.cache/huggingface/hub`. The isolated CPU worker processes one clip at a time, times out after 20 seconds and never downloads a model. If the runtime or cache is missing, manual lookups and Gemini Live remain independent. Update the adapter before releasing the web app. Existing signed requests remain compatible.

Keep these local files and all Windows-protected Studio renewals outside Git and deployment bundles.

- `accounts.json` maps workspace, stacks and creator to verified label and email fields, plus channel for YouTube profiles. Recheck the provider before changing a mapping.
- `bridge.dpapi` contains 32 random bytes protected for the Windows user by DOT's account_store.protect. Rotate together with the base64 encoding of those bytes in the production-only sensitive Vercel setting AI_STUDIO_BRIDGE_KEY. Redeploy after rotation.
- Existing DOT/OS account_store and cloud_storage modules access Windows-protected OAuth grants and the Pantheon Vault connector. No Google credentials are needed on Vercel. Preview deployments intentionally lack the bridge key.

Do not change Supabase schema or owner roles for this feature. For an unavailable connector, check the signed-in user, adapter process, system clock, WebSocket reachability and provider grant.

The existing narration, writing and transcription endpoints do not currently enforce per-user usage limits.

## Checks

Requires Node.js and Python with Playwright and its Chromium browser installed. From this directory:

```sh
node tests/test_vibe_workspace.js
node tests/test_tickets.js
node tests/test_relay.js
node tests/test_voice_commands.js
node tests/test_sessions.js
python tests/test_google_consent.py
python tests/test_dictation.py
python tests/test_mail_headers.py
python tests/test_mail_bubbles.py
python tests/test_quiet_voice.py
python tests/test_connections.py
python tests/test_desktop_cards.py
```

These tests mock network services and microphone input. They do not establish that a physical microphone, speakers or a real provider session works on another machine. For a live check, sign in as the owner, select the Workspace profile, and use Ask Jupiter to compare today's calendar and unread mail to Check now. Verify that the recording indicator clears, that an unrecognized question performs no read, and that no results appear in saved history. Use only authorized speech samples and keep test recordings out of Git.
