-- Crease website funnel: where visitors go and where they drop off.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
-- Stores no IPs or emails: the same random visitor id as page_views, plus a step name.
create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  visitor text not null check (char_length(visitor) between 8 and 64),
  step text not null,
  detail text check (char_length(detail) <= 60),
  source text check (char_length(source) <= 60),
  created_at timestamptz not null default now()
);
alter table public.site_events drop constraint if exists site_events_step_check;
alter table public.site_events add constraint site_events_step_check
  check (step in ('features','pricing','faq','plan_click','join','paid',
                  'product_features','product_plans','product_compare','product_plan_select',
                  'product_billing_select','product_checkout','product_start_free','product_club_enquiry','code_open','check_week'));
create index if not exists site_events_created_at_idx on public.site_events (created_at);
alter table public.site_events enable row level security;
drop policy if exists "anyone can log a step" on public.site_events;
create policy "anyone can log a step" on public.site_events for insert to anon, authenticated with check (true);

-- Funnel totals for the admin page (admins only): unique visitors at each step.
create or replace function public.funnel_stats(p_days integer default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365))); started timestamptz; result json;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  -- Only compare visitors from when step tracking began, so older visits don't show up as drop-offs.
  started := coalesce((select min(created_at) from public.site_events), now());
  since := greatest(since, started);
  select json_build_object(
    'visitors', (select count(distinct visitor) from public.page_views where created_at >= since and (path is null or path in ('/', '/index.html'))),
    'product_visitors', (select count(distinct visitor) from public.page_views where created_at >= since and path like '/product%'),
    'steps', coalesce((select json_object_agg(step, n) from (select step, count(distinct visitor) n from public.site_events where created_at >= since group by step) s), '{}'::json),
    'plans', coalesce((select json_agg(p) from (select coalesce(detail, '?') plan, count(distinct visitor) visitors from public.site_events where created_at >= since and step = 'plan_click' group by 1 order by 2 desc) p), '[]'::json),
    'product_plans', coalesce((select json_agg(p) from (select coalesce(detail, '?') plan, count(distinct visitor) visitors from public.site_events where created_at >= since and step = 'product_plan_select' group by 1 order by 2 desc) p), '[]'::json),
    'by_source', coalesce((select json_agg(x) from (
        select coalesce(nullif(v.source, ''), 'direct') source, count(distinct v.visitor) visitors,
               count(distinct e.visitor) filter (where e.step = 'pricing') pricing,
               count(distinct e.visitor) filter (where e.step = 'plan_click') plan_click,
               count(distinct e.visitor) filter (where e.step = 'paid') paid
        from public.page_views v left join public.site_events e on e.visitor = v.visitor and e.created_at >= since
        where v.created_at >= since group by 1 order by 2 desc limit 8) x), '[]'::json)
  , 'since', since) into result;
  return result;
end; $$;
revoke all on function public.funnel_stats(integer) from public, anon;
grant execute on function public.funnel_stats(integer) to authenticated;
