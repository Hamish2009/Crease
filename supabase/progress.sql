-- Speed log (every saved speed, not just the PB) and AI analysis history, for weekly leaderboards and progress check-ins.
create table if not exists public.speeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null default current_date,
  kmh int not null check (kmh between 20 and 180),
  source text not null default 'check' check (source in ('check', 'ai')),
  created_at timestamptz not null default now()
);
create index if not exists speeds_user_day_idx on public.speeds (user_id, day desc);
alter table public.speeds enable row level security;
drop policy if exists "own speeds" on public.speeds;
create policy "own speeds" on public.speeds for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null default current_date,
  mode text not null check (mode in ('bowl', 'bat')),
  style text check (style in ('pace', 'spin')),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 4000),
  created_at timestamptz not null default now()
);
create index if not exists analyses_user_day_idx on public.analyses (user_id, day desc);
alter table public.analyses enable row level security;
drop policy if exists "own analyses" on public.analyses;
create policy "own analyses" on public.analyses for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Leaderboards: weekly boards reset every Monday.
-- metrics: 'speed' (all-time PB), 'speedweek' (fastest this week), 'week' (sessions this week)
create or replace function public.leaderboard(p_scope text, p_metric text)
returns table (pos int, name text, value int, me boolean)
language sql stable security definer set search_path = public as $$
  with wk as (select (date_trunc('week', (now() at time zone 'Australia/Brisbane')))::date as start),
  mates as (
    select auth.uid() as id
    union select sm2.player_id from public.squad_members sm1 join public.squad_members sm2 using (squad_id) where sm1.player_id = auth.uid()
    union select sm.player_id from public.squads s join public.squad_members sm on sm.squad_id = s.id where s.coach_id = auth.uid()
  ),
  pool as (
    select p.id, p.name, p.speed_pb from public.profiles p
    where p.leaderboard and p.role = 'player' and (p_scope = 'all' or p.id in (select id from mates))
  ),
  scored as (
    select id, name,
      case when p_metric = 'speed' then speed_pb
           when p_metric = 'speedweek' then (select max(k.kmh) from public.speeds k, wk where k.user_id = pool.id and k.day >= wk.start)
           else (select count(*)::int from public.sessions s, wk where s.user_id = pool.id and s.day >= wk.start) end as value
    from pool
  )
  select (rank() over (order by value desc))::int,
         split_part(trim(name), ' ', 1) || coalesce(' ' || nullif(left(split_part(trim(name), ' ', 2), 1), '') || '.', ''),
         value, id = auth.uid()
  from scored where value is not null and value > 0
  order by value desc limit 50
$$;
revoke all on function public.leaderboard(text, text) from public, anon;
grant execute on function public.leaderboard(text, text) to authenticated;
