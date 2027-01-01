-- Brand ambassador applications (from creasecricket.app/ambassador). Anyone can apply; only admins can read.
create table if not exists public.ambassador_applications (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  email text not null check (position('@' in email) > 1 and char_length(email) <= 200),
  handle text check (char_length(handle) <= 120),
  followers text check (char_length(followers) <= 40),
  why text check (char_length(why) <= 1000),
  over18 boolean not null check (over18),
  status text not null default 'new' check (status in ('new','approved','declined')),
  created_at timestamptz not null default now()
);
alter table public.ambassador_applications enable row level security;
drop policy if exists "anyone can apply" on public.ambassador_applications;
create policy "anyone can apply" on public.ambassador_applications for insert to anon, authenticated with check (over18 and status = 'new');
drop policy if exists "admins read" on public.ambassador_applications;
create policy "admins read" on public.ambassador_applications for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant insert on public.ambassador_applications to anon, authenticated;
select 'ambassadors ready' as ok;
