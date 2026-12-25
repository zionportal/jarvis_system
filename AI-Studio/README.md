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

## Jupiter connections

Open [Connections](https://jupiter-voice-studio.vercel.app/#connections) or choose the chain icon in the dock. Sign in as the Studio owner. Select a profile and service. Studio checks existing Google grants automatically. **Connected** means the provider answered a read for that profile. Choose **Check now** for results. A working grant needs no new consent.

| Service | Available read | Example Vibe input |
| --- | --- | --- |
| Calendar | First ten primary calendar events today, tomorrow or over the next seven days in Jupiter local time | `/calendar tomorrow` |
| Drive | Eight recently modified matching names | `/drive invoice` |
| Gmail | Five inbox senders, subjects and unread flags. Supports Gmail search syntax | `/inbox is:unread` |
| YouTube | Selected channel's public video count and five recent owner-visible uploads | `/youtube` |
| Cloud Storage | Eight objects in the shared image library by case-sensitive prefix, independent of profile | `/images roofing/` |

The default profile is Workspace. Choose a different one before a lookup. Profile and voice selections last until logout or reload. To use voice, enable Gemini Live reads in Connections, close the panel and start the microphone. Try “What’s on my calendar tomorrow?” or “Find Drive files with invoice in the name.” Stop voice before changing profiles. Only the selected profile is used for Google reads. The storage library is shared. No send, edit, delete or publish tools exist. Any future write must preview its exact target and content and require separate owner approval before execution.

### Connect or renew Google access

**Connect with Google** and **Reconnect with Google** initiate consent for the selected service. The installed client opens the Windows default browser **on Jupiter**, even if you pressed the button on another device. Choose the matching identity and channel. Complete consent within five minutes or select **Cancel sign-in**. Studio owner sign-in is separate. Voice tools cannot start OAuth.

The adapter uses a random loopback callback, state, PKCE S256 and the selected service's read scope plus OpenID and email. Drive requests metadata, Calendar requests event reads, YouTube requests channel reads and Gmail requests read access for search. Gmail results include headers only. The adapter checks the new grant, identity, provider response and applicable channel before saving a Windows-protected Studio grant. Existing DOT grants remain intact. Denied, mismatched or expired attempts leave the previous grant in place. Shared images use the existing Vault connector.

### Transport and privacy

Jupiter must be awake, online and signed in with the Windows user holding the grants. Other devices can use the hosted site. The adapter makes an outbound WebSocket connection to the existing Studio Supabase Realtime project. The server checks the confirmed owner and trusted role before signing each operation for 45 seconds. The adapter separately authenticates to obtain only the project's publishable Realtime settings. This handshake cannot authorize user requests.

Broadcasts use an opaque topic and AES-256-GCM with separate request and response keys. The topic alone grants no access. The adapter checks the signature, expiry, in-memory replay cache, account and service allowlist. No public tunnel, new database table or Google credential on Vercel is needed. The server processes results in memory. Manual lookups do not enter Vibe history. Opting into voice sends requested results to Gemini. Spoken summaries can enter saved conversation history.

If remote access fails, **Try again** reconnects. On Jupiter, **Use this computer** provides a direct fallback. Allow local network access if prompted. Only the production origin can use the loopback HTTP adapter at 127.0.0.1 port 47631. Both paths use the same provider checks.

### Operation and recovery

The existing user Startup shortcut runs `.venv\Scripts\pythonw.exe -B jupiter.py` in `%LOCALAPPDATA%\AI-Studio`. Use Python 3.12 and install `bridge/requirements.txt` into its private virtual environment. To update, stop only this adapter, copy the Python modules from `bridge/` into that directory and relaunch the shortcut. Include `api/_lib/relay.js` with the Vercel functions. Verify remote and direct reads. To roll back, restore the previous adapter from Git and promote its matching deployment on the existing project. Preserve all grants.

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
python tests/test_google_consent.py
python tests/test_quiet_voice.py
python tests/test_connections.py
```

These tests mock network services and microphone input. They do not establish that a physical microphone, speakers or a real provider session works on another machine.
