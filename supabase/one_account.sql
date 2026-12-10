-- One account per person: block "+" aliases, Gmail dot tricks and throwaway inboxes at sign-up.
create or replace function public.norm_email(e text) returns text
language sql immutable as $$
  select case
    when split_part(lower(e), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(e), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(e), '@', 1), '+', 1) || '@' || split_part(lower(e), '@', 2)
  end
$$;

create or replace function public.block_duplicate_signup() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  if new.email is null then return new; end if;
  if split_part(new.email, '@', 1) like '%+%' then
    raise exception 'Use your normal email address, without a + in it.';
  end if;
  if split_part(lower(new.email), '@', 2) ~ '^(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|sharklasers|getnada|maildrop|dispostable|throwawaymail|fakeinbox|mailnesia|mintemail|emailondeck|moakt|tempr|discard)\.' then
    raise exception 'Use a real email address. Throwaway inboxes can''t be used.';
  end if;
  if exists (select 1 from auth.users u where u.id <> new.id and public.norm_email(u.email) = public.norm_email(new.email)) then
    raise exception 'There''s already an account with that email. Sign in instead.';
  end if;
  return new;
end $$;

drop trigger if exists one_account_per_email on auth.users;
create trigger one_account_per_email before insert on auth.users
  for each row execute function public.block_duplicate_signup();
