-- Premium access, v2. Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
-- Fixes: paying customers (Premium or Pro, monthly, yearly or one-off) are unlocked, matched by their
-- account or by the email they paid with. Adds gift emails, so someone can be given Premium before they sign up.

-- The Stripe webhook saves each subscription's status here; older setups are missing the column.
alter table public.purchases add column if not exists subscription_status text;

create table if not exists public.premium_gifts (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  note text check (char_length(note) <= 120),
  created_at timestamptz not null default now()
);
alter table public.premium_gifts enable row level security;
drop policy if exists "admins manage gifts" on public.premium_gifts;
create policy "admins manage gifts" on public.premium_gifts for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.has_premium() returns boolean
language sql stable security definer set search_path = public, auth as $$
  with me as (select id, lower(email) as email, created_at from auth.users where id = auth.uid()),
       cut as (select (select value::timestamptz from public.app_settings where key = 'founder_cutoff') as at)
  select coalesce((
    select public.is_admin()
        or coalesce((select premium from public.profiles where id = me.id), false)            -- given Premium by an admin
        or exists (select 1 from public.premium_gifts g where g.email = me.email)              -- gift email (ambassadors)
        or exists (                                                                            -- paid
             select 1 from public.purchases s
              where (s.user_id = me.id or lower(s.email) = me.email)
                and s.plan in ('premium', 'pro')
                and s.status <> 'refunded'
                and (s.billing = 'one-off' or s.subscription_status in ('active', 'trialing') or s.subscription_status is null))
        or cut.at is null                                                                      -- no cutoff yet
        or me.created_at < cut.at                                                              -- founding member
        or exists (select 1 from public.waitlist w where lower(w.email) = me.email and w.created_at < cut.at)
    from me, cut), false)
$$;
revoke all on function public.has_premium() from public, anon;
grant execute on function public.has_premium() to authenticated;
select 'premium v2 ready' as ok;
