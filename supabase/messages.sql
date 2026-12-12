-- Coach messages to a whole squad (never one-to-one). Players in the squad see them and get a notification.
create table if not exists public.squad_messages (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  coach_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  pushed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists squad_messages_squad on public.squad_messages (squad_id, created_at desc);
alter table public.squad_messages enable row level security;
drop policy if exists "squad sees messages" on public.squad_messages;
create policy "squad sees messages" on public.squad_messages for select to authenticated
  using (exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid())
      or exists (select 1 from public.squad_members m where m.squad_id = squad_messages.squad_id and m.player_id = auth.uid()));
drop policy if exists "coach posts" on public.squad_messages;
create policy "coach posts" on public.squad_messages for insert to authenticated
  with check (coach_id = auth.uid() and pushed = false and exists (select 1 from public.squads s where s.id = squad_id and s.coach_id = auth.uid()));
drop policy if exists "coach deletes" on public.squad_messages;
create policy "coach deletes" on public.squad_messages for delete to authenticated using (coach_id = auth.uid());
-- At most 10 messages per squad per day.
create or replace function public.squad_message_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.squad_messages where squad_id = new.squad_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'message limit reached';
  end if;
  return new;
end $$;
drop trigger if exists squad_message_limit on public.squad_messages;
create trigger squad_message_limit before insert on public.squad_messages for each row execute function public.squad_message_limit();
select count(*) as messages_table from information_schema.tables where table_name = 'squad_messages';
