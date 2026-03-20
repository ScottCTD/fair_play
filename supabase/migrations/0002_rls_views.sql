-- Fair Play Supabase authorization and read-model migration.
--
-- CALLING SPEC:
--   Inputs: run after the schema migration.
--   Outputs: RLS policies, views, and read grants.
--   Side effects: exposes safe read models to authenticated users.

begin;

-- -----------------------------------------------------------------------------
-- Views
-- -----------------------------------------------------------------------------

create or replace view public.rankings
with (security_invoker = true)
as
select
  p.id as player_id,
  p.display_name,
  p.status,
  p.claimed_by_user_id,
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

create or replace view public.player_history
with (security_invoker = true)
as
select
  m.id as match_id,
  s.id as session_id,
  s.title as session_title,
  s.status as session_status,
  m.sequence_number,
  m.player1_id as player_id,
  p1.display_name as player_name,
  m.player2_id as opponent_id,
  p2.display_name as opponent_name,
  m.outcome,
  case
    when m.outcome = 'void' then 'void'
    when m.winner_player_id = m.player1_id then 'win'
    else 'loss'
  end as result_label,
  case
    when m.outcome = 'void' then false
    else m.winner_player_id = m.player1_id
  end as won,
  m.player1_rating_before as rating_before,
  m.player1_rating_after as rating_after,
  round(m.player1_rating_after - m.player1_rating_before, 2) as rating_delta,
  m.completed_at,
  m.recorded_by_user_id
from public.matches m
join public.sessions s on s.id = m.session_id
join public.players p1 on p1.id = m.player1_id
join public.players p2 on p2.id = m.player2_id
where m.outcome is not null

union all

select
  m.id as match_id,
  s.id as session_id,
  s.title as session_title,
  s.status as session_status,
  m.sequence_number,
  m.player2_id as player_id,
  p2.display_name as player_name,
  m.player1_id as opponent_id,
  p1.display_name as opponent_name,
  m.outcome,
  case
    when m.outcome = 'void' then 'void'
    when m.winner_player_id = m.player2_id then 'win'
    else 'loss'
  end as result_label,
  case
    when m.outcome = 'void' then false
    else m.winner_player_id = m.player2_id
  end as won,
  m.player2_rating_before as rating_before,
  m.player2_rating_after as rating_after,
  round(m.player2_rating_after - m.player2_rating_before, 2) as rating_delta,
  m.completed_at,
  m.recorded_by_user_id
from public.matches m
join public.sessions s on s.id = m.session_id
join public.players p1 on p1.id = m.player1_id
join public.players p2 on p2.id = m.player2_id
where m.outcome is not null;

create or replace view public.claim_requests_view
with (security_invoker = true)
as
select
  r.id,
  r.requester_user_id,
  pr.email as requester_email,
  r.player_id as existing_player_id,
  pl.display_name as existing_player_name,
  case
    when r.request_kind = 'new_player' then pl.display_name
    else null
  end as proposed_player_name,
  r.request_kind,
  r.status,
  r.created_at
from public.player_claim_requests r
join public.profiles pr on pr.id = r.requester_user_id
join public.players pl on pl.id = r.player_id;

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
  count(distinct m.id) filter (where m.outcome is not null)::int as resolved_matches
from public.sessions s
left join public.session_players sp on sp.session_id = s.id
left join public.matches m on m.session_id = s.id
group by s.id, s.title, s.status, s.created_at, s.completed_at;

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

create or replace view public.session_matches_view
with (security_invoker = true)
as
select
  m.id,
  m.session_id,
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

-- -----------------------------------------------------------------------------
-- RLS policies
-- -----------------------------------------------------------------------------

drop policy if exists "Profiles are readable by owners and admins" on public.profiles;
create policy "Profiles are readable by owners and admins"
on public.profiles
for select
to authenticated
using (id = auth.uid() or private.is_admin());

drop policy if exists "Players are readable by authenticated users" on public.players;
create policy "Players are readable by authenticated users"
on public.players
for select
to authenticated
using (true);

drop policy if exists "Claim requests are readable by requesters and admins" on public.player_claim_requests;
create policy "Claim requests are readable by requesters and admins"
on public.player_claim_requests
for select
to authenticated
using (requester_user_id = auth.uid() or private.is_admin());

drop policy if exists "Sessions are readable by authenticated users" on public.sessions;
create policy "Sessions are readable by authenticated users"
on public.sessions
for select
to authenticated
using (true);

drop policy if exists "Session players are readable by authenticated users" on public.session_players;
create policy "Session players are readable by authenticated users"
on public.session_players
for select
to authenticated
using (true);

drop policy if exists "Matches are readable by authenticated users" on public.matches;
create policy "Matches are readable by authenticated users"
on public.matches
for select
to authenticated
using (true);

-- -----------------------------------------------------------------------------
-- Read grants
-- -----------------------------------------------------------------------------

revoke all on public.profiles from anon, authenticated;
revoke all on public.players from anon, authenticated;
revoke all on public.player_claim_requests from anon, authenticated;
revoke all on public.sessions from anon, authenticated;
revoke all on public.session_players from anon, authenticated;
revoke all on public.matches from anon, authenticated;

grant select on public.profiles to authenticated;
grant select on public.players to authenticated;
grant select on public.player_claim_requests to authenticated;
grant select on public.sessions to authenticated;
grant select on public.session_players to authenticated;
grant select on public.matches to authenticated;
grant select on public.rankings to authenticated;
grant select on public.player_history to authenticated;
grant select on public.claim_requests_view to authenticated;
grant select on public.session_summaries_view to authenticated;
grant select on public.session_players_view to authenticated;
grant select on public.session_matches_view to authenticated;

commit;
