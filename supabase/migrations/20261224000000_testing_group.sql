-- Testing phase: a closed group of four.
-- Sign-ups are turned off in the dashboard and each person is added by the admin,
-- so everyone who has a profile is trusted and becomes friends with everyone else automatically.

create or replace function public.befriend_everyone()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into friendships (requester, addressee, status)
  select p.id, new.id, 'accepted' from profiles p where p.id <> new.id
  on conflict do nothing;
  return new;
end;
$$;

create trigger profiles_befriend_everyone
  after insert on public.profiles
  for each row execute function public.befriend_everyone();

-- Anyone already signed up: make every pair friends.
insert into public.friendships (requester, addressee, status)
select a.id, b.id, 'accepted' from public.profiles a join public.profiles b on a.id < b.id
on conflict do nothing;
update public.friendships set status = 'accepted' where status = 'pending';

-- "Report a problem": anyone can send one; only the admin can read them.
create table public.problem_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  device text check (char_length(device) <= 300),
  created_at timestamptz not null default now()
);
alter table public.problem_reports enable row level security;
create policy "reports send own" on public.problem_reports for insert to authenticated
  with check (user_id = auth.uid());
create policy "reports admin reads" on public.problem_reports for select to authenticated
  using (public.is_admin());
create policy "reports admin deletes" on public.problem_reports for delete to authenticated
  using (public.is_admin());
