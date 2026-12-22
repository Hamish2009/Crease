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
  status text not null default 'paid'          -- 'paid' | 'refunded'
);
create index if not exists purchases_created on public.purchases (created_at desc);
alter table public.purchases enable row level security;
drop policy if exists "admins read sales" on public.purchases;
create policy "admins read sales" on public.purchases for select to authenticated using (public.is_admin());
-- No insert/update policies: only the webhook (server key) writes here.
select 'sales table ready' as ok;
