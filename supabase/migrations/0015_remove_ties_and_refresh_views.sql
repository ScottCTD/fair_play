-- Remove tie outcomes and refresh rating/session views.
--
-- CALLING SPEC:
--   Inputs: run after the live-session, table-suggestion, and roster-editing migrations.
--   Outputs: migrates historical ties to void, refreshes rebuild helpers, and exposes the
--            Elo-aware session flag on summary reads.
--   Side effects: rebuilds player ratings and session pairing metrics from encounter history.

begin;

alter table public.sessions
  add column if not exists elo_aware_scheduling boolean not null default false;

update public.session_encounters
set outcome = 'void',
    winner_player_id = null
where outcome = 'tie';

alter table public.players
  drop constraint if exists players_stats_consistent;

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
      count(se.id) filter (where se.outcome in ('player1_win', 'player2_win'))::int as completed_count,
      max(se.completed_at) filter (where se.outcome in ('player1_win', 'player2_win')) as last_completed_at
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
        else 0
      end;
      v_score2 := 1 - v_score1;

      v_player1_after := round(v_player1.current_rating + v_rating_k * (v_score1 - v_expected1), 2);
      v_player2_after := round(v_player2.current_rating + v_rating_k * (v_score2 - v_expected2), 2);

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
        player1_rating_before = v_player1.current_rating,
        player1_rating_after = v_player1_after,
        player2_rating_before = v_player2.current_rating,
        player2_rating_after = v_player2_after
    where id = v_encounter.id;
  end loop;
end;
$$;

drop view if exists public.rankings;
create view public.rankings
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

drop view if exists public.player_history;
create view public.player_history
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

drop view if exists public.session_summaries_view;
create view public.session_summaries_view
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
  s.elo_aware_scheduling,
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
  s.default_max_games,
  s.elo_aware_scheduling;

grant select on public.rankings to authenticated;
grant select on public.player_history to authenticated;
grant select on public.session_summaries_view to authenticated;

do $$
declare
  v_session_id uuid;
begin
  for v_session_id in
    select id from public.sessions
  loop
    perform private.rebuild_session_pairing_metrics(v_session_id);
  end loop;
end;
$$;

select private.rebuild_player_ratings_from_encounters();

commit;
