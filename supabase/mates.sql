-- Mates: add friends by code, a weekly mates ladder, kudos, and "trained together" invites.
-- Mates only ever see session counts, session type, day and minutes. Never overs, effort, notes, sleep or check-ins.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
create table if not exists public.mate_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z2-9]{6}$')
);
create table if not exists public.mates (
  user_id uuid not null references auth.users (id) on delete cascade,
  mate_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, mate_id), check (user_id <> mate_id)
);
create table if not exists public.mate_kudos (
  session_id uuid not null references public.sessions (id) on delete cascade,
  from_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (session_id, from_id)
);
create table if not exists public.mate_invites (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references auth.users (id) on delete cascade,
  to_id uuid not null references auth.users (id) on delete cascade,
  day date not null, kind text not null check (kind in ('nets','match','gym','fielding','other')),
  minutes int check (minutes between 0 and 600),
  status text not null default 'new' check (status in ('new','added','dismissed')),
  created_at timestamptz not null default now()
);
alter table public.mate_codes enable row level security;
alter table public.mates enable row level security;
alter table public.mate_kudos enable row level security;
alter table public.mate_invites enable row level security;
-- No direct table access: everything goes through the functions below.
revoke all on public.mate_codes, public.mates, public.mate_kudos, public.mate_invites from anon, authenticated;

create or replace function public.mate_name(p uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(split_part(trim(name), ' ', 1) || case when split_part(trim(name), ' ', 2) <> '' then ' ' || left(split_part(trim(name), ' ', 2), 1) || '.' else '' end, 'Mate')
  from public.profiles where id = p
$$;
revoke all on function public.mate_name(uuid) from public, anon, authenticated;

create or replace function public.my_mate_code() returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select code into c from public.mate_codes where user_id = auth.uid();
  while c is null loop
    c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    begin insert into public.mate_codes values (auth.uid(), c); exception when unique_violation then c := null; end;
  end loop;
  return c;
end $$;

create or replace function public.add_mate(p_code text) returns text language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  select user_id into m from public.mate_codes where code = upper(trim(p_code));
  if m is null then raise exception 'No mate with that code'; end if;
  if m = auth.uid() then raise exception 'That is your own code'; end if;
  if (select count(*) from public.mates where user_id = auth.uid()) >= 50 then raise exception 'You have the most mates allowed'; end if;
  insert into public.mates (user_id, mate_id) values (auth.uid(), m), (m, auth.uid()) on conflict do nothing;
  return public.mate_name(m);
end $$;

create or replace function public.remove_mate(p_mate uuid) returns void language sql security definer set search_path = public as $$
  delete from public.mates where (user_id = auth.uid() and mate_id = p_mate) or (user_id = p_mate and mate_id = auth.uid());
$$;

-- This week's ladder (Monday start, Brisbane time) for me and my mates.
create or replace function public.mates_ladder() returns table (id uuid, name text, me boolean, sessions int, gym int, days int)
language sql stable security definer set search_path = public as $$
  with wk as (select date_trunc('week', (now() at time zone 'Australia/Brisbane'))::date as s),
  ppl as (select auth.uid() as id union select mate_id from public.mates where user_id = auth.uid())
  select p.id, public.mate_name(p.id), p.id = auth.uid(),
    (select count(*) from public.sessions x, wk where x.user_id = p.id and x.day >= wk.s)::int,
    (select count(*) from public.sessions x, wk where x.user_id = p.id and x.day >= wk.s and x.kind = 'gym')::int,
    (select count(distinct x.day) from public.sessions x, wk where x.user_id = p.id and x.day >= wk.s)::int
  from ppl p where auth.uid() is not null
  order by 4 desc, 6 desc
$$;

-- Mates' sessions from the last 7 days: type, day and minutes only.
create or replace function public.mates_feed() returns table (session_id uuid, who uuid, name text, day date, kind text, minutes int, kudos int, mine boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.user_id, public.mate_name(s.user_id), s.day, s.kind, s.minutes,
    (select count(*) from public.mate_kudos k where k.session_id = s.id)::int,
    exists (select 1 from public.mate_kudos k where k.session_id = s.id and k.from_id = auth.uid())
  from public.sessions s
  where s.user_id in (select mate_id from public.mates where user_id = auth.uid())
    and s.day >= (now() at time zone 'Australia/Brisbane')::date - 6 and s.logged_by is null
  order by s.day desc, s.created_at desc limit 40
$$;

create or replace function public.give_kudos(p_session uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.sessions s join public.mates m on m.mate_id = s.user_id and m.user_id = auth.uid() where s.id = p_session) then
    raise exception 'You can only give kudos to your mates'; end if;
  insert into public.mate_kudos (session_id, from_id) values (p_session, auth.uid()) on conflict do nothing;
end $$;

-- Kudos on my own sessions this week (names of who gave them).
create or replace function public.my_kudos() returns table (name text, day date, kind text)
language sql stable security definer set search_path = public as $$
  select public.mate_name(k.from_id), s.day, s.kind from public.mate_kudos k join public.sessions s on s.id = k.session_id
  where s.user_id = auth.uid() and k.created_at > now() - interval '7 days' order by k.created_at desc limit 20
$$;

-- "Trained together": tag mates in a session; they can add it to their own log with one tap.
create or replace function public.share_session(p_mates uuid[], p_day date, p_kind text, p_minutes int) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.mate_invites (from_id, to_id, day, kind, minutes)
  select auth.uid(), m.mate_id, p_day, p_kind, p_minutes from public.mates m
  where m.user_id = auth.uid() and m.mate_id = any (p_mates) limit 10;
end $$;

create or replace function public.my_mate_invites() returns table (id uuid, name text, day date, kind text, minutes int)
language sql stable security definer set search_path = public as $$
  select i.id, public.mate_name(i.from_id), i.day, i.kind, i.minutes from public.mate_invites i
  where i.to_id = auth.uid() and i.status = 'new' and i.day >= current_date - 14
    and exists (select 1 from public.mates m where m.user_id = auth.uid() and m.mate_id = i.from_id)
  order by i.created_at desc limit 10
$$;

create or replace function public.answer_mate_invite(p_id uuid, p_added boolean) returns void language sql security definer set search_path = public as $$
  update public.mate_invites set status = case when p_added then 'added' else 'dismissed' end where id = p_id and to_id = auth.uid();
$$;

do $$ declare f text; begin
  foreach f in array array['my_mate_code()','add_mate(text)','remove_mate(uuid)','mates_ladder()','mates_feed()','give_kudos(uuid)','my_kudos()','share_session(uuid[], date, text, int)','my_mate_invites()','answer_mate_invite(uuid, boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop; end $$;
select 'mates ready' as ok;
