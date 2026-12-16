-- Marconi schema: profiles, friendships, messages, push subscriptions.
-- Every table has row-level security so users only see their own data.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text check (char_length(display_name) <= 40),
  created_at timestamptz not null default now()
);

create table public.friendships (
  requester uuid not null references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
-- Only one friendship row per pair, whichever direction.
create unique index friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

create table public.messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index messages_pair_time on public.messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at);
create index messages_unread on public.messages (recipient_id) where read_at is null;

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.messages enable row level security;
alter table public.push_subscriptions enable row level security;

-- Profiles: signed-in users can look people up by username; edit only your own.
create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles insert own" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Friendships: see your own; send requests as yourself; only the addressee accepts; either side can remove.
create policy "friendships read own" on public.friendships for select to authenticated
  using (auth.uid() in (requester, addressee));
create policy "friendships request" on public.friendships for insert to authenticated
  with check (requester = auth.uid() and status = 'pending');
create policy "friendships accept" on public.friendships for update to authenticated
  using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
create policy "friendships remove" on public.friendships for delete to authenticated
  using (auth.uid() in (requester, addressee));

-- Messages: read your conversations; only message accepted friends; recipient can only set read_at.
create policy "messages read own" on public.messages for select to authenticated
  using (auth.uid() in (sender_id, recipient_id));
create policy "messages send to friends" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.are_friends(sender_id, recipient_id));
create policy "messages mark read" on public.messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
revoke update on public.messages from authenticated, anon;
grant update (read_at) on public.messages to authenticated;

-- Push subscriptions: each user manages only their own devices.
create policy "push own" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Live updates for chat and friend requests.
alter publication supabase_realtime add table public.messages, public.friendships;

-- Private realtime channels "pair:<uuid>:<uuid>" carry call signaling.
-- Only the two people in the pair, and only if they are friends, can join or send.
create or replace function public.can_use_pair_topic(topic text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when topic ~ '^pair:[0-9a-f-]{36}:[0-9a-f-]{36}$' then
      auth.uid() in (split_part(topic, ':', 2)::uuid, split_part(topic, ':', 3)::uuid)
      and are_friends(split_part(topic, ':', 2)::uuid, split_part(topic, ':', 3)::uuid)
    else false
  end;
$$;

create policy "pair channel receive" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.can_use_pair_topic(realtime.topic()));
create policy "pair channel send" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension = 'broadcast' and public.can_use_pair_topic(realtime.topic()));
