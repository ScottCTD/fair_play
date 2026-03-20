-- Fair Play live-session refactor: account approvals, tie scoring, live tables.
--
-- CALLING SPEC:
--   Inputs: run after the earlier schema, RLS, and RPC migrations.
--   Outputs: removes player claims, adds live session pairings/encounters, and replaces
--            round-based RPCs/views with approval and table-oriented flows.
--   Side effects: migrates existing matches into encounter history and rebuilds ratings.

begin;

-- -----------------------------------------------------------------------------
-- Tear down old read models and claim RPCs
-- -----------------------------------------------------------------------------

drop view if exists public.claim_requests_view;
drop view if exists public.player_history;
drop view if exists public.rankings;
drop view if exists public.session_summaries_view;
drop view if exists public.session_players_view;
drop view if exists public.session_matches_view;

drop function if exists public.submit_claim_request(uuid, text);
drop function if exists public.approve_claim_request(uuid);
drop function if exists public.reject_claim_request(uuid);
drop function if exists public.create_session(text, uuid[]);
drop function if exists public.record_match_result(uuid, text, uuid);

-- -----------------------------------------------------------------------------
-- Access model: users and players are no longer linked
-- -----------------------------------------------------------------------------

alter table public.profiles
  drop constraint if exists profiles_claimed_player_fk;

alter table public.profiles
  drop column if exists claimed_player_id;

alter table public.players
  drop column if exists claimed_by_user_id;

alter table public.players
  add column if not exists ties_count integer not null default 0;

alter table public.players
  drop constraint if exists players_stats_consistent;

alter table public.players
  add constraint players_stats_consistent check (
    played_count >= 0
    and wins_count >= 0
    and losses_count >= 0
    and ties_count >= 0
    and played_count = wins_count + losses_count + ties_count
  );

drop table if exists public.player_claim_requests cascade;

-- -----------------------------------------------------------------------------
-- Sessions gain table count and default series format
-- -----------------------------------------------------------------------------

alter table public.sessions
  add column if not exists table_count integer not null default 1;

alter table public.sessions
  add column if not exists default_target_wins integer not null default 1;

alter table public.sessions
  add column if not exists default_max_games integer not null default 1;

alter table public.sessions
  drop constraint if exists sessions_table_count_positive;

alter table public.sessions
  add constraint sessions_table_count_positive
  check (table_count > 0);

alter table public.sessions
  drop constraint if exists sessions_default_format_consistent;

alter table public.sessions
  add constraint sessions_default_format_consistent
  check (
    default_target_wins > 0
    and default_max_games > 0
    and default_target_wins <= default_max_games
  );

-- -----------------------------------------------------------------------------
-- Pairings and encounters replace static matches
-- -----------------------------------------------------------------------------

create table if not exists public.session_pairings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  player1_id uuid not null references public.players(id) on delete restrict,
  player2_id uuid not null references public.players(id) on delete restrict,
  completed_count integer not null default 0,
  last_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint session_pairings_distinct_players check (player1_id <> player2_id),
  constraint session_pairings_canonical_order check (player1_id < player2_id),
  unique (session_id, player1_id, player2_id)
);

create table if not exists public.session_encounters (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  pairing_id uuid not null references public.session_pairings(id) on delete restrict,
  encounter_number integer not null,
  table_number integer not null,
  player1_id uuid not null references public.players(id) on delete restrict,
  player2_id uuid not null references public.players(id) on delete restrict,
  target_wins integer not null,
  max_games integer not null,
  outcome text check (outcome in ('player1_win', 'player2_win', 'tie', 'void')),
  winner_player_id uuid references public.players(id) on delete set null,
  started_by_user_id uuid references auth.users(id) on delete set null,
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  player1_rating_before numeric(10, 2),
  player1_rating_after numeric(10, 2),
  player2_rating_before numeric(10, 2),
  player2_rating_after numeric(10, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint session_encounters_distinct_players check (player1_id <> player2_id),
  constraint session_encounters_format_valid check (
    target_wins > 0
    and max_games > 0
    and target_wins <= max_games
  ),
  unique (session_id, encounter_number)
);

create unique index if not exists idx_session_encounters_active_pairing
on public.session_encounters (session_id, pairing_id)
where completed_at is null;

create unique index if not exists idx_session_encounters_active_table
on public.session_encounters (session_id, table_number)
where completed_at is null;

create index if not exists idx_session_encounters_session_started
on public.session_encounters (session_id, started_at desc);

create index if not exists idx_session_encounters_session_completed
on public.session_encounters (session_id, completed_at desc);

create table if not exists public.session_encounter_events (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references public.session_encounters(id) on delete cascade,
  event_type text not null check (event_type in ('started', 'completed', 'corrected')),
  acted_by_user_id uuid references auth.users(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

drop trigger if exists set_session_pairings_updated_at on public.session_pairings;
create trigger set_session_pairings_updated_at
before update on public.session_pairings
for each row execute function private.touch_updated_at();

drop trigger if exists set_session_encounters_updated_at on public.session_encounters;
create trigger set_session_encounters_updated_at
before update on public.session_encounters
for each row execute function private.touch_updated_at();

alter table public.session_pairings enable row level security;
alter table public.session_encounters enable row level security;
alter table public.session_encounter_events enable row level security;

drop policy if exists "Session pairings are readable by authenticated users" on public.session_pairings;
create policy "Session pairings are readable by authenticated users"
on public.session_pairings
for select
to authenticated
using (true);

drop policy if exists "Session encounters are readable by authenticated users" on public.session_encounters;
create policy "Session encounters are readable by authenticated users"
on public.session_encounters
for select
to authenticated
using (true);

drop policy if exists "Encounter events are readable by approved members and admins" on public.session_encounter_events;
create policy "Encounter events are readable by approved members and admins"
on public.session_encounter_events
for select
to authenticated
using (private.is_approved_member());

revoke all on public.session_pairings from anon, authenticated;
revoke all on public.session_encounters from anon, authenticated;
revoke all on public.session_encounter_events from anon, authenticated;

grant select on public.session_pairings to authenticated;
grant select on public.session_encounters to authenticated;

-- -----------------------------------------------------------------------------
-- Deterministic helpers
-- -----------------------------------------------------------------------------

create or replace function private.validate_series_format(
  p_target_wins integer,
  p_max_games integer
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if p_target_wins is null or p_target_wins < 1 then
    raise exception 'target_wins must be at least 1' using errcode = '22023';
  end if;

  if p_max_games is null or p_max_games < 1 then
    raise exception 'max_games must be at least 1' using errcode = '22023';
  end if;

  if p_target_wins > p_max_games then
    raise exception 'target_wins cannot exceed max_games' using errcode = '22023';
  end if;
end;
$$;

create or replace function private.rebuild_session_pairing_metrics(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  update public.session_pairings sp
  set completed_count = coalesce(metrics.completed_count, 0),
      last_completed_at = metrics.last_completed_at
  from (
    select
      sp_inner.id as pairing_id,
      count(se.id) filter (where se.outcome in ('player1_win', 'player2_win', 'tie'))::int as completed_count,
      max(se.completed_at) filter (where se.outcome in ('player1_win', 'player2_win', 'tie')) as last_completed_at
    from public.session_pairings sp_inner
    left join public.session_encounters se
      on se.pairing_id = sp_inner.id
    where sp_inner.session_id = p_session_id
    group by sp_inner.id
  ) as metrics
  where sp.id = metrics.pairing_id;
end;
$$;

create or replace function private.rebuild_player_ratings_from_encounters()
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_encounter record;
  v_player1 public.players%rowtype;
  v_player2 public.players%rowtype;
  v_expected1 numeric;
  v_expected2 numeric;
  v_score1 numeric;
  v_score2 numeric;
  v_rating_k numeric := 32;
  v_player1_after numeric;
  v_player2_after numeric;
begin
  update public.players
  set current_rating = 1000.00,
      played_count = 0,
      wins_count = 0,
      losses_count = 0,
      ties_count = 0,
      last_match_at = null,
      updated_at = now()
  where true;

  for v_encounter in
    select *
    from public.session_encounters
    where completed_at is not null
      and outcome is not null
    order by completed_at asc, encounter_number asc, id asc
  loop
    select * into v_player1
    from public.players
    where id = v_encounter.player1_id
    for update;

    select * into v_player2
    from public.players
    where id = v_encounter.player2_id
    for update;

    if v_encounter.outcome = 'void' then
      v_player1_after := v_player1.current_rating;
      v_player2_after := v_player2.current_rating;
    else
      v_expected1 := 1 / (
        1 + power(10::numeric, ((v_player2.current_rating - v_player1.current_rating) / 400::numeric))
      );
      v_expected2 := 1 - v_expected1;

      v_score1 := case
        when v_encounter.outcome = 'player1_win' then 1
        when v_encounter.outcome = 'player2_win' then 0
        else 0.5
      end;
      v_score2 := 1 - v_score1;

      v_player1_after := round(v_player1.current_rating + v_rating_k * (v_score1 - v_expected1), 2);
      v_player2_after := round(v_player2.current_rating + v_rating_k * (v_score2 - v_expected2), 2);

      update public.players
      set current_rating = v_player1_after,
          played_count = played_count + 1,
          wins_count = wins_count + case when v_encounter.outcome = 'player1_win' then 1 else 0 end,
          losses_count = losses_count + case when v_encounter.outcome = 'player2_win' then 1 else 0 end,
          ties_count = ties_count + case when v_encounter.outcome = 'tie' then 1 else 0 end,
          last_match_at = v_encounter.completed_at
      where id = v_player1.id;

      update public.players
      set current_rating = v_player2_after,
          played_count = played_count + 1,
          wins_count = wins_count + case when v_encounter.outcome = 'player2_win' then 1 else 0 end,
          losses_count = losses_count + case when v_encounter.outcome = 'player1_win' then 1 else 0 end,
          ties_count = ties_count + case when v_encounter.outcome = 'tie' then 1 else 0 end,
          last_match_at = v_encounter.completed_at
      where id = v_player2.id;
    end if;

    update public.session_encounters
    set winner_player_id = case
          when v_encounter.outcome = 'player1_win' then v_encounter.player1_id
          when v_encounter.outcome = 'player2_win' then v_encounter.player2_id
          else null
        end,
        player1_rating_before = v_player1.current_rating,
        player1_rating_after = v_player1_after,
        player2_rating_before = v_player2.current_rating,
        player2_rating_after = v_player2_after
    where id = v_encounter.id;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Data migration from round-based matches into encounters
--
-- Old matches included pre-generated future fixtures. Those unresolved rows were never live
-- table assignments, so only completed historical results should become encounters.
-- -----------------------------------------------------------------------------

insert into public.session_pairings (
  session_id,
  player1_id,
  player2_id
)
select
  sp1.session_id,
  least(sp1.player_id, sp2.player_id) as player1_id,
  greatest(sp1.player_id, sp2.player_id) as player2_id
from public.session_players sp1
join public.session_players sp2
  on sp2.session_id = sp1.session_id
 and sp2.seed_order > sp1.seed_order
on conflict (session_id, player1_id, player2_id) do nothing;

insert into public.session_encounters (
  session_id,
  pairing_id,
  encounter_number,
  table_number,
  player1_id,
  player2_id,
  target_wins,
  max_games,
  outcome,
  winner_player_id,
  started_by_user_id,
  recorded_by_user_id,
  started_at,
  completed_at,
  player1_rating_before,
  player1_rating_after,
  player2_rating_before,
  player2_rating_after,
  created_at,
  updated_at
)
select
  m.session_id,
  sp.id as pairing_id,
  row_number() over (
    partition by m.session_id
    order by coalesce(m.round_number, 1), m.sequence_number, m.created_at, m.id
  ) as encounter_number,
  1 as table_number,
  m.player1_id,
  m.player2_id,
  1 as target_wins,
  1 as max_games,
  m.outcome,
  m.winner_player_id,
  m.recorded_by_user_id,
  m.recorded_by_user_id,
  m.created_at,
  m.completed_at,
  m.player1_rating_before,
  m.player1_rating_after,
  m.player2_rating_before,
  m.player2_rating_after,
  m.created_at,
  m.updated_at
from public.matches m
join public.session_pairings sp
  on sp.session_id = m.session_id
 and sp.player1_id = least(m.player1_id, m.player2_id)
 and sp.player2_id = greatest(m.player1_id, m.player2_id)
where m.completed_at is not null
   or m.outcome is not null;

insert into public.session_encounter_events (
  encounter_id,
  event_type,
  acted_by_user_id,
  payload,
  created_at
)
select
  se.id,
  case when se.completed_at is null then 'started' else 'completed' end,
  coalesce(se.recorded_by_user_id, se.started_by_user_id),
  jsonb_build_object(
    'table_number', se.table_number,
    'target_wins', se.target_wins,
    'max_games', se.max_games,
    'outcome', se.outcome
  ),
  coalesce(se.completed_at, se.started_at)
from public.session_encounters se;

do $$
declare
  v_session_id uuid;
begin
  for v_session_id in
    select id
    from public.sessions
  loop
    perform private.rebuild_session_pairing_metrics(v_session_id);
  end loop;
end;
$$;

select private.rebuild_player_ratings_from_encounters();

drop table if exists public.matches cascade;

-- -----------------------------------------------------------------------------
-- New read models
-- -----------------------------------------------------------------------------

create or replace view public.rankings
with (security_invoker = true)
as
select
  p.id as player_id,
  p.display_name,
  p.status,
  p.current_rating,
  p.played_count,
  p.wins_count,
  p.losses_count,
  p.ties_count,
  p.last_match_at,
  case
    when p.played_count = 0 then 0
    else round((p.wins_count::numeric / p.played_count::numeric) * 100, 1)
  end as win_rate,
  dense_rank() over (
    order by p.current_rating desc, p.wins_count desc, p.losses_count asc, p.display_name asc
  ) as rank
from public.players p
where p.status = 'active';

create or replace view public.player_history
with (security_invoker = true)
as
select
  se.id as encounter_id,
  se.session_id,
  s.title as session_title,
  s.status as session_status,
  se.encounter_number,
  se.player1_id as player_id,
  p1.display_name as player_name,
  se.player2_id as opponent_id,
  p2.display_name as opponent_name,
  se.outcome,
  case
    when se.outcome = 'void' then 'void'
    when se.outcome = 'tie' then 'tie'
    when se.outcome = 'player1_win' then 'win'
    else 'loss'
  end as result_label,
  se.target_wins,
  se.max_games,
  se.player1_rating_before as rating_before,
  se.player1_rating_after as rating_after,
  round(coalesce(se.player1_rating_after, se.player1_rating_before) - coalesce(se.player1_rating_before, 0), 2) as rating_delta,
  se.completed_at
from public.session_encounters se
join public.sessions s on s.id = se.session_id
join public.players p1 on p1.id = se.player1_id
join public.players p2 on p2.id = se.player2_id
where se.outcome is not null

union all

select
  se.id as encounter_id,
  se.session_id,
  s.title as session_title,
  s.status as session_status,
  se.encounter_number,
  se.player2_id as player_id,
  p2.display_name as player_name,
  se.player1_id as opponent_id,
  p1.display_name as opponent_name,
  se.outcome,
  case
    when se.outcome = 'void' then 'void'
    when se.outcome = 'tie' then 'tie'
    when se.outcome = 'player2_win' then 'win'
    else 'loss'
  end as result_label,
  se.target_wins,
  se.max_games,
  se.player2_rating_before as rating_before,
  se.player2_rating_after as rating_after,
  round(coalesce(se.player2_rating_after, se.player2_rating_before) - coalesce(se.player2_rating_before, 0), 2) as rating_delta,
  se.completed_at
from public.session_encounters se
join public.sessions s on s.id = se.session_id
join public.players p1 on p1.id = se.player1_id
join public.players p2 on p2.id = se.player2_id
where se.outcome is not null;

create or replace view public.pending_profiles_view
with (security_invoker = true)
as
select
  p.id,
  p.email,
  p.display_name,
  p.role,
  p.status,
  p.created_at,
  p.approved_at
from public.profiles p
where p.status = 'pending';

create or replace view public.session_summaries_view
with (security_invoker = true)
as
select
  s.id,
  s.title,
  s.status,
  s.created_at,
  s.completed_at,
  s.table_count,
  s.default_target_wins,
  s.default_max_games,
  count(distinct sp.player_id)::int as player_count,
  count(distinct spg.id)::int as unique_pair_count,
  count(distinct spg.id) filter (where spg.completed_count > 0)::int as covered_pair_count,
  count(distinct se.id) filter (where se.completed_at is null)::int as active_table_count,
  greatest(
    s.table_count - count(distinct se.id) filter (where se.completed_at is null),
    0
  )::int as open_table_count,
  count(distinct se.id) filter (where se.completed_at is not null)::int as completed_encounter_count
from public.sessions s
left join public.session_players sp
  on sp.session_id = s.id
left join public.session_pairings spg
  on spg.session_id = s.id
left join public.session_encounters se
  on se.session_id = s.id
group by
  s.id,
  s.title,
  s.status,
  s.created_at,
  s.completed_at,
  s.table_count,
  s.default_target_wins,
  s.default_max_games;

create or replace view public.session_players_view
with (security_invoker = true)
as
select
  sp.session_id,
  sp.player_id,
  sp.seed_order,
  p.display_name,
  p.current_rating as rating
from public.session_players sp
join public.players p on p.id = sp.player_id;

create or replace view public.session_tables_view
with (security_invoker = true)
as
select
  s.id as session_id,
  table_slot.table_number,
  active.id as encounter_id,
  active.pairing_id,
  active.encounter_number,
  active.player1_id,
  p1.display_name as player1_name,
  active.player2_id,
  p2.display_name as player2_name,
  active.target_wins,
  active.max_games,
  active.started_at,
  active.started_by_user_id,
  (active.id is not null) as is_active
from public.sessions s
cross join lateral generate_series(1, s.table_count) as table_slot(table_number)
left join public.session_encounters active
  on active.session_id = s.id
 and active.table_number = table_slot.table_number
 and active.completed_at is null
left join public.players p1 on p1.id = active.player1_id
left join public.players p2 on p2.id = active.player2_id;

create or replace view public.session_completed_encounters_view
with (security_invoker = true)
as
select
  se.id,
  se.session_id,
  se.pairing_id,
  se.encounter_number,
  se.table_number,
  se.player1_id,
  p1.display_name as player1_name,
  se.player2_id,
  p2.display_name as player2_name,
  se.target_wins,
  se.max_games,
  se.outcome,
  se.winner_player_id,
  se.started_at,
  se.completed_at,
  se.recorded_by_user_id,
  se.player1_rating_before,
  se.player1_rating_after,
  se.player2_rating_before,
  se.player2_rating_after
from public.session_encounters se
join public.players p1 on p1.id = se.player1_id
join public.players p2 on p2.id = se.player2_id
where se.completed_at is not null;

grant select on public.rankings to authenticated;
grant select on public.player_history to authenticated;
grant select on public.pending_profiles_view to authenticated;
grant select on public.session_summaries_view to authenticated;
grant select on public.session_players_view to authenticated;
grant select on public.session_tables_view to authenticated;
grant select on public.session_completed_encounters_view to authenticated;

-- -----------------------------------------------------------------------------
-- New admin, session, and scheduler RPCs
-- -----------------------------------------------------------------------------

create or replace function public.approve_profile(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
begin
  perform private.require_admin();

  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;

  update public.profiles
  set status = 'approved',
      approved_at = now()
  where id = v_profile.id;

  return jsonb_build_object(
    'profile_id', v_profile.id,
    'status', 'approved'
  );
end;
$$;

create or replace function public.block_profile(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
begin
  perform private.require_admin();

  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;

  update public.profiles
  set status = 'blocked'
  where id = v_profile.id;

  return jsonb_build_object(
    'profile_id', v_profile.id,
    'status', 'blocked'
  );
end;
$$;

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
    v_title := 'Live Session';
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
    'unique_pair_count', v_pair_count
  );
end;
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
  with session_row as (
    select *
    from public.sessions
    where id = p_session_id
  ),
  active_players as (
    select player1_id as player_id
    from public.session_encounters
    where session_id = p_session_id
      and completed_at is null
    union
    select player2_id as player_id
    from public.session_encounters
    where session_id = p_session_id
      and completed_at is null
  ),
  player_activity as (
    select
      activity.player_id,
      max(activity.activity_at) as last_active_at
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
  candidates as (
    select
      sp.id as pairing_id,
      sp.player1_id,
      p1.display_name as player1_name,
      sp.player2_id,
      p2.display_name as player2_name,
      sp.completed_count,
      sp.last_completed_at,
      coalesce(pa1.last_active_at, sr.created_at) as player1_last_active_at,
      coalesce(pa2.last_active_at, sr.created_at) as player2_last_active_at
    from public.session_pairings sp
    join session_row sr on sr.id = sp.session_id
    join public.players p1 on p1.id = sp.player1_id
    join public.players p2 on p2.id = sp.player2_id
    left join player_activity pa1 on pa1.player_id = sp.player1_id
    left join player_activity pa2 on pa2.player_id = sp.player2_id
    where not exists (
      select 1
      from active_players ap
      where ap.player_id in (sp.player1_id, sp.player2_id)
    )
      and not exists (
        select 1
        from public.session_encounters se
        where se.session_id = sp.session_id
          and se.pairing_id = sp.id
          and se.completed_at is null
      )
  )
  select
    c.pairing_id,
    c.player1_id,
    c.player1_name,
    c.player2_id,
    c.player2_name,
    c.completed_count,
    c.last_completed_at,
    c.player1_last_active_at,
    c.player2_last_active_at,
    row_number() over (
      order by
        c.completed_count asc,
        greatest(c.player1_last_active_at, c.player2_last_active_at) asc,
        least(c.player1_last_active_at, c.player2_last_active_at) asc,
        coalesce(c.last_completed_at, '-infinity'::timestamptz) asc,
        c.player1_id,
        c.player2_id
    )::int as suggestion_rank
  from candidates c
  order by suggestion_rank;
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
  perform private.require_approved_member();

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
    from public.list_session_suggestions(v_session.id) sug
    join public.session_pairings sp on sp.id = sug.pairing_id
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
  perform private.require_approved_member();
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

  if p_outcome is null or p_outcome not in ('player1_win', 'player2_win', 'tie', 'void') then
    raise exception 'invalid encounter outcome' using errcode = '22023';
  end if;

  if p_outcome in ('tie', 'void') then
    if p_winner_player_id is not null then
      raise exception 'winner_player_id must be null for tie or void' using errcode = '22023';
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
  perform private.require_approved_member();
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

  if p_outcome is null or p_outcome not in ('player1_win', 'player2_win', 'tie', 'void') then
    raise exception 'invalid encounter outcome' using errcode = '22023';
  end if;

  if p_outcome in ('tie', 'void') then
    if p_winner_player_id is not null then
      raise exception 'winner_player_id must be null for tie or void' using errcode = '22023';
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

create or replace function public.complete_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_session public.sessions%rowtype;
begin
  perform private.require_approved_member();

  select * into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'session not found' using errcode = 'P0002';
  end if;

  if v_session.status = 'completed' then
    return jsonb_build_object('session_id', v_session.id, 'status', v_session.status);
  end if;

  if exists (
    select 1
    from public.session_encounters se
    where se.session_id = v_session.id
      and se.completed_at is null
  ) then
    raise exception 'cannot complete a session with active tables' using errcode = '22023';
  end if;

  update public.sessions
  set status = 'completed',
      completed_at = now()
  where id = v_session.id;

  return jsonb_build_object(
    'session_id', v_session.id,
    'status', 'completed'
  );
end;
$$;

revoke all on function public.approve_profile(uuid) from public;
revoke all on function public.block_profile(uuid) from public;
revoke all on function public.create_player(text) from public;
revoke all on function public.create_session(text, uuid[], integer, integer, integer) from public;
revoke all on function public.list_session_suggestions(uuid) from public;
revoke all on function public.start_session_encounter(uuid, integer, uuid, integer, integer) from public;
revoke all on function public.record_session_encounter(uuid, text, uuid, integer, integer) from public;
revoke all on function public.correct_session_encounter(uuid, text, uuid, text, integer, integer) from public;
revoke all on function public.complete_session(uuid) from public;

grant execute on function public.approve_profile(uuid) to authenticated;
grant execute on function public.block_profile(uuid) to authenticated;
grant execute on function public.create_player(text) to authenticated;
grant execute on function public.create_session(text, uuid[], integer, integer, integer) to authenticated;
grant execute on function public.list_session_suggestions(uuid) to authenticated;
grant execute on function public.start_session_encounter(uuid, integer, uuid, integer, integer) to authenticated;
grant execute on function public.record_session_encounter(uuid, text, uuid, integer, integer) to authenticated;
grant execute on function public.correct_session_encounter(uuid, text, uuid, text, integer, integer) to authenticated;
grant execute on function public.complete_session(uuid) to authenticated;

commit;
