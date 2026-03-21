-- Add per-game encounter tracking for best-of session play.
--
-- CALLING SPEC:
--   Inputs: run after 0017_session_settings_and_outcomes.sql.
--   Outputs: adds session_encounter_games, tightens BO validation, exposes game rows in
--            session views, and rebuilds encounter-level Elo from recorded game winners.
--   Side effects: replaces session encounter RPCs with per-game payloads.

begin;

create table if not exists public.session_encounter_games (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references public.session_encounters(id) on delete cascade,
  game_number integer not null,
  winner_player_id uuid not null references public.players(id) on delete restrict,
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint session_encounter_games_game_number_positive check (game_number > 0),
  unique (encounter_id, game_number)
);

alter table public.session_encounter_games enable row level security;

drop policy if exists "Session encounter games are readable by authenticated users" on public.session_encounter_games;
create policy "Session encounter games are readable by authenticated users"
on public.session_encounter_games
for select
to authenticated
using (true);

grant select on public.session_encounter_games to authenticated;

alter table public.sessions
  drop constraint if exists sessions_default_format_consistent;

alter table public.sessions
  add constraint sessions_default_format_consistent
  check (
    default_target_wins > 0
    and default_max_games > 0
    and mod(default_max_games, 2) = 1
    and default_target_wins = ((default_max_games + 1) / 2)
  );

alter table public.session_encounters
  drop constraint if exists session_encounters_format_valid;

alter table public.session_encounters
  add constraint session_encounters_format_valid
  check (
    target_wins > 0
    and max_games > 0
    and mod(max_games, 2) = 1
    and target_wins = ((max_games + 1) / 2)
  );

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

  if mod(p_max_games, 2) = 0 then
    raise exception 'max_games must be an odd best-of length' using errcode = '22023';
  end if;

  if p_target_wins <> ((p_max_games + 1) / 2) then
    raise exception 'target_wins must equal wins needed for the best-of length' using errcode = '22023';
  end if;
end;
$$;

create or replace function private.validate_session_encounter_games(
  p_games jsonb,
  p_target_wins integer,
  p_max_games integer,
  p_player1_id uuid,
  p_player2_id uuid,
  p_require_complete boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_game_index integer;
  v_player1_key text := p_player1_id::text;
  v_player2_key text := p_player2_id::text;
  v_winner_key text;
  v_player1_wins integer := 0;
  v_player2_wins integer := 0;
  v_seen_gap boolean := false;
  v_clinched boolean := false;
begin
  if p_games is null or jsonb_typeof(p_games) <> 'array' then
    raise exception 'games must be a json array' using errcode = '22023';
  end if;

  if jsonb_array_length(p_games) <> p_max_games then
    raise exception 'games array must match max_games length' using errcode = '22023';
  end if;

  for v_game_index in 0..(p_max_games - 1) loop
    v_winner_key := nullif(trim(coalesce(p_games ->> v_game_index, '')), '');

    if v_winner_key is null then
      v_seen_gap := true;
      continue;
    end if;

    if v_clinched then
      raise exception 'games cannot be recorded after the series is decided' using errcode = '22023';
    end if;

    if v_seen_gap then
      raise exception 'game winners must be recorded in order without gaps' using errcode = '22023';
    end if;

    if v_winner_key not in (v_player1_key, v_player2_key) then
      raise exception 'game winner must match one of the encounter players' using errcode = '22023';
    end if;

    if v_winner_key = v_player1_key then
      v_player1_wins := v_player1_wins + 1;
    else
      v_player2_wins := v_player2_wins + 1;
    end if;

    if v_player1_wins >= p_target_wins or v_player2_wins >= p_target_wins then
      v_clinched := true;
    end if;
  end loop;

  if p_require_complete and not v_clinched then
    raise exception 'series must be complete before submission' using errcode = '22023';
  end if;
end;
$$;

create or replace function private.sync_session_encounter_games(
  p_encounter_id uuid,
  p_games jsonb,
  p_recorded_by_user_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  delete from public.session_encounter_games
  where encounter_id = p_encounter_id;

  insert into public.session_encounter_games (
    encounter_id,
    game_number,
    winner_player_id,
    recorded_by_user_id,
    completed_at
  )
  select
    p_encounter_id,
    game_slots.game_number,
    game_slots.winner_player_id,
    p_recorded_by_user_id,
    now()
  from (
    select
      gs.game_number,
      nullif(trim(coalesce(p_games ->> (gs.game_number - 1), '')), '')::uuid as winner_player_id
    from generate_series(1, jsonb_array_length(p_games)) as gs(game_number)
  ) as game_slots
  where game_slots.winner_player_id is not null;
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
  v_game record;
  v_player1 public.players%rowtype;
  v_player2 public.players%rowtype;
  v_expected1 numeric;
  v_expected2 numeric;
  v_score1 numeric;
  v_score2 numeric;
  v_rating_k numeric := 32;
  v_player1_after numeric;
  v_player2_after numeric;
  v_player1_before numeric;
  v_player2_before numeric;
begin
  update public.players
  set current_rating = 1000.00,
      played_count = 0,
      wins_count = 0,
      losses_count = 0,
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

    v_player1_before := v_player1.current_rating;
    v_player2_before := v_player2.current_rating;
    v_player1_after := v_player1.current_rating;
    v_player2_after := v_player2.current_rating;

    if v_encounter.outcome <> 'void' then
      for v_game in
        select winner_player_id
        from public.session_encounter_games
        where encounter_id = v_encounter.id
        order by game_number asc, id asc
      loop
        v_expected1 := 1 / (
          1 + power(10::numeric, ((v_player2_after - v_player1_after) / 400::numeric))
        );
        v_expected2 := 1 - v_expected1;

        v_score1 := case
          when v_game.winner_player_id = v_encounter.player1_id then 1
          else 0
        end;
        v_score2 := 1 - v_score1;

        v_player1_after := round(v_player1_after + v_rating_k * (v_score1 - v_expected1), 2);
        v_player2_after := round(v_player2_after + v_rating_k * (v_score2 - v_expected2), 2);
      end loop;

      update public.players
      set current_rating = v_player1_after,
          played_count = played_count + 1,
          wins_count = wins_count + case when v_encounter.outcome = 'player1_win' then 1 else 0 end,
          losses_count = losses_count + case when v_encounter.outcome = 'player2_win' then 1 else 0 end,
          last_match_at = v_encounter.completed_at,
          updated_at = now()
      where id = v_player1.id;

      update public.players
      set current_rating = v_player2_after,
          played_count = played_count + 1,
          wins_count = wins_count + case when v_encounter.outcome = 'player2_win' then 1 else 0 end,
          losses_count = losses_count + case when v_encounter.outcome = 'player1_win' then 1 else 0 end,
          last_match_at = v_encounter.completed_at,
          updated_at = now()
      where id = v_player2.id;
    end if;

    update public.session_encounters
    set winner_player_id = case
          when v_encounter.outcome = 'player1_win' then v_player1.id
          when v_encounter.outcome = 'player2_win' then v_player2.id
          else null
        end,
        player1_rating_before = v_player1_before,
        player1_rating_after = v_player1_after,
        player2_rating_before = v_player2_before,
        player2_rating_after = v_player2_after
    where id = v_encounter.id;
  end loop;
end;
$$;

drop view if exists public.session_tables_view;
create view public.session_tables_view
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
  (active.id is not null) as is_active,
  coalesce(active_games.games, '[]'::jsonb) as games,
  coalesce(active_games.player1_game_wins, 0)::int as player1_game_wins,
  coalesce(active_games.player2_game_wins, 0)::int as player2_game_wins,
  coalesce(
    nullif(trim(s.table_names[table_slot.table_number]), ''),
    public.default_session_table_label(table_slot.table_number)
  ) as table_name
from public.sessions s
cross join lateral generate_series(1, s.table_count) as table_slot(table_number)
left join public.session_encounters active
  on active.session_id = s.id
 and active.table_number = table_slot.table_number
 and active.completed_at is null
left join public.players p1 on p1.id = active.player1_id
left join public.players p2 on p2.id = active.player2_id
left join lateral (
  select
    jsonb_agg(
      jsonb_build_object(
        'game_number', seg.game_number,
        'winner_player_id', seg.winner_player_id,
        'completed_at', seg.completed_at
      )
      order by seg.game_number asc
    ) as games,
    count(*) filter (where seg.winner_player_id = active.player1_id) as player1_game_wins,
    count(*) filter (where seg.winner_player_id = active.player2_id) as player2_game_wins
  from public.session_encounter_games seg
  where seg.encounter_id = active.id
) as active_games on true;

drop view if exists public.session_completed_encounters_view;
create view public.session_completed_encounters_view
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
  se.player2_rating_after,
  coalesce(completed_games.games, '[]'::jsonb) as games,
  coalesce(completed_games.player1_game_wins, 0)::int as player1_game_wins,
  coalesce(completed_games.player2_game_wins, 0)::int as player2_game_wins
from public.session_encounters se
join public.players p1 on p1.id = se.player1_id
join public.players p2 on p2.id = se.player2_id
left join lateral (
  select
    jsonb_agg(
      jsonb_build_object(
        'game_number', seg.game_number,
        'winner_player_id', seg.winner_player_id,
        'completed_at', seg.completed_at
      )
      order by seg.game_number asc
    ) as games,
    count(*) filter (where seg.winner_player_id = se.player1_id) as player1_game_wins,
    count(*) filter (where seg.winner_player_id = se.player2_id) as player2_game_wins
  from public.session_encounter_games seg
  where seg.encounter_id = se.id
) as completed_games on true
where se.completed_at is not null;

grant select on public.session_tables_view to authenticated;
grant select on public.session_completed_encounters_view to authenticated;

drop function if exists public.record_session_encounter(uuid, text, uuid, integer, integer);
drop function if exists public.correct_session_encounter(uuid, text, uuid, text, integer, integer);

create or replace function public.record_session_encounter(
  p_encounter_id uuid,
  p_is_void boolean default false,
  p_games jsonb default '[]'::jsonb,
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
  v_player1_game_wins integer := 0;
  v_player2_game_wins integer := 0;
  v_outcome text;
  v_completed_at timestamptz;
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

  v_target_wins := coalesce(p_target_wins, v_encounter.target_wins);
  v_max_games := coalesce(p_max_games, v_encounter.max_games);
  perform private.validate_series_format(v_target_wins, v_max_games);

  if coalesce(p_is_void, false) then
    perform private.sync_session_encounter_games(v_encounter.id, '[]'::jsonb, auth.uid());

    update public.session_encounters
    set outcome = 'void',
        winner_player_id = null,
        target_wins = v_target_wins,
        max_games = v_max_games,
        recorded_by_user_id = auth.uid(),
        completed_at = now(),
        player1_rating_before = null,
        player1_rating_after = null,
        player2_rating_before = null,
        player2_rating_after = null
    where id = v_encounter.id
    returning completed_at into v_completed_at;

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
        'outcome', 'void',
        'winner_player_id', null,
        'target_wins', v_target_wins,
        'max_games', v_max_games,
        'games', '[]'::jsonb
      )
    );

    perform private.rebuild_session_pairing_metrics(v_encounter.session_id);
    perform private.rebuild_player_ratings_from_encounters();

    return jsonb_build_object(
      'encounter_id', v_encounter.id,
      'session_id', v_encounter.session_id,
      'outcome', 'void',
      'completed_at', v_completed_at
    );
  end if;

  perform private.validate_session_encounter_games(
    p_games,
    v_target_wins,
    v_max_games,
    v_encounter.player1_id,
    v_encounter.player2_id,
    false
  );

  perform private.sync_session_encounter_games(v_encounter.id, p_games, auth.uid());

  select
    count(*) filter (where winner_player_id = v_encounter.player1_id)::int,
    count(*) filter (where winner_player_id = v_encounter.player2_id)::int
  into v_player1_game_wins, v_player2_game_wins
  from public.session_encounter_games
  where encounter_id = v_encounter.id;

  if v_player1_game_wins >= v_target_wins then
    v_outcome := 'player1_win';
  elsif v_player2_game_wins >= v_target_wins then
    v_outcome := 'player2_win';
  else
    v_outcome := null;
  end if;

  update public.session_encounters
  set outcome = v_outcome,
      winner_player_id = case
        when v_outcome = 'player1_win' then player1_id
        when v_outcome = 'player2_win' then player2_id
        else null
      end,
      target_wins = v_target_wins,
      max_games = v_max_games,
      recorded_by_user_id = auth.uid(),
      completed_at = case when v_outcome is null then null else now() end,
      player1_rating_before = case when v_outcome is null then null else player1_rating_before end,
      player1_rating_after = case when v_outcome is null then null else player1_rating_after end,
      player2_rating_before = case when v_outcome is null then null else player2_rating_before end,
      player2_rating_after = case when v_outcome is null then null else player2_rating_after end
  where id = v_encounter.id
  returning completed_at into v_completed_at;

  if v_outcome is not null then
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
        'outcome', v_outcome,
        'winner_player_id', case
          when v_outcome = 'player1_win' then v_encounter.player1_id
          when v_outcome = 'player2_win' then v_encounter.player2_id
          else null
        end,
        'target_wins', v_target_wins,
        'max_games', v_max_games,
        'games', p_games
      )
    );

    perform private.rebuild_session_pairing_metrics(v_encounter.session_id);
    perform private.rebuild_player_ratings_from_encounters();
  end if;

  return jsonb_build_object(
    'encounter_id', v_encounter.id,
    'session_id', v_encounter.session_id,
    'outcome', v_outcome,
    'completed_at', v_completed_at
  );
end;
$$;

create or replace function public.correct_session_encounter(
  p_encounter_id uuid,
  p_is_void boolean default false,
  p_games jsonb default '[]'::jsonb,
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
  v_before_games jsonb;
  v_target_wins integer;
  v_max_games integer;
  v_player1_game_wins integer := 0;
  v_player2_game_wins integer := 0;
  v_outcome text;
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

  select coalesce(
    jsonb_agg(seg.winner_player_id order by seg.game_number asc),
    '[]'::jsonb
  )
  into v_before_games
  from public.session_encounter_games seg
  where seg.encounter_id = v_encounter.id;

  v_before := jsonb_build_object(
    'outcome', v_encounter.outcome,
    'winner_player_id', v_encounter.winner_player_id,
    'target_wins', v_encounter.target_wins,
    'max_games', v_encounter.max_games,
    'completed_at', v_encounter.completed_at,
    'games', v_before_games
  );

  v_target_wins := coalesce(p_target_wins, v_encounter.target_wins);
  v_max_games := coalesce(p_max_games, v_encounter.max_games);
  perform private.validate_series_format(v_target_wins, v_max_games);

  if coalesce(p_is_void, false) then
    perform private.sync_session_encounter_games(v_encounter.id, '[]'::jsonb, auth.uid());
    v_outcome := 'void';
  else
    perform private.validate_session_encounter_games(
      p_games,
      v_target_wins,
      v_max_games,
      v_encounter.player1_id,
      v_encounter.player2_id,
      true
    );

    perform private.sync_session_encounter_games(v_encounter.id, p_games, auth.uid());

    select
      count(*) filter (where winner_player_id = v_encounter.player1_id)::int,
      count(*) filter (where winner_player_id = v_encounter.player2_id)::int
    into v_player1_game_wins, v_player2_game_wins
    from public.session_encounter_games
    where encounter_id = v_encounter.id;

    if v_player1_game_wins >= v_target_wins then
      v_outcome := 'player1_win';
    else
      v_outcome := 'player2_win';
    end if;
  end if;

  update public.session_encounters
  set outcome = v_outcome,
      winner_player_id = case
        when v_outcome = 'player1_win' then player1_id
        when v_outcome = 'player2_win' then player2_id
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
        'outcome', v_outcome,
        'winner_player_id', case
          when v_outcome = 'player1_win' then v_encounter.player1_id
          when v_outcome = 'player2_win' then v_encounter.player2_id
          else null
        end,
        'target_wins', v_target_wins,
        'max_games', v_max_games,
        'games', case
          when v_outcome = 'void' then '[]'::jsonb
          else p_games
        end
      )
    )
  );

  perform private.rebuild_session_pairing_metrics(v_encounter.session_id);
  perform private.rebuild_player_ratings_from_encounters();

  return jsonb_build_object(
    'encounter_id', v_encounter.id,
    'session_id', v_encounter.session_id,
    'outcome', v_outcome
  );
end;
$$;

revoke all on function public.record_session_encounter(uuid, boolean, jsonb, integer, integer) from public;
revoke all on function public.correct_session_encounter(uuid, boolean, jsonb, text, integer, integer) from public;

grant execute on function public.record_session_encounter(uuid, boolean, jsonb, integer, integer) to authenticated;
grant execute on function public.correct_session_encounter(uuid, boolean, jsonb, text, integer, integer) to authenticated;

select private.rebuild_player_ratings_from_encounters();

commit;
