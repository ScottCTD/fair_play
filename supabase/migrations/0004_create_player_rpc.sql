-- Fair Play add-player bootstrap RPC migration.
--
-- CALLING SPEC:
--   Inputs: run after the earlier RPC migration.
--   Outputs: a create_player RPC for approved members/admins.
--   Side effects: lets the frontend seed unclaimed active players into the global roster.

begin;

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

revoke all on function public.create_player(text) from public;
grant execute on function public.create_player(text) to authenticated;

commit;
