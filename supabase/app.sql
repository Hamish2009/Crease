-- Crease app v0.1 tables. Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
-- Every row belongs to one player, and only that player can see or change it.

-- 1. Player profile (one per account)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  role text not null default 'player' check (role in ('player', 'coach', 'parent')),
  club text check (char_length(club) <= 80),
  skill text check (skill in ('batter', 'fast bowler', 'spin bowler', 'all-rounder', 'keeper')),
  weekly_overs_target int check (weekly_overs_target between 0 and 200),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- 2. Daily readiness check-in (one per day). Private to the player: coaches never see sleep.
create table if not exists public.checkins (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  sleep_hours numeric(3,1) check (sleep_hours between 0 and 16),
  soreness int check (soreness between 1 and 5),
  energy int check (energy between 1 and 5),
  mood int check (mood between 1 and 5),
  readiness int check (readiness between 0 and 100),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.checkins enable row level security;
drop policy if exists "own checkins" on public.checkins;
create policy "own checkins" on public.checkins
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3. Training and match log (the diary)
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('nets', 'match', 'gym', 'fielding', 'other')),
  minutes int check (minutes between 0 and 600),
  overs numeric(4,1) check (overs between 0 and 100),
  effort int check (effort between 1 and 10),
  went_well text check (char_length(went_well) <= 1000),
  work_on text check (char_length(work_on) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists sessions_user_day_idx on public.sessions (user_id, day desc);
alter table public.sessions enable row level security;
drop policy if exists "own sessions" on public.sessions;
create policy "own sessions" on public.sessions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
