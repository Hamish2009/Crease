-- Crease website visitor stats. Paste this whole file into Supabase > SQL Editor and press Run.
-- Safe to run more than once. Stores no IP addresses or emails: just a random visitor id,
-- where they came from (e.g. instagram) and phone/tablet/desktop.

create table if not exists public.page_views (
  id bigint generated always as identity primary key,
  visitor text not null check (char_length(visitor) between 8 and 64),
  path text check (char_length(path) <= 200),
  source text check (char_length(source) <= 60),
  device text check (device in ('mobile', 'tablet', 'desktop')),
  created_at timestamptz not null default now()
);
create index if not exists page_views_created_at_idx on public.page_views (created_at);
alter table public.page_views enable row level security;

-- Anyone visiting the site can log a view. Nobody can read the rows directly:
-- the admin page only gets totals, through the function below.
drop policy if exists "anyone can log a view" on public.page_views;
create policy "anyone can log a view" on public.page_views
  for insert to anon, authenticated with check (true);

-- Totals for the admin dashboard (admins only). Days are counted in Brisbane time.
create or replace function public.page_view_stats(p_days integer default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
  result json;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select json_build_object(
    'views', (select count(*) from public.page_views where created_at >= since),
    'visitors', (select count(distinct visitor) from public.page_views where created_at >= since),
    'daily', coalesce((
      select json_agg(d order by d.day) from (
        select (created_at at time zone 'Australia/Brisbane')::date as day,
               count(*) as views, count(distinct visitor) as visitors
        from public.page_views where created_at >= since group by 1
      ) d), '[]'::json),
    'pages', coalesce((
      select json_agg(p order by p.views desc) from (
        select coalesce(nullif(path, ''), '/') as path,
               count(*) as views, count(distinct visitor) as visitors
        from public.page_views where created_at >= since
        group by 1 order by 2 desc limit 10
      ) p), '[]'::json),
    'sources', coalesce((
      select json_agg(s) from (
        select coalesce(nullif(source, ''), 'direct') as source, count(distinct visitor) as visitors
        from public.page_views where created_at >= since group by 1 order by 2 desc limit 8
      ) s), '[]'::json),
    'devices', coalesce((
      select json_agg(v) from (
        select coalesce(device, 'unknown') as device, count(distinct visitor) as visitors
        from public.page_views where created_at >= since group by 1 order by 2 desc
      ) v), '[]'::json)
  ) into result;
  return result;
end;
$$;
revoke all on function public.page_view_stats(integer) from public, anon;
grant execute on function public.page_view_stats(integer) to authenticated;
