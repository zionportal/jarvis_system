# Ava Brain storage

Jupiter keeps its live Brain at %LOCALAPPDATA%/DOT/Brain. The desktop widget uses Jupiter through the existing voice session. The local index stores project file references, cached news lookups, ranking readings, checkpoints, pins, and pending cloud writes. Original documents stay in their Pantheon project folders. The searches directory contains versioned-format JSON responses, with query and check time. Cached news older than 15 minutes is labelled and refreshed in the background.

Supabase project ava-os owns durable Workbench memory in the private pantheon schema. A dedicated Jupiter login reads and upserts Workbench records and can read the Kyle rankings view. Connection material lives under the host's voice-host directory. During voice sessions Jupiter reconciles pending changes and restores cloud records into its local index. Clearing the screen preserves checkpoints and pins. Ordinary speech is not written to the Brain.

Use "Pin this project", "Pin [record title]", "Show my Kyle pins", or "Pick up where we left off". Kyle project references are relative to Pantheon. Bengals player checkpoints use ESPN athlete IDs. Resume restores the latest supported Kyle or Bengals board, and handles players who have left the roster.

The migration runner is OS/install_brain.py. SQL versions are tracked under OS/migrations and in supabase_migrations.schema_migrations. Run the installer with the DOT voice environment for a new Jupiter installation. A replacement installation of an existing migration needs the provisioned Brain login restored or rotated by the database administrator.

Use OS/import_observations.py with ranking or channel followed by a JSON file containing an array of verified provider readings. Ranking fields are project, keyword, site, checked_at, position, source, market, device, and engine. Channel fields are platform, account_ref, resource_ref, metric, unit, period_start, period_end, observed_at, value, and source_ref. Supply timestamps with timezone offsets. Imports run in a transaction, verify each observation by identity, and reject conflicting duplicates. The importer uses the operator connection. Live collection and provider billing are separate from importing observations.

Keyword history lives in the existing keywordMetricObservations_DB. Channel history lives in channel_metric_observations. Recipes and financial records stay in their existing domain stores. Brain memory is separate from the device authorization database and from Git source backups.
