# Ava Brain storage

Jupiter keeps its live Brain at %LOCALAPPDATA%/DOT/Brain. The desktop widget uses Jupiter through the existing voice session. The local index stores project file references, cached news lookups, ranking readings, checkpoints, pins, and pending cloud writes. Original documents stay in their Pantheon project folders. The searches directory contains versioned-format JSON responses, with query and check time. Cached news older than 15 minutes is labelled and refreshed in the background.

Supabase project ava-os owns durable Workbench memory in the private pantheon schema. A dedicated Jupiter login reads and upserts Workbench records and can read the Kyle rankings view. Connection material lives under the host's voice-host directory. During voice sessions Jupiter reconciles pending changes and restores cloud records into its local index. Clearing the screen preserves checkpoints and pins. Workbench checkpoints are independent of personal voice memory.

Use "Pin this project", "Pin [record title]", "Show my Kyle pins", or "Pick up where we left off". Kyle project references are relative to Pantheon. Bengals player checkpoints use ESPN athlete IDs. Resume restores the latest supported Kyle or Bengals board, and handles players who have left the roster.

The migration runner is OS/install_brain.py. SQL versions are tracked under OS/migrations and in supabase_migrations.schema_migrations. Run the installer with the DOT voice environment for a new Jupiter installation. A replacement installation of an existing migration needs the provisioned Brain login restored or rotated by the database administrator.

Use OS/import_observations.py with ranking or channel followed by a JSON file containing an array of verified provider readings. Ranking fields are project, keyword, site, checked_at, position, source, market, device, and engine. Channel fields are platform, account_ref, resource_ref, metric, unit, period_start, period_end, observed_at, value, and source_ref. Supply timestamps with timezone offsets. Imports run in a transaction, verify each observation by identity, and reject conflicting duplicates. The importer uses the operator connection. Live collection and provider billing are separate from importing observations.

Keyword history lives in the existing keywordMetricObservations_DB. Channel history lives in channel_metric_observations. Recipes and financial records stay in their existing domain stores. Brain memory is separate from the device authorization database and from Git source backups.

## Personal voice memory

The single-owner voice worker uses the same Jupiter profile for paired desktop and mobile voice rooms. Gemini Live selects durable personal facts from direct statements and calls the memory tool. Writes require a matching final user transcript. The tool stores a short topic and current value in Mem0 under %LOCALAPPDATA%/DOT/Brain/personal-memory. Corrections update the existing record. Forget removes it from active retrieval. The Mem0 history database can retain earlier versions. The tool uses Gemini embeddings and serializes access to the local Qdrant collection across rooms.

Install the separate memory runtime on Jupiter from PowerShell:

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'DOT/mem0-runtime'
py -3.12 -m venv $runtime
& "$runtime/Scripts/python.exe" -m pip install mem0ai==2.2.1 filelock python-dotenv google-genai
```

The runtime reads the existing DOT Gemini key. Mem0 provider packages are isolated from LiveKit. Personal facts are outside the repository.
## Business opportunity intake

Jupiter's Windows task `DOT Jarvis opportunity loop` runs OS/opportunity_loop.py every 45 minutes under its signed-in user. It queries public search indexes for individual Upwork listings and reads Kyle's current work-and-handoffs ledger in Supabase. Listings require live availability checks; existing obligations alone establish no new sale. Source failures appear in the timestamped %LOCALAPPDATA%/DOT/Brain/opportunities/latest.json report. Ask Jarvis about the business pipeline on a fresh call.

The operator can import a verified event with `python opportunity_loop.py record OPPORTUNITY_UUID KIND SOURCE_REFERENCE [--usd AMOUNT]` from the OS directory in the voice environment. The scheduled role only reads outcomes. Identical receipts are idempotent. The agenda prioritizes accepted work, settlement and follow-up, then comparable opportunities with observed paid deliveries after recorded costs. This is recorded cash contribution, before tax and unrecorded costs. Automated proposals, client offers, payment reconciliation and fulfillment require separate buyer-channel integrations.

## Background Codex assignments

Jarvis can delegate a multi-step analysis from an authenticated owner voice room. The spoken request does not need to mention Codex. The clinic scope supplies bounded local source material and recent feed observations. The conversation scope supplies the assignment context. The worker runs read-only Codex analysis and stores the detailed result in the Brain index (codex_assignments). It cannot publish, send messages, or change client records through this route.

On Jupiter, the Windows task DOT Jarvis Codex dispatcher checks for assignments each minute while the user is signed in. Queue state survives calls and worker restarts. The result and its notification are committed together. The existing voice inbox waits for a paired call and a pause before announcing completion; it retries interrupted playback.
