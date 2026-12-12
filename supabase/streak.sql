-- Streak leaderboard: days in a row with a check-in, diary session, gym workout (or a drill ticked today).
create or replace function public.streak_of(uid uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare t date := (now() at time zone 'Australia/Brisbane')::date; d date; n int := 0;
begin
  d := t;
  if not (exists (select 1 from checkins where user_id = uid and day = t) or exists (select 1 from sessions where user_id = uid and day = t)
       or exists (select 1 from workouts where user_id = uid and day = t)
       or exists (select 1 from profiles p, jsonb_array_elements(coalesce(p.drills, '[]'::jsonb)) e where p.id = uid and e->>'done' = t::text)) then
    d := t - 1;
  end if;
  loop
    exit when not (exists (select 1 from checkins where user_id = uid and day = d) or exists (select 1 from sessions where user_id = uid and day = d)
                or exists (select 1 from workouts where user_id = uid and day = d)
                or (d = t and exists (select 1 from profiles p, jsonb_array_elements(coalesce(p.drills, '[]'::jsonb)) e where p.id = uid and e->>'done' = t::text)));
    n := n + 1; d := d - 1;
    exit when n >= 1000;
  end loop;
  return n;
end $$;
revoke all on function public.streak_of(uuid) from public, anon, authenticated;

create or replace function public.leaderboard(p_scope text, p_metric text)
returns table (pos int, name text, value int, me boolean)
language sql stable security definer set search_path = public as $$
  with wk as (select (date_trunc('week', (now() at time zone 'Australia/Brisbane')))::date as start),
  mates as (
    select auth.uid() as id
    union select sm2.player_id from public.squad_members sm1 join public.squad_members sm2 using (squad_id) where sm1.player_id = auth.uid()
    union select sm.player_id from public.squads s join public.squad_members sm on sm.squad_id = s.id where s.coach_id = auth.uid()
  ),
  pool as (
    select p.id, p.name, p.speed_pb from public.profiles p
    where p.leaderboard and p.role = 'player' and (p_scope = 'all' or p.id in (select id from mates))
  ),
  scored as (
    select id, name,
      case when p_metric = 'speed' then speed_pb
           when p_metric = 'speedweek' then (select max(k.kmh) from public.speeds k, wk where k.user_id = pool.id and k.day >= wk.start)
           when p_metric = 'streak' then public.streak_of(pool.id)
           else (select count(*)::int from public.sessions s, wk where s.user_id = pool.id and s.day >= wk.start) end as value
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
