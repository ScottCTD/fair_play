-- Replace session creation/result RPCs for no-tie outcomes and editable Elo-aware settings.
--
-- CALLING SPEC:
--   Inputs: run after 0016_elo_scheduler_helpers.sql.
--   Outputs: replaces session creation, encounter result, and session-setting RPCs to match
--            the no-tie model and per-session Elo-aware scheduling.
--   Side effects: drops the legacy ties_count column and restores the player stat constraint.

begin;

alter table public.session_encounters
  drop constraint if exists session_encounters_outcome_check;

alter table public.session_encounters
  add constraint session_encounters_outcome_check
  check (outcome in ('player1_win', 'player2_win', 'void'));

drop function if exists public.create_session(text, uuid[], integer, integer, integer);

create or replace function public.create_session(
  p_session_title text default null,
  p_player_ids uuid[] default null,
  p_table_count integer default 1,
  p_default_target_wins integer default 1,
  p_default_max_games integer default 1,
  p_elo_aware_scheduling boolean default false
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
  perform private.require_admin();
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
    default_max_games,
    elo_aware_scheduling
  )
  values (
    v_title,
    'active',
    auth.uid(),
    p_table_count,
    p_default_target_wins,
    p_default_max_games,
    coalesce(p_elo_aware_scheduling, false)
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
    least(v_player_ids[i], v_player_ids[j]) as player1_id,
    greatest(v_player_ids[i], v_player_ids[j]) as player2_id
  from generate_subscripts(v_player_ids, 1) as i
  join generate_subscripts(v_player_ids, 1) as j
    on j > i;

  select count(*)
  into v_pair_count
  from public.session_pairings sp
  where sp.session_id = v_session.id;

  return jsonb_build_object(
    'session_id', v_session.id,
    'title', v_session.title,
    'status', v_session.status,
    'player_count', v_player_count,
    'table_count', v_session.table_count,
    'elo_aware_scheduling', v_session.elo_aware_scheduling,
    'unique_pair_count', v_pair_count
  );
end;
$$;

create or replace function public.set_session_elo_aware_scheduling(
  p_session_id uuid,
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_session public.sessions%rowtype;
begin
  perform private.require_admin();

  select *
  into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'session not found' using errcode = 'P0002';
  end if;

  if v_session.status <> 'active' then
    raise exception 'session is not active' using errcode = '22023';
  end if;

  update public.sessions
  set elo_aware_scheduling = coalesce(p_enabled, false)
  where id = p_session_id;

  return jsonb_build_object(
    'session_id', p_session_id,
    'elo_aware_scheduling', coalesce(p_enabled, false)
  );
end;
$$;

create or replace function public.record_session_encounter(
  p_encounter_id uuid,
  p_outcome text,
  p_winner_player_id uuid default null,
  p_target_wins integer default null,
  p_max_games integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_encounter public.session_encounters%rowtype;
  v_session public.sessions%rowtype;
  v_target_wins integer;
  v_max_games integer;
begin
  perform pg_advisory_xact_lock(424242, 1);

  select * into v_encounter
  from public.session_encounters
  where id = p_encounter_id
  for update;

  if not found then
    raise exception 'encounter not found' using errcode = 'P0002';
  end if;

  select * into v_session
  from public.sessions
  where id = v_encounter.session_id
  for update;

  if v_session.status <> 'active' then
    raise exception 'session is not active' using errcode = '22023';
  end if;

  if v_encounter.completed_at is not null then
    raise exception 'encounter is already completed' using errcode = '22023';
  end if;

  if p_outcome is null or p_outcome not in ('player1_win', 'player2_win', 'void') then
    raise exception 'invalid encounter outcome' using errcode = '22023';
  end if;

  if p_outcome = 'void' then
    if p_winner_player_id is not null then
      raise exception 'winner_player_id must be null for void' using errcode = '22023';
    end if;
  else
    if p_winner_player_id is null then
      raise exception 'winner_player_id is required for win outcomes' using errcode = '22023';
    end if;

    if p_winner_player_id not in (v_encounter.player1_id, v_encounter.player2_id) then
      raise exception 'winner_player_id must match one of the encounter players' using errcode = '22023';
    end if;
  end if;

  v_target_wins := coalesce(p_target_wins, v_encounter.target_wins);
  v_max_games := coalesce(p_max_games, v_encounter.max_games);
  perform private.validate_series_format(v_target_wins, v_max_games);

  update public.session_encounters
  set outcome = p_outcome,
      winner_player_id = case
        when p_outcome = 'player1_win' then player1_id
        when p_outcome = 'player2_win' then player2_id
        else null
      end,
      target_wins = v_target_wins,
      max_games = v_max_games,
      recorded_by_user_id = auth.uid(),
      completed_at = now()
  where id = v_encounter.id;

  insert into public.session_encounter_events (
    encounter_id,
    event_type,
    acted_by_user_id,
    payload
  )
  values (
    v_encounter.id,
    'completed',
    auth.uid(),
    jsonb_build_object(
      'outcome', p_outcome,
      'winner_player_id', p_winner_player_id,
      'target_wins', v_target_wins,
      'max_games', v_max_games
    )
  );

  perform private.rebuild_session_pairing_metrics(v_encounter.session_id);
  perform private.rebuild_player_ratings_from_encounters();

  return jsonb_build_object(
    'encounter_id', v_encounter.id,
    'session_id', v_encounter.session_id,
    'outcome', p_outcome
  );
end;
$$;

create or replace function public.correct_session_encounter(
  p_encounter_id uuid,
  p_outcome text,
  p_winner_player_id uuid default null,
  p_reason text default null,
  p_target_wins integer default null,
  p_max_games integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_encounter public.session_encounters%rowtype;
  v_session public.sessions%rowtype;
  v_before jsonb;
  v_target_wins integer;
  v_max_games integer;
begin
  perform pg_advisory_xact_lock(424242, 1);

  select * into v_encounter
  from public.session_encounters
  where id = p_encounter_id
  for update;

  if not found then
    raise exception 'encounter not found' using errcode = 'P0002';
  end if;

  select * into v_session
  from public.sessions
  where id = v_encounter.session_id
  for update;

  if v_session.status <> 'active' then
    raise exception 'session is not active' using errcode = '22023';
  end if;

  if v_encounter.completed_at is null then
    raise exception 'encounter is not completed yet' using errcode = '22023';
  end if;

  if p_outcome is null or p_outcome not in ('player1_win', 'player2_win', 'void') then
    raise exception 'invalid encounter outcome' using errcode = '22023';
  end if;

  if p_outcome = 'void' then
    if p_winner_player_id is not null then
      raise exception 'winner_player_id must be null for void' using errcode = '22023';
    end if;
  else
    if p_winner_player_id is null then
      raise exception 'winner_player_id is required for win outcomes' using errcode = '22023';
    end if;

    if p_winner_player_id not in (v_encounter.player1_id, v_encounter.player2_id) then
      raise exception 'winner_player_id must match one of the encounter players' using errcode = '22023';
    end if;
  end if;

  v_target_wins := coalesce(p_target_wins, v_encounter.target_wins);
  v_max_games := coalesce(p_max_games, v_encounter.max_games);
  perform private.validate_series_format(v_target_wins, v_max_games);

  v_before := jsonb_build_object(
    'outcome', v_encounter.outcome,
    'winner_player_id', v_encounter.winner_player_id,
    'target_wins', v_encounter.target_wins,
    'max_games', v_encounter.max_games,
    'completed_at', v_encounter.completed_at
  );

  update public.session_encounters
  set outcome = p_outcome,
      winner_player_id = case
        when p_outcome = 'player1_win' then player1_id
        when p_outcome = 'player2_win' then player2_id
        else null
      end,
      target_wins = v_target_wins,
      max_games = v_max_games,
      recorded_by_user_id = auth.uid()
  where id = v_encounter.id;

  insert into public.session_encounter_events (
    encounter_id,
    event_type,
    acted_by_user_id,
    payload
  )
  values (
    v_encounter.id,
    'corrected',
    auth.uid(),
    jsonb_build_object(
      'reason', nullif(trim(coalesce(p_reason, '')), ''),
      'before', v_before,
      'after', jsonb_build_object(
        'outcome', p_outcome,
        'winner_player_id', p_winner_player_id,
        'target_wins', v_target_wins,
        'max_games', v_max_games
      )
    )
  );

  perform private.rebuild_session_pairing_metrics(v_encounter.session_id);
  perform private.rebuild_player_ratings_from_encounters();

  return jsonb_build_object(
    'encounter_id', v_encounter.id,
    'session_id', v_encounter.session_id,
    'outcome', p_outcome
  );
end;
$$;

alter table public.players
  drop column if exists ties_count;

alter table public.players
  add constraint players_stats_consistent check (
    played_count >= 0
    and wins_count >= 0
    and losses_count >= 0
    and played_count = wins_count + losses_count
  );

revoke all on function public.create_session(text, uuid[], integer, integer, integer, boolean) from public;
revoke all on function public.set_session_elo_aware_scheduling(uuid, boolean) from public;

grant execute on function public.create_session(text, uuid[], integer, integer, integer, boolean) to authenticated;
grant execute on function public.set_session_elo_aware_scheduling(uuid, boolean) to authenticated;

commit;
