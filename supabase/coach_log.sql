-- Coaches can log overs for a player in one of their own squads (after a clinic or net session).
-- The session belongs to the player (it counts towards their load and warnings) and records who logged it.
-- Paste into Supabase > SQL Editor and press Run. Safe to run more than once.
alter table public.sessions add column if not exists logged_by uuid references auth.users (id) on delete set null;

create or replace function public.coach_log_overs(p_player uuid, p_day date, p_overs numeric, p_kind text default 'nets')
returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not exists (select 1 from public.squads s join public.squad_members m on m.squad_id = s.id
                  where s.coach_id = auth.uid() and m.player_id = p_player) then
    raise exception 'That player is not in one of your squads';
  end if;
  if p_kind not in ('nets', 'match') then raise exception 'Pick nets or match'; end if;
  if p_overs is null or p_overs < 0 or p_overs > 100 then raise exception 'Overs must be between 0 and 100'; end if;
  if p_day is null or p_day > (now() at time zone 'Australia/Brisbane')::date + 1 or p_day < current_date - 14 then
    raise exception 'Pick a day in the last two weeks';
  end if;
  insert into public.sessions (user_id, day, kind, overs, logged_by)
  values (p_player, p_day, p_kind, round(p_overs, 1), auth.uid())
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.coach_log_overs(uuid, date, numeric, text) from public, anon;
grant execute on function public.coach_log_overs(uuid, date, numeric, text) to authenticated;
select 'coach logging ready' as ok;
