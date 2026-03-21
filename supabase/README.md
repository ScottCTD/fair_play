# Supabase Backend Artifacts

This directory contains the database-side source of truth for Fair Play.

## Files

- `migrations/0001_schema.sql` creates the schemas, tables, helper functions, and triggers.
- `migrations/0002_rls_views.sql` adds RLS policies, views, and read grants.
- `migrations/0003_rpc.sql` adds the original session/match RPCs and execute grants.
- `migrations/0005_session_rounds.sql` adds `matches.round_number`, multi-round replay (same fixtures), `complete_session`, and extended session summary columns.
- `migrations/0006_live_sessions.sql` removes player claims and adds live session tables, encounter history, suggestions, and rating rebuilds.
- `migrations/0010_public_floor_access.sql` removes approval-era account state, opens live-session reads/writes to the public floor, and keeps admin-only RPCs for roster/destructive actions.
- `migrations/0011_session_table_names.sql` adds editable per-session table names and an admin rename/reset RPC.
- `migrations/0015_remove_ties_and_refresh_views.sql` removes tie outcomes, migrates historical ties to void, rebuilds ratings/pairing metrics, and refreshes read views.
- `migrations/0016_elo_scheduler_helpers.sql` reorders scheduler fairness around game-balance-first planning and optional per-session Elo similarity.
- `migrations/0017_session_settings_and_outcomes.sql` removes tie outcomes from RPCs, adds per-session `elo_aware_scheduling`, and tightens player stat consistency.
- `bootstrap_admin.sql` upgrades the first profile to admin after the account exists in Supabase Auth.
- `reset_match_data.sql` wipes sessions and encounter history and resets player rating stats (keeps auth, profiles, and players).

## What This Migration Covers

- Supabase Auth-backed `profiles`
- Global `players` roster and Elo fields
- `sessions`, `session_players`, `session_pairings`, `session_encounters`, and `session_encounter_events`
- Read models:
  - `rankings`
  - `player_history`
  - `session_summaries_view`
  - `session_players_view`
  - `session_tables_view`
  - `session_completed_encounters_view`
- RPCs for:
  - `create_player`
  - `create_session`
  - `list_session_suggestions`
  - `start_session_encounter`
  - `record_session_encounter`
  - `correct_session_encounter`
  - `set_session_elo_aware_scheduling`
  - `rename_session_table`
  - `complete_session`
  - `reset_session_history`

## Apply It

Use one of these paths:

1. Apply the migrations in order with the Supabase SQL editor.
2. Or wire them into a Supabase CLI migration flow if you are already using the CLI locally.

## Bootstrap Flow

1. Sign up the first admin through Supabase Auth.
2. Run `bootstrap_admin.sql` after replacing the placeholder email.
3. Use that admin account to manage the roster and create sessions while the public floor stays open.

## Expo Wiring Notes

- Expo should talk to Supabase directly with the project URL and anon key.
- Read queries should target `rankings`, `player_history`, `players`, and the live session views.
- All writes should go through the RPCs in this folder, not direct table inserts.
