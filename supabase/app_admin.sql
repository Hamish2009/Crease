-- Lets the admin page list app accounts. Admins only (checked inside).
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
-- Drop first because PostgreSQL cannot change a function's table return shape in place.
drop function if exists public.app_users_list();
create function public.app_users_list()
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean,
               name text, role text, club text, skill text, sessions int, sessions7 int, last_day date, analyses int,
               sessions30 int, analyses7 int, analyses30 int, is_player boolean, profile_complete boolean,
               has_session boolean, has_checkin boolean, has_analysis boolean)
language plpgsql stable security definer set search_path = public, auth as $$
declare d date := (now() at time zone 'Australia/Brisbane')::date;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return query
  select u.id, u.email::text, u.created_at, u.last_sign_in_at, (u.email_confirmed_at is not null),
    p.name, p.role, p.club, p.skill,
    (select count(*)::int from public.sessions s where s.user_id = u.id),
    (select count(*)::int from public.sessions s where s.user_id = u.id and s.day >= d - 6),
    (select max(s.day) from public.sessions s where s.user_id = u.id),
    (select count(*)::int from public.analyses a where a.user_id = u.id),
    (select count(*)::int from public.sessions s where s.user_id = u.id and s.day >= d - 29),
    (select count(*)::int from public.analyses a where a.user_id = u.id and a.day >= d - 6),
    (select count(*)::int from public.analyses a where a.user_id = u.id and a.day >= d - 29),
    (coalesce(p.role, 'player') = 'player'),
    (p.id is not null and length(trim(p.name)) > 0),
    exists (select 1 from public.sessions s where s.user_id = u.id),
    exists (select 1 from public.checkins c where c.user_id = u.id),
    exists (select 1 from public.analyses a where a.user_id = u.id)
  from auth.users u left join public.profiles p on p.id = u.id
  order by u.created_at desc;
end; $$;
revoke all on function public.app_users_list() from public, anon;
grant execute on function public.app_users_list() to authenticated;
