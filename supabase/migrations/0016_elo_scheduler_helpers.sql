-- Rebuild scheduler helpers for game-balance-first fairness and optional Elo tiebreaks.
--
-- CALLING SPEC:
--   Inputs: run after 0015_remove_ties_and_refresh_views.sql.
--   Outputs: updates scheduler helper functions to prioritize player game balance, then
--            pair-repeat fairness, then wait fairness, and optionally Elo similarity.
--   Side effects: none outside function replacement.

begin;

drop function if exists private.list_session_scheduler_idle_players(uuid);

create or replace function private.list_session_scheduler_idle_players(p_session_id uuid)
returns table (
  player_id uuid,
  display_name text,
  rating numeric,
  completed_games_count integer,
  ready_since timestamptz,
  last_active_at timestamptz,
  last_table_number integer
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
  player_completed_games as (
    select completed.player_id, count(*)::int as completed_games_count
    from (
      select se.player1_id as player_id
      from public.session_encounters se
      where se.session_id = p_session_id
        and se.completed_at is not null
        and se.outcome in ('player1_win', 'player2_win')
      union all
      select se.player2_id as player_id
      from public.session_encounters se
      where se.session_id = p_session_id
        and se.completed_at is not null
        and se.outcome in ('player1_win', 'player2_win')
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
  )
  select
    sp.player_id,
    p.display_name,
    p.current_rating as rating,
    coalesce(pc.completed_games_count, 0) as completed_games_count,
    coalesce(greatest(pr.ready_since, sp.wait_started_at), sp.wait_started_at) as ready_since,
    coalesce(greatest(pa.last_active_at, sp.wait_started_at), sp.wait_started_at) as last_active_at,
    plt.last_table_number
  from session_row sr
  join public.session_players sp
    on sp.session_id = sr.id
   and sp.status = 'present'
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
  where ap.player_id is null;
$$;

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
  idle_players as (
    select *
    from private.list_session_scheduler_idle_players(p_session_id)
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
      ip1.completed_games_count as player1_completed_games_count,
      ip2.completed_games_count as player2_completed_games_count,
      abs(ip1.rating - ip2.rating) as elo_gap,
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
        select array_agg(pc.player_games order by pc.player_games asc, pc.player_id asc)
        from (
          select pair.player1_id as player_id, pair.player1_completed_games_count as player_games
          from pair_candidates pair
          where pair.pairing_id = any(rp.pairing_ids)
          union all
          select pair.player2_id as player_id, pair.player2_completed_games_count as player_games
          from pair_candidates pair
          where pair.pairing_id = any(rp.pairing_ids)
        ) as pc
      ) as game_profile,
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
        select case
          when (select elo_aware_scheduling from session_row limit 1) then
            array_agg(pc.elo_gap order by pc.elo_gap asc, pc.pairing_id asc)
          else null::numeric[]
        end
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as elo_profile,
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
      game_profile asc,
      pair_repeat_profile asc,
      wait_profile asc,
      elo_profile asc nulls last,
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

create or replace function private.list_session_scheduler_plan_assignments(p_session_id uuid)
returns table (
  plan_rank integer,
  table_number integer,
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
  idle_players as (
    select *
    from private.list_session_scheduler_idle_players(p_session_id)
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
      ip1.completed_games_count as player1_completed_games_count,
      ip2.completed_games_count as player2_completed_games_count,
      abs(ip1.rating - ip2.rating) as elo_gap,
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
        select array_agg(pc.player_games order by pc.player_games asc, pc.player_id asc)
        from (
          select pair.player1_id as player_id, pair.player1_completed_games_count as player_games
          from pair_candidates pair
          where pair.pairing_id = any(rp.pairing_ids)
          union all
          select pair.player2_id as player_id, pair.player2_completed_games_count as player_games
          from pair_candidates pair
          where pair.pairing_id = any(rp.pairing_ids)
        ) as pc
      ) as game_profile,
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
        select case
          when (select elo_aware_scheduling from session_row limit 1) then
            array_agg(pc.elo_gap order by pc.elo_gap asc, pc.pairing_id asc)
          else null::numeric[]
        end
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as elo_profile,
      (
        select array_agg(pc.pairing_id order by pc.pairing_id asc)
        from pair_candidates pc
        where pc.pairing_id = any(rp.pairing_ids)
      ) as canonical_pairing_ids
    from recursive_plans rp
    where rp.plan_size > 0
  ),
  ranked_plans as (
    select
      row_number() over (
        order by
          cp.plan_size desc,
          cp.game_profile asc,
          cp.pair_repeat_profile asc,
          cp.wait_profile asc,
          cp.elo_profile asc nulls last,
          cp.canonical_pairing_ids asc
      )::int as plan_rank,
      cp.*
    from candidate_plans cp
  ),
  plan_pair_order as (
    select
      rp.plan_rank,
      row_number() over (partition by rp.plan_rank order by pc.pairing_id asc)::bigint as pair_position,
      pc.*
    from ranked_plans rp
    join pair_candidates pc
      on pc.pairing_id = any(rp.pairing_ids)
  ),
  recursive_assignments as (
    select
      rp.plan_rank,
      0::bigint as pair_position,
      array[]::integer[] as table_numbers,
      0 as total_cost
    from ranked_plans rp
    union all
    select
      ra.plan_rank,
      ra.pair_position + 1,
      ra.table_numbers || ot.table_number,
      ra.total_cost
        + case
            when ppo.player1_last_table_number is null or ppo.player1_last_table_number = ot.table_number then 0
            else 1
          end
        + case
            when ppo.player2_last_table_number is null or ppo.player2_last_table_number = ot.table_number then 0
            else 1
          end
    from recursive_assignments ra
    join plan_pair_order ppo
      on ppo.plan_rank = ra.plan_rank
     and ppo.pair_position = ra.pair_position + 1
    join open_tables ot
      on ot.table_number <> all(ra.table_numbers)
  ),
  completed_assignments as (
    select ra.*
    from recursive_assignments ra
    join (
      select plan_rank, max(pair_position) as max_pair_position
      from plan_pair_order
      group by plan_rank
    ) as limits
      on limits.plan_rank = ra.plan_rank
     and limits.max_pair_position = ra.pair_position
  ),
  best_assignments as (
    select distinct on (ca.plan_rank)
      ca.plan_rank,
      ca.table_numbers,
      ca.total_cost
    from completed_assignments ca
    order by ca.plan_rank, ca.total_cost asc, ca.table_numbers asc
  ),
  assignment_rows as (
    select
      ba.plan_rank,
      ba.table_numbers[idx.position] as table_number,
      ppo.pairing_id,
      ppo.player1_id,
      ppo.player1_name,
      ppo.player2_id,
      ppo.player2_name,
      ppo.completed_count,
      ppo.last_completed_at,
      ppo.player1_last_active_at,
      ppo.player2_last_active_at
    from best_assignments ba
    join generate_subscripts(ba.table_numbers, 1) as idx(position)
      on true
    join plan_pair_order ppo
      on ppo.plan_rank = ba.plan_rank
     and ppo.pair_position = idx.position
  )
  select
    ar.plan_rank,
    ar.table_number,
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
  order by ar.plan_rank, ar.table_number, ar.pairing_id;
$$;

commit;
