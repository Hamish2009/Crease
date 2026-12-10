-- Lets the admin page list app accounts. Admins only (checked inside).
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
create or replace function public.app_users_list()
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean,
               name text, role text, club text, skill text, sessions int, sessions7 int, last_day date, analyses int)
language plpgsql stable security definer set search_path = public, auth as $$
declare d date := (now() at time zone 'Australia/Brisbane')::date;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return query
  select u.id, u.email::text, u.created_at, u.last_sign_in_at, (u.email_confirmed_at is not null),
    p.name, p.role, p.club, p.skill,
    (select count(*)::int from public.sessions s where s.user_id = u.id),
    (select count(*)::int from public.sessions s where s.user_id = u.id and s.day > d - 7),
    (select max(s.day) from public.sessions s where s.user_id = u.id),
    coalesce(p.analyses_used, 0)
  from auth.users u left join public.profiles p on p.id = u.id
  order by u.created_at desc;
end; $$;
revoke all on function public.app_users_list() from public, anon;
grant execute on function public.app_users_list() to authenticated;
