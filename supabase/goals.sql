-- Player goals shown at the top of the diary.
alter table public.profiles add column if not exists goals jsonb not null default '[]'::jsonb
  check (jsonb_typeof(goals) = 'array' and pg_column_size(goals) < 20000);
