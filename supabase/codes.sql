-- Crease sponsored-player codes. Paste this whole file into Supabase > SQL Editor and press Run.
-- Run schema.sql first. Safe to run more than once.

-- 1. One code per sponsored player
create table if not exists public.promo_codes (
  code text primary key check (code ~ '^[A-Z0-9]{3,20}$'),
  player_name text not null check (char_length(player_name) between 1 and 80),
  discount_pct int not null default 10 check (discount_pct between 1 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.promo_codes enable row level security;
drop policy if exists "admins manage codes" on public.promo_codes;
create policy "admins manage codes" on public.promo_codes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 2. Remember which code each sign-up used
alter table public.waitlist add column if not exists ref_code text
  references public.promo_codes (code) on update cascade on delete set null;

-- 3. The website checks a code without seeing the list or the player's name
drop function if exists public.check_code(text);
create function public.check_code(p_code text)
returns table (code text, discount_pct int)
language sql stable security definer set search_path = public as $$
  select c.code, c.discount_pct from public.promo_codes c
  where c.code = upper(trim(p_code)) and c.active;
$$;
grant execute on function public.check_code(text) to anon, authenticated;
