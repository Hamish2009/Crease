-- Team sheets: a coach picks players from a squad for a match, sets the batting order, and fills in a scorecard after.
-- Everyone in the squad can see the team sheet and scorecard (like a sheet on the clubhouse wall). Only the coach can change it.
create table if not exists public.squad_matches (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  coach_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  opponent text check (opponent is null or char_length(opponent) <= 80),
  lineup jsonb not null default '[]'::jsonb check (jsonb_typeof(lineup) = 'array' and jsonb_array_length(lineup) <= 20 and pg_column_size(lineup) < 6000),
  card jsonb check (card is null or (jsonb_typeof(card) = 'object' and pg_column_size(card) < 12000)),
  result text check (result is null or char_length(result) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists squad_matches_squad on public.squad_matches (squad_id, day desc);
alter table public.squad_matches enable row level security;
drop policy if exists "squad sees team sheets" on public.squad_matches;
create policy "squad sees team sheets" on public.squad_matches for select to authenticated
  using (exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid())
      or exists (select 1 from public.squad_members m where m.squad_id = squad_matches.squad_id and m.player_id = auth.uid()));
drop policy if exists "coach adds team sheets" on public.squad_matches;
create policy "coach adds team sheets" on public.squad_matches for insert to authenticated
  with check (coach_id = auth.uid() and exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid()));
drop policy if exists "coach edits team sheets" on public.squad_matches;
create policy "coach edits team sheets" on public.squad_matches for update to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid()));
drop policy if exists "coach deletes team sheets" on public.squad_matches;
create policy "coach deletes team sheets" on public.squad_matches for delete to authenticated using (coach_id = auth.uid());
-- At most 30 team sheets per squad per week (stops runaway inserts).
create or replace function public.squad_match_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.squad_matches where squad_id = new.squad_id and created_at > now() - interval '7 days') >= 30 then
    raise exception 'team sheet limit reached';
  end if;
  return new;
end $$;
drop trigger if exists squad_match_limit on public.squad_matches;
create trigger squad_match_limit before insert on public.squad_matches for each row execute function public.squad_match_limit();
select count(*) as teamsheet_table from information_schema.tables where table_name = 'squad_matches';
