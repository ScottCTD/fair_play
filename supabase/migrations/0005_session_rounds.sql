-- Session rounds: replay same fixtures each cycle; Elo cumulative on global players.
--
-- CALLING SPEC:
--   Inputs: applied after 0004.
--   Outputs: matches.round_number; extended summaries + matches view; round advance in record_match_result;
--            complete_session RPC; create_session sets round 1 explicitly.
--   Side effects: sessions no longer auto-complete when a round finishes; use complete_session to archive.

begin;

alter table public.matches
  add column if not exists round_number integer not null default 1;

alter table public.matches
  drop constraint if exists matches_session_id_sequence_number_key;

alter table public.matches
  add constraint matches_session_round_sequence_unique
  unique (session_id, round_number, sequence_number);

create or replace view public.session_summaries_view
with (security_invoker = true)
as
select
  s.id,
  s.title,
  s.status,
  s.created_at,
  s.completed_at,
  count(distinct sp.player_id)::int as player_count,
  count(distinct m.id)::int as total_matches,
  count(distinct m.id) filter (where m.outcome is not null)::int as resolved_matches,
  coalesce((
    select max(m2.round_number)::int
    from public.matches m2
    where m2.session_id = s.id
  ), 0) as current_round_number,
  coalesce((
    select count(*)::int
    from public.matches m4
    where m4.session_id = s.id
      and m4.round_number = 1
  ), 0) as matches_per_round,
  coalesce((
    select count(*)::int
    from public.matches m5
    where m5.session_id = s.id
      and m5.outcome is null
  ), 0) as pending_match_count,
  coalesce((
    select count(*)::int
    from public.matches mx
    where mx.session_id = s.id
      and mx.round_number = (
        select max(my.round_number)
        from public.matches my
        where my.session_id = s.id
      )
      and mx.outcome is not null
  ), 0) as resolved_in_current_round
from public.sessions s
left join public.session_players sp on sp.session_id = s.id
left join public.matches m on m.session_id = s.id
group by s.id, s.title, s.status, s.created_at, s.completed_at;

-- OR REPLACE cannot insert a new column before existing ones (42P16: would rename columns).
drop view if exists public.session_matches_view;

create view public.session_matches_view
with (security_invoker = true)
as
select
  m.id,
  m.session_id,
  m.round_number,
  m.sequence_number,
  m.player1_id,
  p1.display_name as player1_name,
  m.player2_id,
  p2.display_name as player2_name,
  m.outcome,
  m.winner_player_id,
  m.completed_at,
  m.player1_rating_before,
  m.player1_rating_after,
  m.player2_rating_before,
  m.player2_rating_after
from public.matches m
join public.players p1 on p1.id = m.player1_id
join public.players p2 on p2.id = m.player2_id;

grant select on public.session_matches_view to authenticated;

-- -----------------------------------------------------------------------------
-- create_session: explicit round 1
-- -----------------------------------------------------------------------------

create or replace function public.create_session(
  p_session_title text default null,
  p_player_ids uuid[] default null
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
  v_match_count integer;
begin
  perform private.require_approved_member();

  if coalesce(array_length(p_player_ids, 1), 0) < 3 then
    raise exception 'at least three players are required' using errcode = '22023';
  end if;

  if coalesce(array_length(p_player_ids, 1), 0) > 8 then
    raise exception 'at most eight players are allowed' using errcode = '22023';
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
    v_title := 'Round Robin Session';
  end if;

  insert into public.sessions (
    title,
    status,
    created_by_user_id
  )
  values (
    v_title,
    'active',
    auth.uid()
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

  insert into public.matches (
    session_id,
    round_number,
    sequence_number,
    player1_id,
    player2_id
  )
  select
    v_session.id,
    1,
    fx.sequence_number,
    fx.player1_id,
    fx.player2_id
  from private.generate_round_robin_fixtures(v_player_ids) as fx;

  select count(*)
  into v_match_count
  from public.matches m
  where m.session_id = v_session.id;

  return jsonb_build_object(
    'session_id', v_session.id,
    'title', v_session.title,
    'status', v_session.status,
    'player_count', v_player_count,
    'match_count', v_match_count
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- record_match_result: cumulative Elo; advance round by cloning round-1 fixtures
-- -----------------------------------------------------------------------------

create or replace function public.record_match_result(
  p_match_id uuid,
  p_outcome text,
  p_winner_player_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_match public.matches%rowtype;
  v_session_status text;
  v_player1 public.players%rowtype;
  v_player2 public.players%rowtype;
  v_expected1 numeric;
  v_expected2 numeric;
  v_score1 numeric;
  v_score2 numeric;
  v_rating_k numeric := 32;
  v_player1_after numeric;
  v_player2_after numeric;
  v_next_round integer;
begin
  perform private.require_approved_member();

  select * into v_match
  from public.matches m
  where m.id = p_match_id
  for update;

  if not found then
    raise exception 'match not found' using errcode = 'P0002';
  end if;

  select s.status
  into v_session_status
  from public.sessions s
  where s.id = v_match.session_id
  for update;

  if v_session_status is distinct from 'active' then
    raise exception 'session is not active' using errcode = '22023';
  end if;

  if v_match.outcome is not null then
    raise exception 'match is already completed' using errcode = '22023';
  end if;

  if p_outcome is null or p_outcome not in ('player1_win', 'player2_win', 'void') then
    raise exception 'invalid match outcome' using errcode = '22023';
  end if;

  if p_outcome = 'void' then
    if p_winner_player_id is not null then
      raise exception 'winner_player_id must be null for void results' using errcode = '22023';
    end if;
  else
    if p_winner_player_id is null then
      raise exception 'winner_player_id is required for non-void results' using errcode = '22023';
    end if;

    if p_winner_player_id not in (v_match.player1_id, v_match.player2_id) then
      raise exception 'winner_player_id must match one of the match players' using errcode = '22023';
    end if;
  end if;

  perform 1
  from public.players p
  where p.id in (v_match.player1_id, v_match.player2_id)
  order by p.id
  for update;

  select * into v_player1
  from public.players p
  where p.id = v_match.player1_id;

  select * into v_player2
  from public.players p
  where p.id = v_match.player2_id;

  if p_outcome = 'void' then
    v_player1_after := v_player1.current_rating;
    v_player2_after := v_player2.current_rating;
  else
    v_expected1 := 1 / (1 + power(10::numeric, ((v_player2.current_rating - v_player1.current_rating) / 400::numeric)));
    v_expected2 := 1 - v_expected1;
    v_score1 := case when p_outcome = 'player1_win' then 1 else 0 end;
    v_score2 := 1 - v_score1;

    v_player1_after := round(v_player1.current_rating + v_rating_k * (v_score1 - v_expected1), 2);
    v_player2_after := round(v_player2.current_rating + v_rating_k * (v_score2 - v_expected2), 2);

    update public.players
    set current_rating = v_player1_after,
        played_count = played_count + 1,
        wins_count = wins_count + case when p_outcome = 'player1_win' then 1 else 0 end,
        losses_count = losses_count + case when p_outcome = 'player2_win' then 1 else 0 end,
        last_match_at = now()
    where id = v_player1.id;

    update public.players
    set current_rating = v_player2_after,
        played_count = played_count + 1,
        wins_count = wins_count + case when p_outcome = 'player2_win' then 1 else 0 end,
        losses_count = losses_count + case when p_outcome = 'player1_win' then 1 else 0 end,
        last_match_at = now()
    where id = v_player2.id;
  end if;

  update public.matches
  set outcome = p_outcome,
      winner_player_id = case when p_outcome = 'void' then null else p_winner_player_id end,
      recorded_by_user_id = auth.uid(),
      completed_at = now(),
      player1_rating_before = v_player1.current_rating,
      player1_rating_after = v_player1_after,
      player2_rating_before = v_player2.current_rating,
      player2_rating_after = v_player2_after
  where id = v_match.id;

  if not exists (
    select 1
    from public.matches m
    where m.session_id = v_match.session_id
      and m.outcome is null
  ) then
    select coalesce(max(m.round_number), 0) + 1
    into v_next_round
    from public.matches m
    where m.session_id = v_match.session_id;

    insert into public.matches (
      session_id,
      round_number,
      sequence_number,
      player1_id,
      player2_id
    )
    select
      m.session_id,
      v_next_round,
      m.sequence_number,
      m.player1_id,
      m.player2_id
    from public.matches m
    where m.session_id = v_match.session_id
      and m.round_number = 1;
  end if;

  return jsonb_build_object(
    'match_id', v_match.id,
    'session_id', v_match.session_id,
    'outcome', p_outcome,
    'winner_player_id', case when p_outcome = 'void' then null else p_winner_player_id end,
    'player1_rating_before', v_player1.current_rating,
    'player1_rating_after', v_player1_after,
    'player2_rating_before', v_player2.current_rating,
    'player2_rating_after', v_player2_after
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- complete_session: archive without clearing history (optional mid-round freeze)
-- -----------------------------------------------------------------------------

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
  from public.sessions s
  where s.id = p_session_id
  for update;

  if not found then
    raise exception 'session not found' using errcode = 'P0002';
  end if;

  if v_session.status = 'completed' then
    return jsonb_build_object('session_id', v_session.id, 'status', v_session.status);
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

revoke all on function public.complete_session(uuid) from public;
grant execute on function public.complete_session(uuid) to authenticated;

commit;
