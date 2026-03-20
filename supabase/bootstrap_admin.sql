-- Fair Play admin bootstrap script.
--
-- CALLING SPEC:
--   Inputs: replace the placeholder email with the first admin's email.
--   Outputs: upgrades the matching profile row to admin + approved.
--   Side effects: one-time manual database change in Supabase SQL editor.

do $$
declare
  target_email text := 'admin@example.com';
  v_profile_id uuid;
begin
  select p.id
  into v_profile_id
  from public.profiles p
  where lower(p.email) = lower(target_email);

  if v_profile_id is null then
    raise exception 'no profile found for %', target_email;
  end if;

  update public.profiles
  set role = 'admin',
      status = 'approved',
      approved_at = now(),
      updated_at = now()
  where id = v_profile_id;
end;
$$;
