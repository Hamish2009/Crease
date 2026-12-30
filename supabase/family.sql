-- Family plan (A$249 a year): the person who pays can add up to 4 players by email, and each gets Premium.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once. Needs premium_v2.sql first.
create table if not exists public.family_members (
  purchase_id text not null references public.purchases(id) on delete cascade,
  email text not null check (email = lower(email) and position('@' in email) > 1 and char_length(email) <= 200),
  added_at timestamptz not null default now(),
  primary key (purchase_id, email)
);
alter table public.family_members enable row level security;   -- no policies: only the functions below touch it

-- The caller's active Family purchase (they paid with this account or this email).
create or replace function public.my_family_purchase() returns text
language sql stable security definer set search_path = public, auth as $$
  select s.id from public.purchases s, auth.users u
   where u.id = auth.uid() and (s.user_id = u.id or lower(s.email) = lower(u.email))
     and s.plan = 'family' and s.status <> 'refunded'
     and (s.subscription_status in ('active', 'trialing') or s.subscription_status is null)
   order by s.created_at desc limit 1
$$;
create or replace function public.my_family() returns json
language sql stable security definer set search_path = public, auth as $$
  select case when public.my_family_purchase() is null then null else json_build_object(
    'max', 4,
    'members', coalesce((select json_agg(m.email order by m.added_at) from public.family_members m where m.purchase_id = public.my_family_purchase()), '[]'::json)
  ) end
$$;
create or replace function public.add_family_member(p_email text) returns json
language plpgsql security definer set search_path = public, auth as $$
declare pid text := public.my_family_purchase(); e text := lower(trim(p_email));
begin
  if pid is null then raise exception 'No Family plan on this account'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 200 then raise exception 'That email doesn''t look right'; end if;
  if (select count(*) from public.family_members where purchase_id = pid) >= 4 and not exists (select 1 from public.family_members where purchase_id = pid and email = e)
    then raise exception 'Your Family plan already has 4 players'; end if;
  insert into public.family_members (purchase_id, email) values (pid, e) on conflict do nothing;
  return public.my_family();
end $$;
create or replace function public.remove_family_member(p_email text) returns json
language plpgsql security definer set search_path = public, auth as $$
declare pid text := public.my_family_purchase();
begin
  if pid is null then raise exception 'No Family plan on this account'; end if;
  delete from public.family_members where purchase_id = pid and email = lower(trim(p_email));
  return public.my_family();
end $$;
revoke all on function public.my_family_purchase() from public, anon;
revoke all on function public.my_family() from public, anon;
revoke all on function public.add_family_member(text) from public, anon;
revoke all on function public.remove_family_member(text) from public, anon;
grant execute on function public.my_family() to authenticated;
grant execute on function public.add_family_member(text) to authenticated;
grant execute on function public.remove_family_member(text) to authenticated;

-- Premium check, v3: v2 plus the Family plan (the payer, and each player they've added).
create or replace function public.has_premium() returns boolean
language sql stable security definer set search_path = public, auth as $$
  with me as (select id, lower(email) as email, created_at from auth.users where id = auth.uid()),
       cut as (select (select value::timestamptz from public.app_settings where key = 'founder_cutoff') as at)
  select coalesce((
    select public.is_admin()
        or coalesce((select premium from public.profiles where id = me.id), false)
        or exists (select 1 from public.premium_gifts g where g.email = me.email)
        or exists (
             select 1 from public.purchases s
              where (s.user_id = me.id or lower(s.email) = me.email)
                and s.plan in ('premium', 'pro', 'family')
                and s.status <> 'refunded'
                and (s.billing = 'one-off' or s.subscription_status in ('active', 'trialing') or s.subscription_status is null))
        or exists (
             select 1 from public.family_members m join public.purchases s on s.id = m.purchase_id
              where m.email = me.email and s.plan = 'family' and s.status <> 'refunded'
                and (s.subscription_status in ('active', 'trialing') or s.subscription_status is null))
        or cut.at is null
        or me.created_at < cut.at
        or exists (select 1 from public.waitlist w where lower(w.email) = me.email and w.created_at < cut.at)
    from me, cut), false)
$$;
revoke all on function public.has_premium() from public, anon;
grant execute on function public.has_premium() to authenticated;
select 'family plan ready' as ok;
