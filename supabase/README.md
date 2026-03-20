# Supabase Backend Artifacts

This directory contains the database-side source of truth for Fair Play.

## Files

- `migrations/0001_schema.sql` creates the schemas, tables, helper functions, and triggers.
- `migrations/0002_rls_views.sql` adds RLS policies, views, and read grants.
- `migrations/0003_rpc.sql` adds the claim/session/match RPCs and execute grants.
- `migrations/0005_session_rounds.sql` adds `matches.round_number`, multi-round replay (same fixtures), `complete_session`, and extended session summary columns.
- `bootstrap_admin.sql` upgrades the first profile to admin after the account exists in Supabase Auth.
- `reset_match_data.sql` wipes sessions/matches and resets player rating stats (keeps auth, profiles, players, claim requests).

## What This Migration Covers

- Supabase Auth-backed `profiles`
- Global `players` roster with claim state and Elo fields
- `player_claim_requests` for approval-gated claiming and new-player requests
- `sessions`, `session_players`, and `matches`
- Read models:
  - `rankings`
  - `player_history`
  - `claim_requests_view`
  - `session_summaries_view`
  - `session_players_view`
  - `session_matches_view`
- RPCs for:
  - `submit_claim_request`
  - `approve_claim_request`
  - `reject_claim_request`
  - `create_session`
  - `record_match_result`
  - `complete_session`

## Apply It

Use one of these paths:

1. Apply the migrations in order with the Supabase SQL editor.
2. Or wire them into a Supabase CLI migration flow if you are already using the CLI locally.

## Bootstrap Flow

1. Sign up the first admin through Supabase Auth.
2. Run `bootstrap_admin.sql` after replacing the placeholder email.
3. Use that admin account to approve player claims and manage the roster.

## Expo Wiring Notes

- Expo should talk to Supabase directly with the project URL and anon key.
- Read queries should target `rankings`, `player_history`, `players`, `claim_requests_view`, and the session views.
- All writes should go through the RPCs in this folder, not direct table inserts.
