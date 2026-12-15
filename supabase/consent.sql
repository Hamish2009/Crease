-- Terms and privacy consent, recorded on the profile. Under-18s also confirm a parent or guardian said yes.
alter table public.profiles add column if not exists agreed_at timestamptz;
alter table public.profiles add column if not exists agreed_version text check (char_length(agreed_version) <= 20);
alter table public.profiles add column if not exists under18 boolean;
alter table public.profiles add column if not exists guardian_ok boolean;
select 'consent ready' as ok;
