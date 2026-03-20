-- Make the rating rebuild helper compatible with safe-update enforcement.
--
-- CALLING SPEC:
--   Inputs: applied after 0006_live_sessions.sql.
--   Outputs: private.rebuild_player_ratings_from_encounters() can reset all player ratings
--     without tripping "UPDATE requires a WHERE clause".
--   Side effects: replaces the helper function definition only.

begin;

create or replace function private.rebuild_player_ratings_from_encounters()
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_encounter public.session_encounters%rowtype;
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

commit;
