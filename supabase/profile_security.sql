-- Run after all SQL migrations that add columns to profiles.
-- Authenticated users can update only profile fields; Premium flags stay server-owned.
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
