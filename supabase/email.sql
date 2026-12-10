-- Crease welcome email: remembers who has been welcomed so nobody gets it twice.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
alter table public.waitlist add column if not exists welcomed_at timestamptz;

-- Send the welcome email whenever someone joins (needs Database Webhooks installed
-- in Integrations, and the welcome-email function deployed with JWT verification off).
drop trigger if exists welcome_email on public.waitlist;
create trigger welcome_email
  after insert on public.waitlist
  for each row execute function supabase_functions.http_request(
    'https://ohiettgkfpmjbusvnrmw.supabase.co/functions/v1/welcome-email',
    'POST', '{"Content-Type":"application/json"}', '{}', '5000');
