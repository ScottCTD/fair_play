-- Fair Play per-session table names.
--
-- CALLING SPEC:
--   Inputs: run after the public floor access migration.
--   Outputs: adds editable per-session table names to sessions and exposes them via session_tables_view.
--   Side effects: creates an admin-only rename/reset RPC for session detail table labels.

begin;

alter table public.sessions
  add column if not exists table_names text[] not null default '{}'::text[];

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
  (active.id is not null) as is_active,
  coalesce(
    nullif(trim(s.table_names[table_slot.table_number]), ''),
    format('Table %s', table_slot.table_number)
  ) as table_name
from public.sessions s
cross join lateral generate_series(1, s.table_count) as table_slot(table_number)
left join public.session_encounters active
  on active.session_id = s.id
 and active.table_number = table_slot.table_number
 and active.completed_at is null
left join public.players p1 on p1.id = active.player1_id
left join public.players p2 on p2.id = active.player2_id;

create or replace function public.rename_session_table(
  p_session_id uuid,
  p_table_number integer,
  p_table_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_session public.sessions%rowtype;
  v_table_names text[];
  v_name text;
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

  if p_table_number is null or p_table_number < 1 or p_table_number > v_session.table_count then
    raise exception 'invalid table number' using errcode = '22023';
  end if;

  v_name := nullif(trim(coalesce(p_table_name, '')), '');
  v_table_names := coalesce(v_session.table_names, '{}'::text[]);

  while coalesce(array_length(v_table_names, 1), 0) < v_session.table_count loop
    v_table_names := array_append(v_table_names, null);
  end loop;

  v_table_names[p_table_number] := v_name;

  update public.sessions
  set table_names = v_table_names
  where id = p_session_id;

  return jsonb_build_object(
    'session_id', p_session_id,
    'table_number', p_table_number,
    'table_name', coalesce(v_name, format('Table %s', p_table_number))
  );
end;
$$;

revoke all on function public.rename_session_table(uuid, integer, text) from public;
grant execute on function public.rename_session_table(uuid, integer, text) to authenticated;

commit;
