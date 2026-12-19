-- 19 Dec 2026: paid plans start. Accounts and waitlist sign-ups from before midnight 20 Dec (Brisbane)
-- keep free Premium, as their welcome email promised. Everyone after pays through the Stripe links in the app.
insert into public.app_settings values ('founder_cutoff', '2026-12-20T00:00:00+10:00')
on conflict (key) do update set value = excluded.value;
