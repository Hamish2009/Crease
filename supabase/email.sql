-- Crease welcome email: remembers who has been welcomed so nobody gets it twice.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
alter table public.waitlist add column if not exists welcomed_at timestamptz;
