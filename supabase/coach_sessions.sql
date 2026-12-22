-- Coach sessions: a coach puts training sessions (squad or one-on-one) in the calendar.
-- After a session, each player who was in it rates how it felt and anything sore (only they and the coach see it).
-- The coach writes one session note. Players in that session see it, and so do their parents (parent page).
-- No free-text replies from players, so there is never a private chat between a coach and a junior.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.

create table if not exists public.coach_sessions (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  coach_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  starts_at timestamptz not null,
  minutes smallint not null default 60 check (minutes between 10 and 300),
  title text not null check (char_length(trim(title)) between 1 and 60),
  player_ids uuid[] not null default '{}',          -- empty = whole squad
  coach_note text check (coach_note is null or char_length(coach_note) <= 600),
  note_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists coach_sessions_squad on public.coach_sessions (squad_id, starts_at);
alter table public.coach_sessions enable row level security;

drop policy if exists "coach or invited players see" on public.coach_sessions;
create policy "coach or invited players see" on public.coach_sessions for select to authenticated
  using (coach_id = auth.uid()
      or (exists (select 1 from public.squad_members m where m.squad_id = coach_sessions.squad_id and m.player_id = auth.uid())
          and (cardinality(player_ids) = 0 or auth.uid() = any (player_ids))));
drop policy if exists "coach adds" on public.coach_sessions;
create policy "coach adds" on public.coach_sessions for insert to authenticated
  with check (coach_id = auth.uid() and exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid()));
drop policy if exists "coach edits" on public.coach_sessions;
create policy "coach edits" on public.coach_sessions for update to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid()));
drop policy if exists "coach deletes" on public.coach_sessions;
create policy "coach deletes" on public.coach_sessions for delete to authenticated using (coach_id = auth.uid());

-- Only players who are in the squad can be put in a session; cap sessions per coach per day.
create or replace function public.coach_session_check() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if cardinality(new.player_ids) > 40 then raise exception 'too many players'; end if;
  if exists (select 1 from unnest(new.player_ids) p
             where not exists (select 1 from public.squad_members m where m.squad_id = new.squad_id and m.player_id = p)) then
    raise exception 'player is not in this squad';
  end if;
  if new.coach_note is distinct from (case when tg_op = 'UPDATE' then old.coach_note else null end) then
    new.note_at := case when new.coach_note is null then null else now() end;
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.coach_sessions where coach_id = new.coach_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'session limit reached';
  end if;
  return new;
end $$;
drop trigger if exists coach_session_check on public.coach_sessions;
create trigger coach_session_check before insert or update on public.coach_sessions for each row execute function public.coach_session_check();

create table if not exists public.session_feedback (
  session_id uuid not null references public.coach_sessions (id) on delete cascade,
  player_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  feel smallint not null check (feel between 1 and 5),
  effort smallint check (effort between 1 and 10),
  sore text[] not null default '{}' check (cardinality(sore) <= 8),
  created_at timestamptz not null default now(),
  primary key (session_id, player_id)
);
alter table public.session_feedback enable row level security;
drop policy if exists "player or coach sees feedback" on public.session_feedback;
create policy "player or coach sees feedback" on public.session_feedback for select to authenticated
  using (player_id = auth.uid() or exists (select 1 from public.coach_sessions c where c.id = session_id and c.coach_id = auth.uid()));
drop policy if exists "invited player gives feedback" on public.session_feedback;
create policy "invited player gives feedback" on public.session_feedback for insert to authenticated
  with check (player_id = auth.uid() and exists (
    select 1 from public.coach_sessions c join public.squad_members m on m.squad_id = c.squad_id and m.player_id = auth.uid()
    where c.id = session_id and c.starts_at < now() and (cardinality(c.player_ids) = 0 or auth.uid() = any (c.player_ids))));
drop policy if exists "player updates own feedback" on public.session_feedback;
create policy "player updates own feedback" on public.session_feedback for update to authenticated
  using (player_id = auth.uid()) with check (player_id = auth.uid());
drop policy if exists "player deletes own feedback" on public.session_feedback;
create policy "player deletes own feedback" on public.session_feedback for delete to authenticated using (player_id = auth.uid());

-- Parent page also shows coach session notes from sessions their child was in.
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
    'coach_notes', coalesce((
      select json_agg(json_build_object('title', cs.title, 'coach', split_part(c.name, ' ', 1), 'one_on_one', cardinality(cs.player_ids) = 1,
                                        'at', cs.starts_at, 'body', cs.coach_note) order by cs.starts_at desc)
      from (select * from public.coach_sessions x
            where x.coach_note is not null and x.starts_at > now() - interval '60 days'
              and x.squad_id in (select squad_id from public.squad_members where player_id = l.user_id)
              and (cardinality(x.player_ids) = 0 or l.user_id = any (x.player_ids))
            order by x.starts_at desc limit 10) cs
      left join public.profiles c on c.id = cs.coach_id), '[]'::json),
    'gym', coalesce((
      select json_agg(json_build_object('day', w.day) order by w.day desc)
      from public.workouts w where w.user_id = l.user_id and w.day >= current_date - 13), '[]'::json)
  )
  from public.parent_links l join public.profiles p on p.id = l.user_id
  where l.token = p_token and char_length(coalesce(p_token, '')) >= 24;
$$;
revoke all on function public.parent_view(text) from public;
grant execute on function public.parent_view(text) to anon, authenticated;

select 'coach sessions ready' as ok;
