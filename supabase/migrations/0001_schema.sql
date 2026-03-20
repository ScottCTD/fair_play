-- Fair Play Supabase schema foundation.
--
-- CALLING SPEC:
--   Inputs: run once against a fresh Supabase PostgreSQL database.
--   Outputs: schemas, tables, helper functions, and triggers.
--   Side effects: creates public data structures and auth-user profile sync.

begin;

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;

-- -----------------------------------------------------------------------------
-- Deterministic helpers
-- -----------------------------------------------------------------------------

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function private.normalize_name(input_name text)
returns text
language sql
immutable
as $$
  select regexp_replace(lower(trim(coalesce(input_name, ''))), '\s+', ' ', 'g');
$$;

-- -----------------------------------------------------------------------------
-- Public tables
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  role text not null default 'member' check (role in ('member', 'admin')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  claimed_player_id uuid unique,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  normalized_name text not null unique,
  status text not null default 'reserved' check (status in ('reserved', 'active', 'rejected', 'archived')),
  claimed_by_user_id uuid unique references auth.users(id) on delete set null,
  created_by_user_id uuid references auth.users(id) on delete set null,
  approved_by_user_id uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  rejected_at timestamptz,
  current_rating numeric(10, 2) not null default 1000.00,
  played_count integer not null default 0,
  wins_count integer not null default 0,
  losses_count integer not null default 0,
  last_match_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint players_stats_consistent check (
    played_count >= 0
    and wins_count >= 0
    and losses_count >= 0
    and played_count = wins_count + losses_count
  )
);

create table if not exists public.player_claim_requests (
  id uuid primary key default gen_random_uuid(),
  requester_user_id uuid not null references auth.users(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  request_kind text not null check (request_kind in ('existing_player', 'new_player')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by_user_id uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_claim_requests_one_pending_per_requester
on public.player_claim_requests (requester_user_id)
where status = 'pending';

create unique index if not exists idx_claim_requests_one_pending_per_player
on public.player_claim_requests (player_id)
where status = 'pending';

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.session_players (
  session_id uuid not null references public.sessions(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete restrict,
  seed_order integer not null,
  created_at timestamptz not null default now(),
  primary key (session_id, player_id),
  unique (session_id, seed_order)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  sequence_number integer not null,
  player1_id uuid not null references public.players(id) on delete restrict,
  player2_id uuid not null references public.players(id) on delete restrict,
  outcome text check (outcome in ('player1_win', 'player2_win', 'void')),
  winner_player_id uuid references public.players(id) on delete set null,
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  player1_rating_before numeric(10, 2) not null default 1000.00,
  player1_rating_after numeric(10, 2) not null default 1000.00,
  player2_rating_before numeric(10, 2) not null default 1000.00,
  player2_rating_after numeric(10, 2) not null default 1000.00,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, sequence_number),
  constraint matches_distinct_players check (player1_id <> player2_id)
);

alter table public.profiles
  drop constraint if exists profiles_claimed_player_fk;

alter table public.profiles
  add constraint profiles_claimed_player_fk
  foreign key (claimed_player_id) references public.players(id) on delete set null;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.players enable row level security;
alter table public.player_claim_requests enable row level security;
alter table public.sessions enable row level security;
alter table public.session_players enable row level security;
alter table public.matches enable row level security;

-- -----------------------------------------------------------------------------
-- Security helpers
-- -----------------------------------------------------------------------------

create or replace function private.current_profile_status()
returns text
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select p.status
  from public.profiles p
  where p.id = auth.uid();
$$;

create or replace function private.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid();
$$;

create or replace function private.require_app_user()
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  select p.status into v_status
  from public.profiles p
  where p.id = auth.uid();

  if v_status is null then
    raise exception 'profile not found for current user' using errcode = 'P0002';
  end if;

  if v_status = 'blocked' then
    raise exception 'account blocked' using errcode = '42501';
  end if;
end;
$$;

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
      and p.status = 'approved'
      and p.role = 'admin'
  );
$$;

create or replace function private.is_approved_member()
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
      and p.status = 'approved'
      and p.role in ('member', 'admin')
  );
$$;

create or replace function private.require_approved_member()
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if not private.is_approved_member() then
    raise exception 'approved membership required' using errcode = '42501';
  end if;
end;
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

create or replace function private.handle_auth_user_upsert()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(split_part(new.email, '@', 1), ''),
    new.email
  );

  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, v_display_name)
  on conflict (id) do update
  set email = excluded.email,
      display_name = coalesce(public.profiles.display_name, excluded.display_name),
      updated_at = now();

  return new;
end;
$$;

create or replace function private.generate_round_robin_fixtures(player_ids uuid[])
returns table (
  sequence_number integer,
  player1_id uuid,
  player2_id uuid
)
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_total integer := coalesce(array_length(player_ids, 1), 0);
  i integer;
  j integer;
  v_sequence integer := 1;
begin
  if v_total < 2 then
    return;
  end if;

  for i in 1..v_total - 1 loop
    for j in i + 1..v_total loop
      sequence_number := v_sequence;
      player1_id := player_ids[i];
      player2_id := player_ids[j];
      v_sequence := v_sequence + 1;
      return next;
    end loop;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function private.touch_updated_at();

drop trigger if exists set_players_updated_at on public.players;
create trigger set_players_updated_at
before update on public.players
for each row execute function private.touch_updated_at();

drop trigger if exists set_claim_requests_updated_at on public.player_claim_requests;
create trigger set_claim_requests_updated_at
before update on public.player_claim_requests
for each row execute function private.touch_updated_at();

drop trigger if exists set_sessions_updated_at on public.sessions;
create trigger set_sessions_updated_at
before update on public.sessions
for each row execute function private.touch_updated_at();

drop trigger if exists set_matches_updated_at on public.matches;
create trigger set_matches_updated_at
before update on public.matches
for each row execute function private.touch_updated_at();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_auth_user_upsert();

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
after update of email, raw_user_meta_data on auth.users
for each row execute function private.handle_auth_user_upsert();

commit;
