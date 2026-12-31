-- Gifts can now end on a date (premium_gifts.until). Null = for good. A dated gift shows as a trial banner counting down.
alter table public.premium_gifts add column if not exists until date;
-- 7-day free Premium trial for new accounts. Paste into Supabase > SQL Editor and press Run. Needs family.sql first.
-- Premium check, v4: v3 plus a 7-day free Premium trial for every new account (no card needed).
create or replace function public.has_premium() returns boolean
language sql stable security definer set search_path = public, auth as $$
  with me as (select id, lower(email) as email, created_at from auth.users where id = auth.uid()),
       cut as (select (select value::timestamptz from public.app_settings where key = 'founder_cutoff') as at)
  select coalesce((
    select public.is_admin()
        or coalesce((select premium from public.profiles where id = me.id), false)
        or exists (select 1 from public.premium_gifts g where g.email = me.email and (g.until is null or g.until >= (now() at time zone 'Australia/Brisbane')::date))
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
        or me.created_at > now() - interval '7 days'                                        -- 7-day free trial
        or cut.at is null
        or me.created_at < cut.at
        or exists (select 1 from public.waitlist w where lower(w.email) = me.email and w.created_at < cut.at)
    from me, cut), false)
$$;
revoke all on function public.has_premium() from public, anon;
grant execute on function public.has_premium() to authenticated;


-- Why this account has Premium, for the app's banner: 'trial' (with days left) or 'full'. Null when on Free.
create or replace function public.premium_source() returns json
language sql stable security definer set search_path = public, auth as $$
  with me as (select id, lower(email) as email, created_at from auth.users where id = auth.uid())
  select case
    when not public.has_premium() then null
    when exists (select 1 from public.premium_gifts g where g.email = me.email and g.until >= (now() at time zone 'Australia/Brisbane')::date)
         and not exists (select 1 from public.purchases s where (s.user_id = me.id or lower(s.email) = me.email) and s.plan in ('premium','pro','family') and s.status <> 'refunded')
         and not public.is_admin()
      then json_build_object('kind', 'trial', 'ends', ((select max(until) from public.premium_gifts where email = me.email) + 1)::timestamp at time zone 'Australia/Brisbane')
    when me.created_at > now() - interval '7 days' and not exists (
           select 1 from public.purchases s where (s.user_id = me.id or lower(s.email) = me.email) and s.plan in ('premium','pro','family') and s.status <> 'refunded')
         and not exists (select 1 from public.family_members m where m.email = me.email)
         and not exists (select 1 from public.premium_gifts g where g.email = me.email and g.until is null)
         and not public.is_admin()
         and not coalesce((select premium from public.profiles where id = me.id), false)
      then json_build_object('kind', 'trial', 'ends', me.created_at + interval '7 days')
    else json_build_object('kind', 'full') end
  from me
$$;
revoke all on function public.premium_source() from public, anon;
grant execute on function public.premium_source() to authenticated;
insert into public.premium_gifts (email, note, until) values ('arden@topordercricket.com.au', 'Top Order: Premium to his trial on 17 Jan', '2027-01-17')
  on conflict (email) do update set until = excluded.until, note = excluded.note;
select email, until from public.premium_gifts where email = 'arden@topordercricket.com.au';

