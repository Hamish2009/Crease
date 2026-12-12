-- Leaderboards. Players must switch them on (off by default). Only first name + last initial is shown.
alter table public.profiles add column if not exists leaderboard boolean not null default false;

create or replace function public.leaderboard(p_scope text, p_metric text)
returns table (pos int, name text, value int, me boolean)
language sql stable security definer set search_path = public as $$
  with mates as (   -- everyone who shares a squad with me (as player or coach), plus me
    select auth.uid() as id
    union select sm2.player_id from public.squad_members sm1 join public.squad_members sm2 using (squad_id) where sm1.player_id = auth.uid()
    union select sm.player_id from public.squads s join public.squad_members sm on sm.squad_id = s.id where s.coach_id = auth.uid()
  ),
  pool as (
    select p.id, p.name, p.speed_pb from public.profiles p
    where p.leaderboard and p.role = 'player'
      and (p_scope = 'all' or p.id in (select id from mates))
  ),
  scored as (
    select id, name,
      case when p_metric = 'speed' then speed_pb
           else (select count(*)::int from public.sessions s where s.user_id = pool.id and s.day >= current_date - 6) end as value
    from pool
  )
  select (rank() over (order by value desc))::int,
         split_part(trim(name), ' ', 1) || coalesce(' ' || nullif(left(split_part(trim(name), ' ', 2), 1), '') || '.', ''),
         value, id = auth.uid()
  from scored where value is not null and value > 0
  order by value desc limit 50
$$;
revoke all on function public.leaderboard(text, text) from public, anon;
grant execute on function public.leaderboard(text, text) to authenticated;
