-- Group chats and conference calls.
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table public.group_messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index group_messages_time on public.group_messages (group_id, created_at);

create or replace function public.is_member(g uuid, uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = uid);
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;

create policy "groups read members" on public.groups for select to authenticated using (public.is_member(id) or created_by = auth.uid());
create policy "groups create" on public.groups for insert to authenticated with check (created_by = auth.uid());
create policy "groups rename by creator" on public.groups for update to authenticated using (created_by = auth.uid());
create policy "groups delete by creator" on public.groups for delete to authenticated using (created_by = auth.uid());

create policy "members read" on public.group_members for select to authenticated using (public.is_member(group_id));
-- The creator adds people, and only their own friends (or themselves).
create policy "members add" on public.group_members for insert to authenticated with check (
  exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid())
  and (user_id = auth.uid() or public.are_friends(auth.uid(), user_id))
);
-- Leave yourself, or the creator removes someone.
create policy "members remove" on public.group_members for delete to authenticated using (
  user_id = auth.uid() or exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid())
);

create policy "group messages read" on public.group_messages for select to authenticated using (public.is_member(group_id));
create policy "group messages send" on public.group_messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_member(group_id));

create trigger group_messages_blocked_words before insert on public.group_messages
  for each row execute function public.reject_blocked_words();
-- Let the blocked-words trigger handle this table like direct messages.
create or replace function public.reject_blocked_words()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin(auth.uid()) then return new; end if;
  if tg_table_name in ('messages', 'group_messages') and public.contains_blocked(new.body) then
    raise exception 'This message contains a word that is not allowed.' using errcode = 'P0001';
  end if;
  if tg_table_name = 'profiles' and (public.contains_blocked(new.username) or public.contains_blocked(new.display_name)) then
    raise exception 'This name contains a word that is not allowed.' using errcode = 'P0001';
  end if;
  return new;
end $$;

alter publication supabase_realtime add table public.group_messages, public.group_members;

-- Conference signaling on private channel "group:<uuid>", members only.
create or replace function public.can_use_group_topic(topic text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when topic ~ '^group:[0-9a-f-]{36}$'
    then public.is_member(split_part(topic, ':', 2)::uuid) else false end;
$$;
create policy "group channel receive" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.can_use_group_topic(realtime.topic()));
create policy "group channel send" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension = 'broadcast' and public.can_use_group_topic(realtime.topic()));

-- Which of my friends is an admin (their 1:1 calls are earpiece-only).
create or replace function public.admin_friend_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select a.user_id from admins a where a.user_id = auth.uid() or public.are_friends(a.user_id, auth.uid());
$$;
grant execute on function public.admin_friend_ids() to authenticated;
