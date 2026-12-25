# AI Studio

The existing AI Studio web app, packaged alongside—but separate from—the original desktop DOT application in this repository. The current production site is <https://jupiter-voice-studio.vercel.app/>.

The application provides a minimal workspace, a floating dock, the DOT conversation interface, Gemini Live voice, script writing, narration, podcasts, voice samples, audio downloads and an owner account. Vibe conversation history is stored in Supabase. Browser-generated audio is temporary and must be downloaded to retain it.

## Project layout

- `index.html`, `style.css`, `os.css`, `hud.css` and the JavaScript files provide the browser interface and audio tools.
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
| Gmail | Desktop focus and split reading. Manual search returns up to five headers and supports Gmail search syntax | `/inbox is:unread` |
| YouTube | Selected channel's public video count and five recent owner-visible uploads | `/youtube` |
| Cloud Storage | Eight objects in the shared image library by case-sensitive prefix, independent of profile | `/images roofing/` |

The default profile is Workspace. Choose a different one before a lookup. Profile and voice selections last until logout or reload. Only the selected profile is used for Google reads. The storage library is shared. No send, edit, delete or publish tools exist. Any future write must preview its exact target and content and require separate owner approval before execution.

### Email focus view

Home opens quietly. Sign in as the owner, select **Workspace** in **Settings → Connections**, and press the main **Ask Ava** microphone. Speak after “Listening” appears. You can also open the text control by the microphone and press Enter. These two inputs share the same short-command parser.

| Ask Ava | On the desktop |
| --- | --- |
| “Check my emails” | Open the newest unread inbox message and preview the next three |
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

#### Narrow the unread inbox

Try “Hide promotions”, “Only from Nina”, “Just today”, then “Undo”. Select a filter to clear it. “Light up this sender” counts matches and highlights visible matches. “Keep those” applies the filter. “Clear lights” removes the highlight. Other choices include “Only this sender”, “Hide this sender”, “Only important ones”, “With attachments”, “Only starred”, “About invoices”, “Primary”, “Yesterday”, “This week” and “Last ten days”. Time filters use Jupiter's clock. The email week starts on Monday.

Each page holds up to 500 IDs. A plus after the count means another page is available. Say “Next page” or “Previous page”. A numbered request can ask for one to five emails. **Settings → Refresh open inbox** controls minute-by-minute checks while the first unread page is open on the visible desktop. Minimizing pauses checks. Closing the reader, changing page or profile, leaving the tab or signing out clears the reader and local drafts. A new session starts without mail on screen.

#### What the reader uses

`unread-list` returns inbox IDs and a page cursor. `mail-focus` uses the existing Workspace Gmail read grant. Jupiter checks inbox labels again, retrieves one message and requests only headers for up to three upcoming previews. The reader keeps a small window of recent headers in memory for backward navigation. It displays inert text, limited to 20,000 UTF-8 bytes or a shorter preview for oversized messages. It does not load remote images, open attachments or execute incoming markup. Mail content and pins stay in memory. The pin is local to the current selection.

Deploy `bridge/jupiter.py` and `bridge/mail_content.py` together before the web UI. The older header and bubble reads remain available for rollback. The reader uses `mail-center.js` and `mail-center.css`. Calendar-only questions keep their event cards.

### Ask by voice or text

The main **Ask Ava** button uses Jupiter's local recognizer. The nearby menu also offers **Start live voice** and **Ask with a recording**. The short commands above work without Gemini and never fall back to it. A typed question skips microphone capture and transcription. The full unread view and its navigation commands belong to the desktop. Vibe and Connections keep their short results. Opt-in Gemini Live receives short Gmail results and shows headers in the reader. Use **Read email** to load the focused message privately on the desktop.

**Ask Jupiter** in Connections listens for one short English question and shows the answer on screen. For example, ask “What’s on my calendar today?”, “Check my emails”, “Any new emails in my inbox?” or “Check my calendar tomorrow and my unread emails.” Calendar defaults to today. “This week” covers the next seven days. New or unread means up to five unread inbox headers. Only the Workspace profile offers Gmail. Other profiles never fall back to another mailbox.

Allow the microphone and speak after “Listening” appears. Recording stops after a short silence or six seconds. Cancel, close the panel or leave the tab to stop recording. The paperclip accepts a WAV question lasting 0.3 to 6 seconds, up to 2 MB. The browser sends only normalized mono samples through the authenticated Studio server and encrypted relay to Jupiter. The adapter transcribes them in memory using an existing local English model. The browser matches a limited set of phrases before making a separate read. An unsupported phrase shows a retry prompt. This path makes no Gemini requests and writes no audio, questions or answers to Studio history. Supported questions also work when typed in Vibe. Other free-form Vibe chat can use Gemini and save history.

**Live voice** remains available for conversation and spoken answers. In Connections, enable **Allow live voice to read these services** and select **Start voice**. Try “What’s on my calendar tomorrow?” or “Find Drive files with invoice in the name.” Stop voice before changing profiles. Gemini Live has separate provider usage and privacy terms. Keep this option off to use Ask Jupiter alone.

### Connect or renew Google access

**Connect with Google** and **Reconnect with Google** initiate consent for the selected service. The installed client opens the Windows default browser **on Jupiter**, even if you pressed the button on another device. Choose the matching identity and channel. Complete consent within five minutes or select **Cancel sign-in**. Studio owner sign-in is separate. Voice tools cannot start OAuth.

The adapter uses a random loopback callback, state, PKCE S256 and the selected service's read scope plus OpenID and email. Drive requests metadata, Calendar requests event reads, YouTube requests channel reads and Gmail requests read access for search. The manual Gmail search returns headers. The owner’s desktop reader can also retrieve message text. The adapter checks the new grant, identity, provider response and applicable channel before saving a Windows-protected Studio grant. Existing DOT grants remain intact. Denied, mismatched or expired attempts leave the previous grant in place. Shared images use the existing Vault connector.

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
python tests/test_mail_session.py
python tests/test_unread_inbox.py
python tests/test_mail_center.py
python tests/test_quiet_voice.py
python tests/test_connections.py
python tests/test_desktop_cards.py
```

These tests mock network services and microphone input. They do not establish that a physical microphone, speakers or a real provider session works on another machine. For a live check, sign in as the owner, select the Workspace profile, and use Ask Jupiter to compare today's calendar and unread mail to Check now. Verify that the recording indicator clears, that an unrecognized question performs no read, and that no results appear in saved history. Use only authorized speech samples and keep test recordings out of Git.
