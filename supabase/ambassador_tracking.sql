-- Ambassador tracking: who each ambassador sent to Crease, what those people paid, and what you owe.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
-- Needs codes.sql, ambassadors.sql, funnel.sql and stripe_sales.sql first.

-- 1. A bit more about each ambassador (only admins can read promo_codes)
alter table public.promo_codes add column if not exists commission_pct int not null default 10 check (commission_pct between 0 and 100);
alter table public.promo_codes add column if not exists email text check (char_length(email) <= 200);
alter table public.promo_codes add column if not exists handle text check (char_length(handle) <= 120);

-- 2. Which code each app account came from. One per account, set once.
create table if not exists public.referrals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null references public.promo_codes (code) on update cascade,
  created_at timestamptz not null default now()
);
create index if not exists referrals_code on public.referrals (code);
alter table public.referrals enable row level security;
drop policy if exists "admins read referrals" on public.referrals;
create policy "admins read referrals" on public.referrals for select to authenticated using (public.is_admin());

-- 3. Money you've already paid an ambassador (a record only: it doesn't move any money)
create table if not exists public.ambassador_payouts (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.promo_codes (code) on update cascade,
  amount_cents integer not null check (amount_cents > 0),
  paid_at timestamptz not null default now()
);
alter table public.ambassador_payouts enable row level security;
drop policy if exists "admins manage payouts" on public.ambassador_payouts;
create policy "admins manage payouts" on public.ambassador_payouts for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, delete on public.ambassador_payouts to authenticated;

-- 4. Sales made from the website through a code, and when a plan was cancelled (filled in by stripe-webhook)
alter table public.purchases add column if not exists ref_code text;
alter table public.purchases add column if not exists canceled_at timestamptz;

-- 5. Count people opening an ambassador's link (same random visitor id as the other steps)
alter table public.site_events drop constraint if exists site_events_step_check;
alter table public.site_events add constraint site_events_step_check
  check (step in ('features','pricing','faq','plan_click','join','paid',
                  'product_features','product_plans','product_compare','product_plan_select',
                  'product_billing_select','product_checkout','product_start_free','product_club_enquiry','code_open'));

-- 6. The app calls this once after someone new signs in. Only accounts under 14 days old, and never your own code.
create or replace function public.claim_referral(p_code text) returns boolean
language plpgsql security definer set search_path = public, auth as $$
declare v_code text; n int;
begin
  if auth.uid() is null then return false; end if;
  select c.code into v_code from public.promo_codes c, auth.users u
   where u.id = auth.uid() and c.code = upper(trim(p_code)) and c.active
     and u.created_at > now() - interval '14 days'
     and lower(coalesce(c.email, '')) <> lower(coalesce(u.email, ''));
  if v_code is null then return false; end if;
  insert into public.referrals (user_id, code) values (auth.uid(), v_code) on conflict (user_id) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end; $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- 7. Totals per ambassador (admins only). Monthly plans count each month paid, up to 12, so that part is an estimate.
create or replace function public.ambassador_stats() returns json
language plpgsql stable security definer set search_path = public, auth as $$
declare result json;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  with sale as (
    select coalesce(
             (select c.code from public.promo_codes c where c.code = p.ref_code),
             (select r.code from public.referrals r where r.user_id = p.user_id),
             (select r.code from public.referrals r join auth.users u on u.id = r.user_id where lower(u.email) = lower(p.email) limit 1)) as code,
           p.amount_cents * case when p.billing <> 'monthly' then 1 else
             (select least(12, greatest(1, 1 + (extract(year from a) * 12 + extract(month from a))::int))
                from (select age(case when coalesce(p.subscription_status, 'active') in ('active', 'trialing') then now()
                                      else coalesce(p.canceled_at - interval '1 day', p.created_at) end, p.created_at) as a) z) end as cents,
           p.billing = 'monthly' as est
      from public.purchases p where p.status <> 'refunded' and p.amount_cents > 0
  )
  select coalesce(json_agg(json_build_object(
    'code', c.code,
    'opens', (select count(distinct e.visitor) from public.site_events e where e.step = 'code_open' and e.detail = c.code),
    'joined', (select count(*) from public.referrals r where r.code = c.code),
    'sales', (select count(*) from sale s where s.code = c.code),
    'revenue_cents', (select coalesce(sum(s.cents), 0) from sale s where s.code = c.code),
    'earned_cents', (select coalesce(round(sum(s.cents) * c.commission_pct / 100.0), 0) from sale s where s.code = c.code),
    'estimate', (select coalesce(bool_or(s.est), false) from sale s where s.code = c.code),
    'payouts', (select coalesce(json_agg(json_build_object('id', o.id, 'amount_cents', o.amount_cents, 'paid_at', o.paid_at) order by o.paid_at desc), '[]'::json)
                  from public.ambassador_payouts o where o.code = c.code)
  )), '[]'::json) into result from public.promo_codes c;
  return result;
end; $$;
revoke all on function public.ambassador_stats() from public, anon;
grant execute on function public.ambassador_stats() to authenticated;
select 'ambassador tracking ready' as ok;
