-- Parent view: a player makes a private link for mum or dad. Anyone with the link sees workload only:
-- overs, sessions, injury-risk inputs (overs, sore spots logged after sessions). Never diary notes,
-- check-ins, sleep or messages. The player can turn the link off at any time (deletes it).
create table if not exists public.parent_links (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token text not null unique check (char_length(token) between 24 and 64),
  created_at timestamptz not null default now()
);
alter table public.parent_links enable row level security;
drop policy if exists "own parent link" on public.parent_links;
create policy "own parent link" on public.parent_links
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.parent_view(p_token text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'name', split_part(p.name, ' ', 1),
    'club', p.club,
    'skill', p.skill,
    'target', p.weekly_overs_target,
    'speed_pb', p.speed_pb,
    'sessions', coalesce((
      select json_agg(json_build_object(
        'day', s.day, 'kind', s.kind, 'overs', s.overs, 'minutes', s.minutes, 'effort', s.effort,
        'sore', s.extra -> 'sore', 'feel', coalesce(s.extra -> 'feel', s.extra -> 'mood'),
        'sport', s.extra ->> 'sport', 'km', s.extra -> 'km') order by s.day desc)
      from public.sessions s where s.user_id = l.user_id and s.day >= current_date - 41), '[]'::json),
    'messages', coalesce((
      select json_agg(json_build_object('squad', q.name, 'coach', split_part(c.name, ' ', 1), 'body', sm.body, 'at', sm.created_at) order by sm.created_at desc)
      from (select * from public.squad_messages m2
            where m2.squad_id in (select squad_id from public.squad_members where player_id = l.user_id)
              and m2.created_at > now() - interval '30 days' order by m2.created_at desc limit 10) sm
      join public.squads q on q.id = sm.squad_id left join public.profiles c on c.id = sm.coach_id), '[]'::json),
    'gym', coalesce((
      select json_agg(json_build_object('day', w.day) order by w.day desc)
      from public.workouts w where w.user_id = l.user_id and w.day >= current_date - 13), '[]'::json)
  )
  from public.parent_links l join public.profiles p on p.id = l.user_id
  where l.token = p_token and char_length(coalesce(p_token, '')) >= 24;
$$;
revoke all on function public.parent_view(text) from public;
grant execute on function public.parent_view(text) to anon, authenticated;

select 'parent_view ready' as ok;
