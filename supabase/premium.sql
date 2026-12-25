-- Founding members: everyone who joins before Premium launches gets everything free, for good.
-- To start charging new people later, set the cutoff:
--   insert into public.app_settings values ('founder_cutoff', '2027-03-01') on conflict (key) do update set value = excluded.value;
create table if not exists public.app_settings (key text primary key, value text);
alter table public.app_settings enable row level security; -- no policies: only the functions below read it

alter table public.profiles add column if not exists premium boolean not null default false; -- legacy entitlement; use premium_gift for manual gifts
alter table public.profiles add column if not exists premium_gift boolean not null default false;

-- Self-service profile updates must not let a user grant themselves Premium.
-- Run profile_security.sql after all profile migrations to grant only editable columns.
revoke update on public.profiles from public, anon, authenticated;
do $$
declare editable_columns text;
begin
  select string_agg(format('%I', attname), ', ' order by attnum)
    into editable_columns
    from pg_attribute
   where attrelid = 'public.profiles'::regclass
     and attnum > 0
     and not attisdropped
     and attname not in ('premium', 'premium_gift');
  if editable_columns is not null then
    execute format('grant update (%s) on public.profiles to authenticated', editable_columns);
  end if;
end
$$;

create or replace function public.has_premium() returns boolean
language sql stable security definer set search_path = public, auth as $$
  with me as (select id, email, created_at from auth.users where id = auth.uid()),
       cut as (select (select value::timestamptz from public.app_settings where key = 'founder_cutoff') as at)
  select coalesce((
    select public.is_admin()
        or coalesce((select premium_gift or premium from public.profiles where id = me.id), false)
        or cut.at is null                                   -- no cutoff yet: everyone is a founding member
        or me.created_at < cut.at                           -- made an account before launch
        or exists (select 1 from public.waitlist w where lower(w.email) = lower(me.email) and w.created_at < cut.at) -- on the website waitlist before launch
    from me, cut), false)
$$;
revoke all on function public.has_premium() from public, anon;
grant execute on function public.has_premium() to authenticated;
