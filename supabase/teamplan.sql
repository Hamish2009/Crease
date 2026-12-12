-- Team game plan: a coach sets targets for the squad (e.g. 60% good length), players see if their session hit it.
alter table public.squads add column if not exists plan jsonb
  check (plan is null or (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 2000));
drop function if exists public.my_squads();
create or replace function public.my_squads() returns table (squad_id uuid, squad text, coach text, joined_at timestamptz, plan jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, p.name, m.joined_at, s.plan from public.squad_members m
  join public.squads s on s.id = m.squad_id left join public.profiles p on p.id = s.coach_id
  where m.player_id = auth.uid() order by m.joined_at;
$$;
revoke all on function public.my_squads() from public, anon;
grant execute on function public.my_squads() to authenticated;
select count(*) as plan_col from information_schema.columns where table_name = 'squads' and column_name = 'plan';
