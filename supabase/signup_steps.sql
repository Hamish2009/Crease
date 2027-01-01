-- Sign-up steps for the admin page: ad page visitors, trial button taps, then new accounts and how far they got.
-- Totals only, admins only. Uses records Crease already has; nothing new is collected.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once. Needs analytics.sql, funnel.sql and app.sql first.
create or replace function public.signup_steps(p_days integer default 30) returns json
language plpgsql stable security definer set search_path = public, auth as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365))); result json;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  select json_build_object(
    'trial_visitors', (select count(distinct visitor) from public.page_views where created_at >= since and path like '/trial%'),
    'trial_taps', (select count(distinct visitor) from public.site_events where created_at >= since and step = 'join' and detail like 'trial%'),
    'accounts', count(*),
    'confirmed', count(*) filter (where u.email_confirmed_at is not null),
    'setup', count(*) filter (where exists (select 1 from public.profiles p where p.id = u.id)),
    'logged', count(*) filter (where exists (select 1 from public.sessions s where s.user_id = u.id)
                                  or exists (select 1 from public.checkins c where c.user_id = u.id))
  ) into result
  from auth.users u where u.created_at >= since;
  return result;
end; $$;
revoke all on function public.signup_steps(integer) from public, anon;
grant execute on function public.signup_steps(integer) to authenticated;
select 'sign-up steps ready' as ok;
