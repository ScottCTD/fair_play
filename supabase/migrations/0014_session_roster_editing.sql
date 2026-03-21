-- Fair Play live session roster editing.
-- CALLING SPEC:
--   Inputs: run after the live-session scheduler and table-suggestion migrations.
--   Outputs: adds roster status/wait tracking, updates scheduler helpers to respect
--            present-only roster selection, and exposes admin-only roster editing RPCs.
--   Side effects: backfills roster wait timestamps from session creation time and creates
--                missing pairings when a player is added to an active session.
begin;
alter table public.session_players
  add column if not exists status text not null default 'present'
    check (status in ('present', 'paused'));
alter table public.session_players
  add column if not exists wait_started_at timestamptz;
update public.session_players sp
set wait_started_at = s.created_at
from public.sessions s
where s.id = sp.session_id
  and sp.wait_started_at is null;
alter table public.session_players
  alter column wait_started_at set default now();
alter table public.session_players
  alter column wait_started_at set not null;
drop view if exists public.session_players_view;
create view public.session_players_view
with (security_invoker = true)
as
select
  sp.session_id,
  sp.player_id,
  sp.seed_order,
  sp.status,
  sp.wait_started_at,
  p.display_name,
  p.current_rating as rating
from public.session_players sp
join public.players p on p.id = sp.player_id;
grant select on public.session_players_view to anon, authenticated;
create or replace function private.list_session_scheduler_idle_players(p_session_id uuid)
returns table (
  player_id uuid,
  display_name text,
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
  )
  select
    sp.player_id,
    p.display_name,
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
  ranked_plans as (
    select
      row_number() over (
        order by
          cp.plan_size desc,
          cp.pair_repeat_profile asc,
          cp.wait_profile asc,
          cp.game_profile asc,
          cp.recency_profile asc,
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
create or replace function public.add_session_player(
  p_session_id uuid,
  p_player_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_session public.sessions%rowtype;
  v_player public.players%rowtype;
  v_seed_order integer;
  v_pairings_created integer;
  v_wait_started_at timestamptz;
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

  select *
  into v_player
  from public.players
  where id = p_player_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'player must exist and be active' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.session_players sp
    where sp.session_id = p_session_id
      and sp.player_id = p_player_id
  ) then
    raise exception 'player is already in the session roster' using errcode = '23505';
  end if;

  select coalesce(max(sp.seed_order), 0) + 1
  into v_seed_order
  from public.session_players sp
  where sp.session_id = p_session_id;

  v_wait_started_at := now();

  insert into public.session_players (
    session_id,
    player_id,
    seed_order,
    status,
    wait_started_at
  )
  values (
    p_session_id,
    p_player_id,
    v_seed_order,
    'present',
    v_wait_started_at
  );

  with existing_members as (
    select sp.player_id
    from public.session_players sp
    where sp.session_id = p_session_id
      and sp.player_id <> p_player_id
  ),
  inserted_pairings as (
    insert into public.session_pairings (
      session_id,
      player1_id,
      player2_id
    )
    select
      p_session_id,
      least(p_player_id, em.player_id),
      greatest(p_player_id, em.player_id)
    from existing_members em
    on conflict do nothing
    returning 1
  )
  select count(*)
  into v_pairings_created
  from inserted_pairings;

  return jsonb_build_object(
    'session_id', p_session_id,
    'player_id', p_player_id,
    'seed_order', v_seed_order,
    'status', 'present',
    'wait_started_at', v_wait_started_at,
    'pairings_created', v_pairings_created
  );
end;
$$;
create or replace function public.set_session_player_status(
  p_session_id uuid,
  p_player_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_session public.sessions%rowtype;
  v_session_player public.session_players%rowtype;
  v_wait_started_at timestamptz;
begin
  perform private.require_admin();

  if p_status not in ('present', 'paused') then
    raise exception 'invalid session player status' using errcode = '22023';
  end if;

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

  select *
  into v_session_player
  from public.session_players sp
  where sp.session_id = p_session_id
    and sp.player_id = p_player_id
  for update;

  if not found then
    raise exception 'player is not in the session roster' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.session_encounters se
    where se.session_id = p_session_id
      and se.completed_at is null
      and (
        se.player1_id = p_player_id
        or se.player2_id = p_player_id
      )
  ) then
    raise exception 'player is active in an encounter' using errcode = '23505';
  end if;

  v_wait_started_at := case
    when p_status = 'present' and v_session_player.status <> 'present' then now()
    else v_session_player.wait_started_at
  end;

  update public.session_players
  set status = p_status,
      wait_started_at = v_wait_started_at
  where session_id = p_session_id
    and player_id = p_player_id
  returning * into v_session_player;

  return jsonb_build_object(
    'session_id', p_session_id,
    'player_id', p_player_id,
    'seed_order', v_session_player.seed_order,
    'status', v_session_player.status,
    'wait_started_at', v_session_player.wait_started_at
  );
end;
$$;
revoke all on function public.add_session_player(uuid, uuid) from public;
grant execute on function public.add_session_player(uuid, uuid) to authenticated;
revoke all on function public.set_session_player_status(uuid, uuid, text) from public;
grant execute on function public.set_session_player_status(uuid, uuid, text) to authenticated;

commit;
