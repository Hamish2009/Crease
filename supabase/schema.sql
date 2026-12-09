-- Crease database setup. Paste this whole file into Supabase > SQL Editor and press Run.

-- 1. Waitlist sign-ups
create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  role text check (role in ('player', 'coach', 'parent', 'club')),
  club text,
  created_at timestamptz not null default now()
);
alter table public.waitlist enable row level security;

-- 2. Who counts as an admin (add your own user id after you sign up, see README)
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security;
drop policy if exists "admins can see themselves" on public.admins;
create policy "admins can see themselves" on public.admins
  for select to authenticated using (user_id = auth.uid());

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Anyone can join the waitlist; only admins can read or delete it.
drop policy if exists "anyone can join" on public.waitlist;
create policy "anyone can join" on public.waitlist
  for insert to anon, authenticated with check (true);
drop policy if exists "admins read waitlist" on public.waitlist;
create policy "admins read waitlist" on public.waitlist
  for select to authenticated using (public.is_admin());
drop policy if exists "admins delete waitlist" on public.waitlist;
create policy "admins delete waitlist" on public.waitlist
  for delete to authenticated using (public.is_admin());

-- Public count for the "spots left" number (no emails exposed)
create or replace function public.waitlist_count() returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.waitlist;
$$;
grant execute on function public.waitlist_count() to anon, authenticated;

-- 3. Editable website content
create table if not exists public.site_content (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;
drop policy if exists "everyone reads content" on public.site_content;
create policy "everyone reads content" on public.site_content
  for select to anon, authenticated using (true);
drop policy if exists "admins edit content" on public.site_content;
create policy "admins edit content" on public.site_content
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
