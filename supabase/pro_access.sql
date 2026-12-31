-- Pro only unlocks Pro features. has_premium() still means "has any paid plan, gift, founder spot or trial";
-- this says when the only thing an account has is Pro, so the app keeps AI analysis, speed checks, DRS,
-- 3D replay and season compare for Premium.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once. Needs gift_until.sql first.
create or replace function public.is_pro_only() returns boolean
language sql stable security definer set search_path = public, auth as $$
  with me as (select id, lower(email) as email, created_at from auth.users where id = auth.uid()),
       cut as (select (select value::timestamptz from public.app_settings where key = 'founder_cutoff') as at),
       paid as (
         select s.plan from public.purchases s, me
          where (s.user_id = me.id or lower(s.email) = me.email)
            and s.plan in ('premium', 'pro', 'family')
            and s.status <> 'refunded'
            and (s.billing = 'one-off' or s.subscription_status in ('active', 'trialing') or s.subscription_status is null))
  select coalesce((
    select exists (select 1 from paid where plan = 'pro')
       and not exists (select 1 from paid where plan in ('premium', 'family'))
       and not public.is_admin()
       and not coalesce((select premium from public.profiles where id = me.id), false)
       and not exists (select 1 from public.premium_gifts g where g.email = me.email and (g.until is null or g.until >= (now() at time zone 'Australia/Brisbane')::date))
       and not exists (
             select 1 from public.family_members m join public.purchases s on s.id = m.purchase_id
              where m.email = me.email and s.plan = 'family' and s.status <> 'refunded'
                and (s.subscription_status in ('active', 'trialing') or s.subscription_status is null))
       and me.created_at <= now() - interval '7 days'                                       -- still in the free week: everything
       and cut.at is not null
       and me.created_at >= cut.at
       and not exists (select 1 from public.waitlist w where lower(w.email) = me.email and w.created_at < cut.at)
    from me, cut), false)
$$;
revoke all on function public.is_pro_only() from public, anon;
grant execute on function public.is_pro_only() to authenticated;
select 'pro access ready' as ok;
