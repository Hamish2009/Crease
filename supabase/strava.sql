-- Strava link: tokens live here and only the server (edge function) can read them. No client policies on purpose.
create table if not exists public.strava_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  athlete_id bigint,
  athlete_name text,
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,
  last_sync timestamptz,
  created_at timestamptz not null default now()
);
alter table public.strava_links enable row level security;
-- One diary entry per Strava activity.
create unique index if not exists sessions_strava_uniq on public.sessions (user_id, (extra->>'strava_id')) where extra ? 'strava_id';
select count(*) as strava_table from information_schema.tables where table_name = 'strava_links';
