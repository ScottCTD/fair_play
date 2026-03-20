-- Fair Play Supabase RPC migration.
--
-- CALLING SPEC:
--   Inputs: run after schema and read-model migrations.
--   Outputs: RPCs for claims, approvals, session creation, and match results.
--   Side effects: privileged data mutations through security-definer functions.

begin;

create or replace function public.submit_claim_request(
  existing_player_id uuid default null,
  proposed_player_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_player public.players%rowtype;
  v_request public.player_claim_requests%rowtype;
  v_requested_name text;
begin
  perform private.require_app_user();

  select * into v_profile
  from public.profiles p
  where p.id = auth.uid();

  if v_profile.claimed_player_id is not null then
    raise exception 'current user already owns a player' using errcode = '42501';
  end if;

  if existing_player_id is not null and nullif(trim(coalesce(proposed_player_name, '')), '') is not null then
    raise exception 'provide either existing_player_id or proposed_player_name, not both' using errcode = '22023';
  end if;

  if existing_player_id is null and nullif(trim(coalesce(proposed_player_name, '')), '') is null then
    raise exception 'one of existing_player_id or proposed_player_name is required' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.player_claim_requests r
    where r.requester_user_id = auth.uid()
      and r.status = 'pending'
  ) then
    raise exception 'current user already has a pending claim request' using errcode = '23505';
  end if;

  if existing_player_id is not null then
    select * into v_player
    from public.players
    where id = existing_player_id;

    if not found then
      raise exception 'player not found' using errcode = 'P0002';
    end if;

    if v_player.claimed_by_user_id is not null then
      raise exception 'player is already claimed' using errcode = '42501';
    end if;

    if v_player.status not in ('reserved', 'active') then
      raise exception 'player is not available for claiming' using errcode = '42501';
    end if;
  else
    v_requested_name := trim(proposed_player_name);

    if length(v_requested_name) < 1 then
      raise exception 'proposed player name is required' using errcode = '22023';
    end if;

    insert into public.players (
      display_name,
      normalized_name,
      status,
      created_by_user_id
    )
    values (
      v_requested_name,
      private.normalize_name(v_requested_name),
      'reserved',
      auth.uid()
    )
    returning * into v_player;

    existing_player_id := v_player.id;
  end if;

  insert into public.player_claim_requests (
    requester_user_id,
    player_id,
    request_kind,
    status
  )
  values (
    auth.uid(),
    existing_player_id,
    case when v_requested_name is null then 'existing_player' else 'new_player' end,
    'pending'
  )
  returning * into v_request;

  return jsonb_build_object(
    'request_id', v_request.id,
    'player_id', v_request.player_id,
    'request_kind', v_request.request_kind,
    'status', v_request.status,
    'player_name', v_player.display_name
  );
end;
$$;

create or replace function public.approve_claim_request(request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_request public.player_claim_requests%rowtype;
  v_player public.players%rowtype;
  v_profile public.profiles%rowtype;
begin
  perform private.require_admin();

  select * into v_request
  from public.player_claim_requests r
  where r.id = request_id
  for update;

  if not found then
    raise exception 'claim request not found' using errcode = 'P0002';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'claim request is not pending' using errcode = '22023';
  end if;

  select * into v_player
  from public.players p
  where p.id = v_request.player_id
  for update;

  if not found then
    raise exception 'player not found for claim request' using errcode = 'P0002';
  end if;

  if v_player.claimed_by_user_id is not null and v_player.claimed_by_user_id <> v_request.requester_user_id then
    raise exception 'player is already claimed by another user' using errcode = '42501';
  end if;

  select * into v_profile
  from public.profiles p
  where p.id = v_request.requester_user_id
  for update;

  if not found then
    raise exception 'requester profile not found' using errcode = 'P0002';
  end if;

  if v_profile.claimed_player_id is not null and v_profile.claimed_player_id <> v_player.id then
    raise exception 'requester already owns a player' using errcode = '42501';
  end if;

  update public.players
  set claimed_by_user_id = v_request.requester_user_id,
      status = 'active',
      approved_by_user_id = auth.uid(),
      approved_at = now(),
      rejected_at = null
  where id = v_player.id;

  update public.profiles
  set status = 'approved',
      role = case when role = 'admin' then 'admin' else 'member' end,
      claimed_player_id = v_player.id,
      approved_at = now()
  where id = v_profile.id;

  update public.player_claim_requests
  set status = 'approved',
      reviewed_by_user_id = auth.uid(),
      reviewed_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'request_id', v_request.id,
    'player_id', v_player.id,
    'status', 'approved',
    'player_name', v_player.display_name,
    'claimed_by_user_id', v_request.requester_user_id
  );
end;
$$;

create or replace function public.reject_claim_request(request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_request public.player_claim_requests%rowtype;
  v_player public.players%rowtype;
begin
  perform private.require_admin();

  select * into v_request
  from public.player_claim_requests r
  where r.id = request_id
  for update;

  if not found then
    raise exception 'claim request not found' using errcode = 'P0002';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'claim request is not pending' using errcode = '22023';
  end if;

  select * into v_player
  from public.players p
  where p.id = v_request.player_id
  for update;

  if not found then
    raise exception 'player not found for claim request' using errcode = 'P0002';
  end if;

  if v_request.request_kind = 'new_player' then
    update public.players
    set status = 'rejected',
        rejected_at = now()
    where id = v_player.id;
  end if;

  update public.player_claim_requests
  set status = 'rejected',
      reviewed_by_user_id = auth.uid(),
      reviewed_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'request_id', v_request.id,
    'player_id', v_player.id,
    'status', 'rejected',
    'player_name', v_player.display_name
  );
end;
$$;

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
  perform private.require_approved_member();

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
    sequence_number,
    player1_id,
    player2_id
  )
  select
    v_session.id,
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
  perform private.require_approved_member();

  select * into v_match
  from public.matches m
  where m.id = p_match_id
  for update;

  if not found then
    raise exception 'match not found' using errcode = 'P0002';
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
    update public.sessions
    set status = 'completed',
        completed_at = now()
    where id = v_match.session_id
      and status <> 'completed';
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
-- RPC grants
-- -----------------------------------------------------------------------------

revoke all on function public.submit_claim_request(uuid, text) from public;
revoke all on function public.approve_claim_request(uuid) from public;
revoke all on function public.reject_claim_request(uuid) from public;
revoke all on function public.create_player(text) from public;
revoke all on function public.create_session(text, uuid[]) from public;
revoke all on function public.record_match_result(uuid, text, uuid) from public;

grant execute on function public.submit_claim_request(uuid, text) to authenticated;
grant execute on function public.approve_claim_request(uuid) to authenticated;
grant execute on function public.reject_claim_request(uuid) to authenticated;
grant execute on function public.create_player(text) to authenticated;
grant execute on function public.create_session(text, uuid[]) to authenticated;
grant execute on function public.record_match_result(uuid, text, uuid) to authenticated;

commit;
