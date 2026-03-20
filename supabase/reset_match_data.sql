-- Reset all sessions, matches, and derived ranking stats.
--
-- CALLING SPEC:
--   Inputs: run in Supabase SQL editor (or psql) against the Fair Play database.
--   Outputs: empty sessions/matches graph; all players reset to default rating/stats.
--   Side effects: deletes every row in public.sessions (cascades session_players, matches);
--     updates every public.players row. Does not touch auth.users, public.profiles, or
--     public.player_claim_requests.
--
--   Optional: uncomment the TRUNCATE block below to also clear claim-request history.

begin;

delete from public.sessions;

update public.players
set
  current_rating = 1000.00,
  played_count = 0,
  wins_count = 0,
  losses_count = 0,
  last_match_at = null,
  updated_at = now();

-- truncate public.player_claim_requests;

commit;
