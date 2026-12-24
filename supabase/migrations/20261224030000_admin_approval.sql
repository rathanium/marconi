-- Friends install the app, create an account and wait. The admin approves them; only then do they
-- become friends with everyone and can chat or call. Replaces "befriend everyone on sign-up".
alter table public.profiles add column approved boolean not null default false;

-- Anyone already here (testing) and every admin counts as approved.
update public.profiles set approved = true;

drop trigger if exists profiles_befriend_everyone on public.profiles;

-- Only an admin can change "approved"; people can still edit their own name.
create or replace function public.guard_approved()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is empty in the SQL editor and for the service role, which may change it.
  if new.approved is distinct from old.approved and auth.uid() is not null and not public.is_admin(auth.uid()) then
    raise exception 'Only the admin can approve accounts.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard_approved before update on public.profiles
  for each row execute function public.guard_approved();

-- New profiles always start unapproved, unless the person is already an admin.
create or replace function public.profile_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.approved := public.is_admin(new.id);
  return new;
end $$;
create trigger profiles_defaults before insert on public.profiles
  for each row execute function public.profile_defaults();

-- When someone is approved, they become friends with every other approved person.
create or replace function public.befriend_on_approval()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.approved and not coalesce(old.approved, false) then
    insert into friendships (requester, addressee, status)
    select p.id, new.id, 'accepted' from profiles p where p.id <> new.id and p.approved
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger profiles_befriend_on_approval after update on public.profiles
  for each row execute function public.befriend_on_approval();

-- Admins can approve (update) and remove (delete) any profile.
create policy "profiles admin update" on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "profiles admin delete" on public.profiles for delete to authenticated
  using (public.is_admin());

-- Admin setup in one step: run with your username after signing up.
create or replace function public.make_admin(uname text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into admins (user_id) select id from profiles where username = lower(uname) on conflict do nothing;
  update profiles set approved = true where username = lower(uname);
end $$;
revoke execute on function public.make_admin(text) from public, anon, authenticated;
