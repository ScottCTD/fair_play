-- Admin-only reset for all session and encounter history.
--
-- CALLING SPEC:
--   Inputs: applied after 0008.
--   Outputs: public.reset_session_history() for admin-triggered history wipes.
--   Side effects: deletes all sessions and cascading encounter data, then rebuilds player ratings
--     from the now-empty encounter history. Leaves players, profiles, and auth users untouched.

begin;

create or replace function public.reset_session_history()
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_deleted_sessions integer;
begin
  perform private.require_admin();

  select count(*)
  into v_deleted_sessions
  from public.sessions;

  delete from public.sessions
  where true;

  perform private.rebuild_player_ratings_from_encounters();

  return jsonb_build_object(
    'deleted_session_count', v_deleted_sessions,
    'status', 'reset'
  );
end;
$$;

revoke all on function public.reset_session_history() from public;
grant execute on function public.reset_session_history() to authenticated;

commit;
