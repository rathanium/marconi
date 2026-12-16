-- Per-user private settings. Kept out of `profiles` so friends can't see who uses discreet mode.
create table public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  discreet boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
create policy "settings own" on public.user_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
