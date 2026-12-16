-- Custom "calling" screen a user shows to friends who dial them (e.g. DAIMONION + quick facts).
create table public.call_screens (
  owner uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default true,
  title text not null default 'DAIMONION' check (char_length(title) between 1 and 30),
  facts text[] not null default '{}' check (cardinality(facts) <= 50),
  updated_at timestamptz not null default now()
);
alter table public.call_screens enable row level security;
-- The owner and their accepted friends (the people who can call them) can read it.
create policy "call screen read" on public.call_screens for select to authenticated
  using (owner = auth.uid() or public.are_friends(owner, auth.uid()));
create policy "call screen write own" on public.call_screens for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

-- One row per call attempt, created by the caller, updated by either side.
create table public.call_logs (
  id uuid primary key,
  caller uuid not null references public.profiles(id) on delete cascade,
  callee uuid not null references public.profiles(id) on delete cascade,
  video boolean not null default false,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  status text not null default 'ringing' check (status in ('ringing', 'answered', 'declined', 'missed', 'cancelled'))
);
create index call_logs_caller on public.call_logs (caller, started_at desc);
create index call_logs_callee on public.call_logs (callee, started_at desc);
alter table public.call_logs enable row level security;
create policy "call logs read own" on public.call_logs for select to authenticated
  using (auth.uid() in (caller, callee));
create policy "call logs create as caller" on public.call_logs for insert to authenticated
  with check (caller = auth.uid() and public.are_friends(caller, callee));
create policy "call logs update participants" on public.call_logs for update to authenticated
  using (auth.uid() in (caller, callee)) with check (auth.uid() in (caller, callee));
revoke update on public.call_logs from authenticated, anon;
grant update (answered_at, ended_at, status) on public.call_logs to authenticated;
