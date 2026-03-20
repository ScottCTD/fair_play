-- Reset all live sessions, encounter history, and derived ranking stats.
--
-- CALLING SPEC:
--   Inputs: run in Supabase SQL editor (or psql) against the Fair Play database.
--   Outputs: empty sessions graph; all players reset to the canonical baseline used by
--     rating rebuilds.
--   Side effects: deletes every row in public.sessions (cascades session_players,
--     session_pairings, session_encounters, and session_encounter_events), then rebuilds
--     player rating/state from the now-empty encounter history. Does not touch auth.users,
--     public.profiles, or the player roster itself.

begin;

delete from public.sessions where true;

select private.rebuild_player_ratings_from_encounters();

commit;
