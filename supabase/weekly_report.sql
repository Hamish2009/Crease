-- Weekly report for Hamish: every Sunday 6pm Brisbane (08:00 UTC Sunday).
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
-- Named lists only include players who are 18 or over (under18 = false) AND have turned on the leaderboard.
-- Everyone else only counts towards the totals. Never includes sleep, check-ins or diary notes.
create or replace function public.weekly_report() returns json
language sql stable security definer set search_path = public, auth as $$
  with wk as (select (now() at time zone 'Australia/Brisbane')::date - 6 as start, now() - interval '7 days' as ts),
  adults as (
    select p.id, p.name, p.club, p.speed_pb, u.email from public.profiles p join auth.users u on u.id = p.id
    where p.role = 'player' and p.under18 = false and p.leaderboard)
  select json_build_object(
    'users', (select count(*) from public.profiles),
    'new_users', (select count(*) from public.profiles, wk where created_at >= wk.ts),
    'active', (select count(distinct user_id) from public.sessions, wk where day >= wk.start),
    'sessions', (select count(*) from public.sessions, wk where day >= wk.start),
    'overs', (select coalesce(sum(overs), 0) from public.sessions, wk where day >= wk.start),
    'speed_checks', (select count(*) from public.speeds, wk where day >= wk.start),
    'visitors', (select count(distinct visitor) from public.page_views, wk where created_at >= wk.ts),
    'sales', (select count(*) from public.purchases, wk where created_at >= wk.ts and status = 'paid'),
    'revenue_cents', (select coalesce(sum(amount_cents), 0) from public.purchases, wk where created_at >= wk.ts and status = 'paid'),
    'fastest', coalesce((select json_agg(x) from (
        select a.name, a.club, a.email, max(s.kmh) as kmh, a.speed_pb
        from adults a join public.speeds s on s.user_id = a.id, wk where s.day >= wk.start
        group by a.id, a.name, a.club, a.email, a.speed_pb order by max(s.kmh) desc limit 5) x), '[]'::json),
    'most_overs', coalesce((select json_agg(x) from (
        select a.name, a.club, sum(s.overs) as overs
        from adults a join public.sessions s on s.user_id = a.id, wk where s.day >= wk.start and s.overs > 0
        group by a.id, a.name, a.club order by sum(s.overs) desc limit 5) x), '[]'::json)
  );
$$;
revoke all on function public.weekly_report() from public, anon, authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobname) from cron.job where jobname = 'crease-weekly-report';
select cron.schedule('crease-weekly-report', '0 8 * * 0', $$
  select net.http_post(
    url := 'https://ohiettgkfpmjbusvnrmw.supabase.co/functions/v1/weekly-report',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_6cCInB1QkmR-amNwERu74Q_4eBZuTcq', 'Authorization', 'Bearer sb_publishable_6cCInB1QkmR-amNwERu74Q_4eBZuTcq'),
    body := '{}'::jsonb)
$$);
select jobname, schedule, active from cron.job where jobname = 'crease-weekly-report';
