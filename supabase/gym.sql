-- Crease gym plans: one row per finished workout, with every set inside.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  plan text not null check (char_length(plan) <= 40),
  workout text not null check (char_length(workout) <= 40),
  sets jsonb not null default '[]'::jsonb check (jsonb_typeof(sets) = 'array' and pg_column_size(sets) < 20000),
  created_at timestamptz not null default now()
);
create index if not exists workouts_user_day_idx on public.workouts (user_id, day desc);
alter table public.workouts enable row level security;
drop policy if exists "own workouts" on public.workouts;
create policy "own workouts" on public.workouts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table public.profiles add column if not exists gym_plan text check (char_length(gym_plan) <= 40);

-- Free bowling analyses used (3 free, then Premium).
alter table public.profiles add column if not exists analyses_used int not null default 0;

-- Drills added from bowling analysis (shown in Gym → My drills).
alter table public.profiles add column if not exists drills jsonb not null default '[]'::jsonb
  check (jsonb_typeof(drills) = 'array' and pg_column_size(drills) < 20000);

-- "Work on this" items planned for a day this week (shown on Home).
alter table public.profiles add column if not exists focus jsonb not null default '[]'::jsonb
  check (jsonb_typeof(focus) = 'array' and pg_column_size(focus) < 20000);

-- Best bowling speed from the speed check (km/h).
alter table public.profiles add column if not exists speed_pb int check (speed_pb between 20 and 180);
-- Free users get one speed check.
alter table public.profiles add column if not exists speed_used int not null default 0;
-- Free users get one pitch map.
alter table public.profiles add column if not exists pitch_used int not null default 0;
