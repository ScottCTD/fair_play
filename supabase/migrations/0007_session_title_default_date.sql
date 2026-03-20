-- Default empty session titles to the local current date string.
--
-- CALLING SPEC:
--   Inputs: applied after 0006_live_sessions.sql.
--   Outputs: public.create_session(...) falls back to YYYY-MM-DD instead of a generic label.
--   Side effects: replaces the create_session RPC definition.

begin;

create or replace function public.create_session(
  p_session_title text default null,
  p_player_ids uuid[] default null,
  p_table_count integer default 1,
  p_default_target_wins integer default 1,
  p_default_max_games integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_session public.sessions%rowtype;
  v_player_ids uuid[] := '{}'::uuid[];
  v_player_id uuid;
  v_title text;
  v_player_count integer;
  v_pair_count integer;
begin
  perform private.require_approved_member();
  perform private.validate_series_format(p_default_target_wins, p_default_max_games);

  if coalesce(array_length(p_player_ids, 1), 0) < 3 then
    raise exception 'at least three players are required' using errcode = '22023';
  end if;

  if p_table_count is null or p_table_count < 1 then
    raise exception 'table_count must be at least 1' using errcode = '22023';
  end if;

  foreach v_player_id in array p_player_ids loop
    if v_player_id is null then
      raise exception 'player ids cannot contain null values' using errcode = '22023';
    end if;

    if v_player_ids @> array[v_player_id] then
      raise exception 'duplicate player id in session roster' using errcode = '23505';
    end if;

    v_player_ids := array_append(v_player_ids, v_player_id);
  end loop;

  select count(*)
  into v_player_count
  from public.players p
  where p.id = any(v_player_ids)
    and p.status = 'active';

  if v_player_count <> coalesce(array_length(v_player_ids, 1), 0) then
    raise exception 'all session players must exist and be active' using errcode = '42501';
  end if;

  v_title := nullif(trim(coalesce(p_session_title, '')), '');
  if v_title is null then
    v_title := to_char(current_date, 'YYYY-MM-DD');
  end if;

  insert into public.sessions (
    title,
    status,
    created_by_user_id,
    table_count,
    default_target_wins,
    default_max_games
  )
  values (
    v_title,
    'active',
    auth.uid(),
    p_table_count,
    p_default_target_wins,
    p_default_max_games
  )
  returning * into v_session;

  insert into public.session_players (session_id, player_id, seed_order)
  select v_session.id, x.player_id, x.seed_order
  from (
    select
      p_player_ids[idx] as player_id,
      idx as seed_order
    from generate_subscripts(v_player_ids, 1) as idx
  ) as x;

  insert into public.session_pairings (
    session_id,
    player1_id,
    player2_id
  )
  select
    v_session.id,
    least(sp1.player_id, sp2.player_id) as player1_id,
    greatest(sp1.player_id, sp2.player_id) as player2_id
  from public.session_players sp1
  join public.session_players sp2
    on sp2.session_id = sp1.session_id
   and sp2.seed_order > sp1.seed_order
  where sp1.session_id = v_session.id;

  select count(*)
  into v_pair_count
  from public.session_pairings sp
  where sp.session_id = v_session.id;

  return jsonb_build_object(
    'session_id', v_session.id,
    'title', v_session.title,
    'status', v_session.status,
    'player_count', v_player_count,
    'pair_count', v_pair_count,
    'table_count', v_session.table_count,
    'default_target_wins', v_session.default_target_wins,
    'default_max_games', v_session.default_max_games
  );
end;
$$;

commit;
