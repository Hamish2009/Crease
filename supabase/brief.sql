-- Morning brief: business totals only (counts, no names, emails or training details), so the daily
-- summary email can read them. Safe to call without signing in because it returns numbers only.
create or replace function public.crease_brief()
returns json language sql stable security definer set search_path = public, auth as $$
  select json_build_object(
    'as_of', now(),
    'accounts_total', (select count(*) from auth.users),
    'accounts_new_24h', (select count(*) from auth.users where created_at > now() - interval '24 hours'),
    'accounts_new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'signins_24h', (select count(*) from auth.users where last_sign_in_at > now() - interval '24 hours'),
    'players', (select count(*) from public.profiles where role = 'player'),
    'coaches', (select count(*) from public.profiles where role = 'coach'),
    'unfinished_signups', (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id)),
    'active_players_7d', (select count(distinct user_id) from public.sessions where created_at > now() - interval '7 days'),
    'sessions_24h', (select count(*) from public.sessions where created_at > now() - interval '24 hours'),
    'sessions_7d', (select count(*) from public.sessions where created_at > now() - interval '7 days'),
    'checkins_24h', (select count(*) from public.checkins where created_at > now() - interval '24 hours'),
    'workouts_7d', (select count(*) from public.workouts where created_at > now() - interval '7 days'),
    'squads', (select count(*) from public.squads),
    'parent_links', (select count(*) from public.parent_links),
    'waitlist_total', (select count(*) from public.waitlist),
    'waitlist_new_24h', (select count(*) from public.waitlist where created_at > now() - interval '24 hours'),
    'site_visitors_24h', (select count(distinct visitor) from public.page_views where created_at > now() - interval '24 hours'),
    'site_visitors_7d', (select count(distinct visitor) from public.page_views where created_at > now() - interval '7 days'),
    'top_sources_7d', (select coalesce(json_agg(x), '[]'::json) from (select coalesce(nullif(source, ''), 'direct') as source, count(distinct visitor) as visitors
        from public.page_views where created_at > now() - interval '7 days' group by 1 order by 2 desc limit 5) x)
  );
$$;
revoke all on function public.crease_brief() from public;
grant execute on function public.crease_brief() to anon, authenticated;
select public.crease_brief() as brief;
