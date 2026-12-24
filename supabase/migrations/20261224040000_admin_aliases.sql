-- Names the admin gives each friend on approval (e.g. Adi, Vasu, Manu). Only the admin can see or change them;
-- friends keep whatever name they choose for themselves, and that is what other friends see.
create table public.admin_aliases (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  alias text not null check (char_length(alias) between 1 and 40),
  updated_at timestamptz not null default now()
);
alter table public.admin_aliases enable row level security;
create policy "admin aliases admin only" on public.admin_aliases for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
