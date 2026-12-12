-- More diary detail: how you felt, best moment and match stats, kept in one small JSON field.
alter table public.sessions add column if not exists extra jsonb
  check (extra is null or (jsonb_typeof(extra) = 'object' and pg_column_size(extra) < 4000));
select count(*) as extra_col from information_schema.columns where table_name = 'sessions' and column_name = 'extra';
