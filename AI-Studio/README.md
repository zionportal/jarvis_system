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

Keep actual values in an approved secret store, never in Git, client code or chat. The production project already has its own configuration. Vibe expects an authenticated, confirmed Supabase user whose email matches the configured owner and whose trusted app metadata contains the `super_admin` role. The example SQL contains an owner placeholder: review the current database and its policies before using it, and never blindly apply it to an existing database.

The current email sign-in link redirects to the existing production URL in `api/workspace.js`. Moving the app to another hostname requires reviewing that redirect, the Supabase allowed redirect URLs, and the endpoint origin checks. Do not reuse this configuration unchanged for a different host.

## Jupiter connections

Sign in as the owner on Jupiter and open **Connections** in the dock. Allow local network access for the production site when prompted. Choose a profile, service and optional filter, then select **Check now**. Online means the local adapter responded. Each lookup checks its own provider access.

| Service | Available read | Example Vibe input |
| --- | --- | --- |
| Calendar | First ten primary calendar events today, tomorrow or over the next seven days in Jupiter local time | `/calendar tomorrow` |
| Drive | Eight recently modified matching names | `/drive invoice` |
| Gmail | Five inbox senders, subjects and unread flags. Supports Gmail search syntax | `/inbox is:unread` |
| YouTube | Selected channel's public video count and five recent owner-visible uploads | `/youtube` |
| Cloud Storage | Eight objects in the shared image library by case-sensitive prefix, independent of profile | `/images roofing/` |

The default profile is Workspace. Choose a different one before a lookup. Profile and voice selections last until logout or reload. To use voice, enable Gemini Live reads in Connections, close the panel and start the microphone. Try “What’s on my calendar tomorrow?” or “Find Drive files with invoice in the name.” Stop voice before changing profiles. Only the selected profile is used for Google reads. The storage library is shared. No send, edit, delete or publish tools exist. Any future write must preview its exact target and content and require separate owner approval before execution.

Manual results stay in the browser. The authenticated workspace endpoint receives search parameters and signs a single read for 45 seconds. Only the exact production origin can use the local adapter. The adapter checks the signature, expiry, replay cache, allowed service, Google identity and applicable channel ID. It never receives the Supabase session. Opting into Live tools sends requested results to Gemini. Spoken summaries and requests can enter normal Supabase transcript history.

### Operation and recovery

The Windows adapter runs as the existing user at 127.0.0.1 port 47631. No tunnel or inbound firewall rule is required. Other devices can still use the ordinary Studio features. The user Startup shortcut launches Python 3.12 with `-B jupiter.py` from `%LOCALAPPDATA%\AI-Studio`. To update it, stop only that adapter, copy `bridge/jupiter.py` to this directory and relaunch the shortcut. To disable it, remove the shortcut and stop that process. Roll back the web app by promoting the previous deployment in the same Vercel project.

Keep these local files outside Git and deployment bundles.

- `accounts.json` maps workspace, stacks and creator to verified label and email fields, plus channel for YouTube profiles. Recheck the provider before changing a mapping.
- `bridge.dpapi` contains 32 random bytes protected for the Windows user by DOT's account_store.protect. Rotate together with the base64 encoding of those bytes in the production-only sensitive Vercel setting AI_STUDIO_BRIDGE_KEY. Redeploy after rotation.
- Existing DOT/OS account_store and cloud_storage modules access Windows-protected OAuth grants and the Pantheon Vault connector. No Google credentials are needed on Vercel. Preview deployments intentionally lack the bridge key.

Do not change Supabase schema or owner roles for this feature. For an unavailable connector, check the signed-in user, local network permission, listener, system clock and provider grant in that order.

The existing narration, writing and transcription endpoints do not currently enforce per-user usage limits.

## Checks

Requires Node.js and Python with Playwright and its Chromium browser installed. From this directory:

```sh
node tests/test_vibe_workspace.js
node tests/test_tickets.js
python tests/test_quiet_voice.py
python tests/test_connections.py
```

These tests mock network services and microphone input. They do not establish that a physical microphone, speakers or a real provider session works on another machine.
