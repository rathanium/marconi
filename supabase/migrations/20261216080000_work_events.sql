-- Real Log in / Break / Meeting / Log off taps from the Workflow dashboard. Private to each user.
create table public.work_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  at timestamptz not null,
  kind text not null check (kind in ('login', 'logout', 'break_start', 'break_end', 'meeting_start', 'meeting_end'))
);
create index work_events_user_time on public.work_events (user_id, at);
alter table public.work_events enable row level security;
create policy "work events own" on public.work_events for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
