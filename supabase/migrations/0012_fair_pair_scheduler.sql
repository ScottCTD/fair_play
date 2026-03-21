-- CALLING SPEC:
--   - Replaces public.list_session_suggestions(uuid) with the fair-plan scheduler from
--     docs/fair_pair_algorithm.md.
--   - Adds private.list_session_scheduler_assignments(uuid) as a deterministic helper that
--     computes the current winning set of pairings and their open-table assignment.
--   - Updates public.start_session_encounter(uuid, integer, uuid, integer, integer) so the
--     auto-select path chooses the pairing assigned to the requested table.
-- Inputs:
--   - sessions, session_players, session_pairings, session_encounters, players
-- Outputs:
--   - current best pair plan for all open tables in the session
-- Side effects:
--   - none for suggestion helpers
--   - start_session_encounter only changes which pairing is auto-selected when p_pairing_id is null

create or replace function private.list_session_scheduler_assignments(p_session_id uuid)
returns table (
  table_number integer,
  suggestion_rank integer,
  pairing_id uuid,
  player1_id uuid,
  player1_name text,
  player2_id uuid,
  player2_name text,
  completed_count integer,
  last_completed_at timestamptz,
  player1_last_active_at timestamptz,
  player2_last_active_at timestamptz
)
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  with recursive session_row as (
    select *
    from public.sessions
    where id = p_session_id
      and status = 'active'
  ),
  active_players as (
    select se.player1_id as player_id
    from public.session_encounters se
    where se.session_id = p_session_id
      and se.completed_at is null
    union
    select se.player2_id as player_id
    from public.session_encounters se
    where se.session_id = p_session_id
      and se.completed_at is null
  ),
  open_tables as (
    select gs.table_number
    from session_row sr
    join generate_series(1, sr.table_count) as gs(table_number) on true
    where not exists (
      select 1
      from public.session_encounters se
      where se.session_id = sr.id
        and se.table_number = gs.table_number
        and se.completed_at is null
    )
  ),
  player_completed_games as (
    select completed.player_id, count(*)::int as completed_games_count
    from (
      select se.player1_id as player_id
      from public.session_encounters se
      where se.session_id = p_session_id
        and se.completed_at is not null
        and se.outcome in ('player1_win', 'player2_win', 'tie')
      union all
      select se.player2_id as player_id
      from public.session_encounters se
      where se.session_id = p_session_id
        and se.completed_at is not null
        and se.outcome in ('player1_win', 'player2_win', 'tie')
    ) as completed
    group by completed.player_id
  ),
  player_ready as (
    select ready.player_id, max(ready.ready_at) as ready_since
    from (
      select se.player1_id as player_id, se.completed_at as ready_at
      from public.session_encounters se
      where se.session_id = p_session_id
        and se.completed_at is not null
      union all
      select se.player2_id as player_id, se.completed_at as ready_at
      from public.session_encounters se
      where se.session_id = p_session_id
        and se.completed_at is not null
    ) as ready
    group by ready.player_id
  ),
  player_activity as (
    select activity.player_id, max(activity.activity_at) as last_active_at
    from (
      select
        se.player1_id as player_id,
        greatest(se.started_at, coalesce(se.completed_at, se.started_at)) as activity_at
      from public.session_encounters se
      where se.session_id = p_session_id
      union all
      select
        se.player2_id as player_id,
        greatest(se.started_at, coalesce(se.completed_at, se.started_at)) as activity_at
      from public.session_encounters se
      where se.session_id = p_session_id
    ) as activity
    group by activity.player_id
  ),
  player_last_table as (
    select distinct on (activity.player_id)
      activity.player_id,
      activity.table_number as last_table_number
    from (
      select
        se.player1_id as player_id,
        se.table_number,
        greatest(se.started_at, coalesce(se.completed_at, se.started_at)) as activity_at,
        se.id as encounter_id
      from public.session_encounters se
      where se.session_id = p_session_id
      union all
      select
        se.player2_id as player_id,
        se.table_number,
        greatest(se.started_at, coalesce(se.completed_at, se.started_at)) as activity_at,
        se.id as encounter_id
      from public.session_encounters se
      where se.session_id = p_session_id
    ) as activity
    order by activity.player_id, activity.activity_at desc, activity.encounter_id desc
  ),
  idle_players as (
    select
      sp.player_id,
      p.display_name,
      coalesce(pc.completed_games_count, 0) as completed_games_count,
      coalesce(pr.ready_since, sr.created_at) as ready_since,
      coalesce(pa.last_active_at, sr.created_at) as last_active_at,
      plt.last_table_number
    from session_row sr
    join public.session_players sp
      on sp.session_id = sr.id
    join public.players p
      on p.id = sp.player_id
    left join active_players ap
      on ap.player_id = sp.player_id
    left join player_completed_games pc
      on pc.player_id = sp.player_id
    left join player_ready pr
      on pr.player_id = sp.player_id
    left join player_activity pa
      on pa.player_id = sp.player_id
    left join player_last_table plt
      on plt.player_id = sp.player_id
    where ap.player_id is null
  ),
  plan_limit as (
    select least(
      coalesce((select count(*) from open_tables), 0),
      coalesce((select count(*) from idle_players), 0) / 2
    )::int as max_pairs
  ),
  pair_candidates as (
    select
      row_number() over (order by sp.id)::bigint as candidate_ordinal,
      sp.id as pairing_id,
      sp.player1_id,
      ip1.display_name as player1_name,
      sp.player2_id,
      ip2.display_name as player2_name,
      sp.completed_count,
      sp.last_completed_at,
      ip1.last_active_at as player1_last_active_at,
      ip2.last_active_at as player2_last_active_at,
      greatest(ip1.ready_since, ip2.ready_since) as wait_anchor,
      (ip1.completed_games_count + ip2.completed_games_count)::int as games_total,
      coalesce(sp.last_completed_at, '-infinity'::timestamptz) as recency_anchor,
      ip1.last_table_number as player1_last_table_number,
      ip2.last_table_number as player2_last_table_number
    from public.session_pairings sp
    join idle_players ip1
      on ip1.player_id = sp.player1_id
    join idle_players ip2
      on ip2.player_id = sp.player2_id
    where sp.session_id = p_session_id
  ),
  recursive_plans as (
    select
      0 as plan_size,
      0::bigint as last_candidate_ordinal,
      array[]::uuid[] as pairing_ids,
      array[]::uuid[] as used_player_ids
    union all
    select
      rp.plan_size + 1,
      pc.candidate_ordinal,
      rp.pairing_ids || pc.pairing_id,
      rp.used_player_ids || pc.player1_id || pc.player2_id
    from recursive_plans rp
    join pair_candidates pc
      on pc.candidate_ordinal > rp.last_candidate_ordinal
    join plan_limit pl
      on rp.plan_size < pl.max_pairs
    where pc.player1_id <> all(rp.used_player_ids)
      and pc.player2_id <> all(rp.used_player_ids)
  ),
  candidate_plans as (
    select
      rp.plan_size,
      rp.pairing_ids,
      (
        select array_agg(pc.completed_count order by pc.completed_count desc, pc.pairing_id asc)
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as pair_repeat_profile,
      (
        select array_agg(pc.wait_anchor order by pc.wait_anchor asc, pc.pairing_id asc)
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as wait_profile,
      (
        select array_agg(pc.games_total order by pc.games_total asc, pc.pairing_id asc)
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as game_profile,
      (
        select array_agg(pc.recency_anchor order by pc.recency_anchor asc, pc.pairing_id asc)
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as recency_profile,
      (
        select array_agg(pc.pairing_id order by pc.pairing_id asc)
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as canonical_pairing_ids
    from recursive_plans rp
    where rp.plan_size > 0
  ),
  best_plan as (
    select *
    from candidate_plans
    order by
      plan_size desc,
      pair_repeat_profile asc,
      wait_profile asc,
      game_profile asc,
      recency_profile asc,
      canonical_pairing_ids asc
    limit 1
  ),
  selected_pairs as (
    select pc.*
    from pair_candidates pc
    join best_plan bp
      on pc.pairing_id = any(bp.pairing_ids)
  ),
  selected_pair_order as (
    select
      row_number() over (order by sp.pairing_id asc)::bigint as pair_position,
      sp.*
    from selected_pairs sp
  ),
  recursive_assignments as (
    select
      0::bigint as pair_position,
      array[]::integer[] as table_numbers,
      0 as total_cost
    union all
    select
      ra.pair_position + 1,
      ra.table_numbers || ot.table_number,
      ra.total_cost
        + case
            when spo.player1_last_table_number is null or spo.player1_last_table_number = ot.table_number then 0
            else 1
          end
        + case
            when spo.player2_last_table_number is null or spo.player2_last_table_number = ot.table_number then 0
            else 1
          end
    from recursive_assignments ra
    join selected_pair_order spo
      on spo.pair_position = ra.pair_position + 1
    join open_tables ot
      on ot.table_number <> all(ra.table_numbers)
  ),
  best_assignment as (
    select *
    from recursive_assignments
    where pair_position = (select coalesce(max(pair_position), 0) from selected_pair_order)
    order by total_cost asc, table_numbers asc
    limit 1
  ),
  assignment_rows as (
    select
      ba.table_numbers[idx.position] as table_number,
      spo.pairing_id,
      spo.player1_id,
      spo.player1_name,
      spo.player2_id,
      spo.player2_name,
      spo.completed_count,
      spo.last_completed_at,
      spo.player1_last_active_at,
      spo.player2_last_active_at
    from best_assignment ba
    join generate_subscripts(ba.table_numbers, 1) as idx(position)
      on true
    join selected_pair_order spo
      on spo.pair_position = idx.position
  )
  select
    ar.table_number,
    row_number() over (order by ar.table_number asc, ar.pairing_id asc)::int as suggestion_rank,
    ar.pairing_id,
    ar.player1_id,
    ar.player1_name,
    ar.player2_id,
    ar.player2_name,
    ar.completed_count,
    ar.last_completed_at,
    ar.player1_last_active_at,
    ar.player2_last_active_at
  from assignment_rows ar
  order by suggestion_rank;
$$;

create or replace function public.list_session_suggestions(p_session_id uuid)
returns table (
  pairing_id uuid,
  player1_id uuid,
  player1_name text,
  player2_id uuid,
  player2_name text,
  completed_count integer,
  last_completed_at timestamptz,
  player1_last_active_at timestamptz,
  player2_last_active_at timestamptz,
  suggestion_rank integer
)
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select
    suggestion.pairing_id,
    suggestion.player1_id,
    suggestion.player1_name,
    suggestion.player2_id,
    suggestion.player2_name,
    suggestion.completed_count,
    suggestion.last_completed_at,
    suggestion.player1_last_active_at,
    suggestion.player2_last_active_at,
    suggestion.suggestion_rank
  from private.list_session_scheduler_assignments(p_session_id) as suggestion
  order by suggestion.suggestion_rank;
$$;

create or replace function public.start_session_encounter(
  p_session_id uuid,
  p_table_number integer,
  p_pairing_id uuid default null,
  p_target_wins integer default null,
  p_max_games integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_session public.sessions%rowtype;
  v_pairing public.session_pairings%rowtype;
  v_active_count integer;
  v_encounter_number integer;
  v_target_wins integer;
  v_max_games integer;
begin
  select * into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'session not found' using errcode = 'P0002';
  end if;

  if v_session.status <> 'active' then
    raise exception 'session is not active' using errcode = '22023';
  end if;

  if p_table_number is null or p_table_number < 1 or p_table_number > v_session.table_count then
    raise exception 'invalid table number' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.session_encounters se
    where se.session_id = v_session.id
      and se.table_number = p_table_number
      and se.completed_at is null
  ) then
    raise exception 'table is already active' using errcode = '23505';
  end if;

  if p_pairing_id is null then
    select sp.*
    into v_pairing
    from private.list_session_scheduler_assignments(v_session.id) sug
    join public.session_pairings sp
      on sp.id = sug.pairing_id
    where sug.table_number = p_table_number
    order by sug.suggestion_rank asc
    limit 1
    for update;
  else
    select *
    into v_pairing
    from public.session_pairings
    where id = p_pairing_id
      and session_id = v_session.id
    for update;
  end if;

  if not found then
    raise exception 'no eligible pairing available' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.session_encounters se
    where se.session_id = v_session.id
      and se.completed_at is null
      and (
        se.player1_id in (v_pairing.player1_id, v_pairing.player2_id)
        or se.player2_id in (v_pairing.player1_id, v_pairing.player2_id)
      )
  ) then
    raise exception 'one or more pairing players are already active' using errcode = '23505';
  end if;

  select count(*)
  into v_active_count
  from public.session_encounters se
  where se.session_id = v_session.id
    and se.completed_at is null
    and se.pairing_id = v_pairing.id;

  if v_active_count > 0 then
    raise exception 'pairing is already active' using errcode = '23505';
  end if;

  v_target_wins := coalesce(p_target_wins, v_session.default_target_wins);
  v_max_games := coalesce(p_max_games, v_session.default_max_games);
  perform private.validate_series_format(v_target_wins, v_max_games);

  select coalesce(max(se.encounter_number), 0) + 1
  into v_encounter_number
  from public.session_encounters se
  where se.session_id = v_session.id;

  insert into public.session_encounters (
    session_id,
    pairing_id,
    encounter_number,
    table_number,
    player1_id,
    player2_id,
    target_wins,
    max_games,
    started_by_user_id,
    started_at
  )
  values (
    v_session.id,
    v_pairing.id,
    v_encounter_number,
    p_table_number,
    v_pairing.player1_id,
    v_pairing.player2_id,
    v_target_wins,
    v_max_games,
    auth.uid(),
    now()
  );

  insert into public.session_encounter_events (
    encounter_id,
    event_type,
    acted_by_user_id,
    payload
  )
  select
    se.id,
    'started',
    auth.uid(),
    jsonb_build_object(
      'table_number', se.table_number,
      'target_wins', se.target_wins,
      'max_games', se.max_games
    )
  from public.session_encounters se
  where se.session_id = v_session.id
    and se.encounter_number = v_encounter_number;

  return (
    select jsonb_build_object(
      'session_id', se.session_id,
      'encounter_id', se.id,
      'encounter_number', se.encounter_number,
      'table_number', se.table_number,
      'pairing_id', se.pairing_id,
      'player1_id', se.player1_id,
      'player2_id', se.player2_id,
      'target_wins', se.target_wins,
      'max_games', se.max_games
    )
    from public.session_encounters se
    where se.session_id = v_session.id
      and se.encounter_number = v_encounter_number
  );
end;
$$;
