-- Crease coach accounts: coaches make squads, players join with a code.
-- Coaches only ever see training numbers (overs, sessions, load). Never sleep, check-ins or diary notes.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.

create table if not exists public.squads (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  created_at timestamptz not null default now()
);
alter table public.squads enable row level security;
drop policy if exists "coach manages own squads" on public.squads;
create policy "coach manages own squads" on public.squads
  for all to authenticated using (coach_id = auth.uid()) with check (coach_id = auth.uid());

create table if not exists public.squad_members (
  squad_id uuid not null references public.squads (id) on delete cascade,
  player_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (squad_id, player_id)
);
alter table public.squad_members enable row level security;
drop policy if exists "player or coach can see" on public.squad_members;
create policy "player or coach can see" on public.squad_members
  for select to authenticated using (player_id = auth.uid() or exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid()));
drop policy if exists "player leaves or coach removes" on public.squad_members;
create policy "player leaves or coach removes" on public.squad_members
  for delete to authenticated using (player_id = auth.uid() or exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid()));
-- No insert policy: players join only through join_squad() below.

-- Coach makes a squad and gets a fresh join code.
create or replace function public.create_squad(p_name text) returns public.squads
language plpgsql security definer set search_path = public as $$
declare abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; r public.squads;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'coach') then raise exception 'only coaches can make squads'; end if;
  if (select count(*) from public.squads where coach_id = auth.uid()) >= 20 then raise exception 'squad limit reached'; end if;
  loop
    c := ''; for i in 1..6 loop c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    exit when not exists (select 1 from public.squads where code = c);
  end loop;
  insert into public.squads (coach_id, name, code) values (auth.uid(), left(trim(p_name), 60), c) returning * into r;
  return r;
end; $$;
revoke all on function public.create_squad(text) from public, anon;
grant execute on function public.create_squad(text) to authenticated;

-- Player joins with a code.
create or replace function public.join_squad(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare s public.squads; coach text;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select * into s from public.squads where code = upper(trim(p_code));
  if not found then raise exception 'no squad with that code'; end if;
  if s.coach_id = auth.uid() then raise exception 'that is your own squad'; end if;
  insert into public.squad_members (squad_id, player_id) values (s.id, auth.uid()) on conflict do nothing;
  select name into coach from public.profiles where id = s.coach_id;
  return json_build_object('squad', s.name, 'coach', coach);
end; $$;
revoke all on function public.join_squad(text) from public, anon;
grant execute on function public.join_squad(text) to authenticated;

-- Squads a player is in, with the coach's first name.
create or replace function public.my_squads() returns table (squad_id uuid, squad text, coach text, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, p.name, m.joined_at from public.squad_members m
  join public.squads s on s.id = m.squad_id left join public.profiles p on p.id = s.coach_id
  where m.player_id = auth.uid() order by m.joined_at;
$$;
revoke all on function public.my_squads() from public, anon;
grant execute on function public.my_squads() to authenticated;

-- Coach's view of one squad: training numbers only.
create or replace function public.squad_overview(p_squad uuid)
returns table (player_id uuid, name text, skill text, target int, overs7 numeric, overs28 numeric, sessions7 int, last_day date, joined_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'Australia/Brisbane')::date;
begin
  if not exists (select 1 from public.squads where id = p_squad and coach_id = auth.uid()) then raise exception 'not your squad'; end if;
  return query
  select m.player_id, p.name, p.skill, p.weekly_overs_target,
    coalesce((select sum(x.overs) from public.sessions x where x.user_id = m.player_id and x.day > d - 7), 0),
    coalesce((select sum(x.overs) from public.sessions x where x.user_id = m.player_id and x.day > d - 28), 0),
    (select count(*)::int from public.sessions x where x.user_id = m.player_id and x.day > d - 7),
    (select max(x.day) from public.sessions x where x.user_id = m.player_id),
    m.joined_at
  from public.squad_members m left join public.profiles p on p.id = m.player_id
  where m.squad_id = p_squad order by p.name;
end; $$;
revoke all on function public.squad_overview(uuid) from public, anon;
grant execute on function public.squad_overview(uuid) to authenticated;
