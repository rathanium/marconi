-- Fix: the shared blocked-words trigger read new.body on profiles (which has no body column),
-- so creating or renaming a profile failed. Check each table in its own branch.
create or replace function public.reject_blocked_words()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin(auth.uid()) then return new; end if;
  if tg_table_name in ('messages', 'group_messages') then
    if public.contains_blocked(new.body) then
      raise exception 'This message contains a word that is not allowed.' using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'profiles' then
    if public.contains_blocked(new.username) or public.contains_blocked(new.display_name) then
      raise exception 'This name contains a word that is not allowed.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
