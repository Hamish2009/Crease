-- Daily notification jobs (Brisbane is UTC+10, no daylight saving).
--   9am  Brisbane = 23:00 UTC -> "today's training"
--   7pm  Brisbane = 09:00 UTC -> streak about to end
-- Uses the public anon key (the same one in the app). The function only sends in the right time window, once a day per phone.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobname) from cron.job where jobname in ('crease-today', 'crease-streak');
select cron.schedule('crease-today', '0 23 * * *', $$
  select net.http_post(
    url := 'https://ohiettgkfpmjbusvnrmw.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_6cCInB1QkmR-amNwERu74Q_4eBZuTcq', 'Authorization', 'Bearer sb_publishable_6cCInB1QkmR-amNwERu74Q_4eBZuTcq'),
    body := '{"mode":"cron","kind":"today"}'::jsonb)
$$);
select cron.schedule('crease-streak', '0 9 * * *', $$
  select net.http_post(
    url := 'https://ohiettgkfpmjbusvnrmw.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_6cCInB1QkmR-amNwERu74Q_4eBZuTcq', 'Authorization', 'Bearer sb_publishable_6cCInB1QkmR-amNwERu74Q_4eBZuTcq'),
    body := '{"mode":"cron","kind":"streak"}'::jsonb)
$$);
select jobname, schedule, active from cron.job where jobname like 'crease-%';
