-- Stripe sales: every paid pre-order lands here (sent by the stripe-webhook Edge Function).
-- Only admins can read it. Premium buyers who paid from inside the app get Premium switched on automatically.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
create table if not exists public.purchases (
  id text primary key,                         -- Stripe checkout session id
  created_at timestamptz not null default now(),
  email text, name text,
  plan text,                                   -- 'premium' | 'pro' | 'club' | 'other'
  billing text,                                -- 'monthly' | 'yearly' | 'one-off'
  amount_cents integer not null default 0,     -- what they actually paid, after any code
  discount_cents integer not null default 0,
  currency text not null default 'aud',
  user_id uuid references auth.users (id) on delete set null,
  payment_intent text, subscription text,
  status text not null default 'paid',         -- 'paid' | 'refunded'
  subscription_status text                     -- Stripe status for recurring plans
);
alter table public.purchases add column if not exists subscription_status text;
create index if not exists purchases_created on public.purchases (created_at desc);
alter table public.purchases enable row level security;
drop policy if exists "admins read sales" on public.purchases;
create policy "admins read sales" on public.purchases for select to authenticated using (public.is_admin());
-- No insert/update policies: only the webhook (server key) writes here.

alter table public.profiles add column if not exists premium_gift boolean not null default false;
-- Move existing manually gifted flags where there is no linked paid Premium purchase.
update public.profiles p
   set premium_gift = true
 where p.premium
   and not exists (
     select 1 from public.purchases s
      where s.user_id = p.id and s.plan = 'premium'
   );
-- Legacy paid entitlement state is replaced by the current Stripe subscription state below.
update public.profiles p
   set premium = false
 where p.premium
   and exists (
     select 1 from public.purchases s
      where s.user_id = p.id and s.plan = 'premium'
   );

create or replace function public.has_premium() returns boolean
language sql stable security definer set search_path = public, auth as $$
  with me as (select id, email, created_at from auth.users where id = auth.uid()),
       cut as (select (select value::timestamptz from public.app_settings where key = 'founder_cutoff') as at)
  select coalesce((
    select public.is_admin()
        or coalesce((select premium_gift from public.profiles where id = me.id), false)
        or exists (
          select 1 from public.purchases s
           where s.user_id = me.id
             and s.plan = 'premium'
             and s.status <> 'refunded'
             and (
               s.billing = 'one-off'
               or (s.billing in ('monthly', 'yearly') and s.subscription_status in ('active', 'trialing'))
             )
        )
        or cut.at is null
        or me.created_at < cut.at
        or exists (select 1 from public.waitlist w where lower(w.email) = lower(me.email) and w.created_at < cut.at)
    from me, cut), false)
$$;
revoke all on function public.has_premium() from public, anon;
grant execute on function public.has_premium() to authenticated;
select 'sales table ready' as ok;
