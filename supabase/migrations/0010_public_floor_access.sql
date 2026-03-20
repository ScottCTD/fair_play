-- Fair Play public floor access refactor.
--
-- CALLING SPEC:
--   Inputs: run after the existing live-session and admin-reset migrations.
--   Outputs: removes approval-era account state and opens live-session reads/writes to the public floor.
--   Side effects: drops pending approval artifacts, simplifies admin auth to role-only, and grants anon read/edit access
--     for live-session operations while keeping roster creation and destructive admin actions authenticated.

begin;

drop view if exists public.pending_profiles_view;

drop function if exists public.approve_profile(uuid);
drop function if exists public.block_profile(uuid);

alter table public.profiles
  drop column if exists status,
  drop column if exists approved_at;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  );
$$;

create or replace function private.require_admin()
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if not private.is_admin() then
    raise exception 'admin privileges required' using errcode = '42501';
  end if;
end;
$$;

drop policy if exists "Players are readable by authenticated users" on public.players;
create policy "Players are readable by everyone"
on public.players
for select
to public
using (true);

drop policy if exists "Sessions are readable by authenticated users" on public.sessions;
create policy "Sessions are readable by everyone"
on public.sessions
for select
to public
using (true);

drop policy if exists "Session players are readable by authenticated users" on public.session_players;
create policy "Session players are readable by everyone"
on public.session_players
for select
to public
using (true);

drop policy if exists "Session pairings are readable by authenticated users" on public.session_pairings;
create policy "Session pairings are readable by everyone"
on public.session_pairings
for select
to public
using (true);

drop policy if exists "Session encounters are readable by authenticated users" on public.session_encounters;
create policy "Session encounters are readable by everyone"
on public.session_encounters
for select
to public
using (true);

drop policy if exists "Encounter events are readable by approved members and admins" on public.session_encounter_events;

revoke all on public.players from anon, authenticated;
revoke all on public.sessions from anon, authenticated;
revoke all on public.session_players from anon, authenticated;
revoke all on public.session_pairings from anon, authenticated;
revoke all on public.session_encounters from anon, authenticated;

grant select on public.players to anon, authenticated;
grant select on public.sessions to anon, authenticated;
grant select on public.session_players to anon, authenticated;
grant select on public.session_pairings to anon, authenticated;
grant select on public.session_encounters to anon, authenticated;

grant select on public.rankings to anon, authenticated;
grant select on public.player_history to anon, authenticated;
grant select on public.session_summaries_view to anon, authenticated;
grant select on public.session_players_view to anon, authenticated;
grant select on public.session_tables_view to anon, authenticated;
grant select on public.session_completed_encounters_view to anon, authenticated;

create or replace function public.create_player(p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_name text;
  v_player public.players%rowtype;
begin
  perform private.require_admin();

  v_name := nullif(trim(coalesce(p_display_name, '')), '');
  if v_name is null then
    raise exception 'player name is required' using errcode = '22023';
  end if;

  insert into public.players (
    display_name,
    normalized_name,
    status,
    created_by_user_id
  )
  values (
    v_name,
    private.normalize_name(v_name),
    'active',
    auth.uid()
  )
  returning * into v_player;

  return jsonb_build_object(
    'player_id', v_player.id,
    'display_name', v_player.display_name,
    'status', v_player.status,
    'current_rating', v_player.current_rating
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

revoke all on function public.create_player(text) from public;
revoke all on function public.create_session(text, uuid[], integer, integer, integer) from public;
revoke all on function public.list_session_suggestions(uuid) from public;
revoke all on function public.start_session_encounter(uuid, integer, uuid, integer, integer) from public;
revoke all on function public.record_session_encounter(uuid, text, uuid, integer, integer) from public;
revoke all on function public.correct_session_encounter(uuid, text, uuid, text, integer, integer) from public;
revoke all on function public.complete_session(uuid) from public;

grant execute on function public.create_player(text) to authenticated;
grant execute on function public.create_session(text, uuid[], integer, integer, integer) to authenticated;
grant execute on function public.list_session_suggestions(uuid) to anon, authenticated;
grant execute on function public.start_session_encounter(uuid, integer, uuid, integer, integer) to anon, authenticated;
grant execute on function public.record_session_encounter(uuid, text, uuid, integer, integer) to anon, authenticated;
grant execute on function public.correct_session_encounter(uuid, text, uuid, text, integer, integer) to anon, authenticated;
grant execute on function public.complete_session(uuid) to anon, authenticated;

drop function if exists private.require_approved_member();
drop function if exists private.is_approved_member();
drop function if exists private.require_app_user();
drop function if exists private.current_profile_status();

commit;
