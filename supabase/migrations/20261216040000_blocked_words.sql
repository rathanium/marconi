-- Admins (e.g. DAIMONION) and a list of words friends cannot type.
-- After setup, make yourself admin in the SQL editor:
--   insert into public.admins (user_id) select id from public.profiles where username = 'your_username';
create table public.admins (
  user_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.admins enable row level security;
-- No policies: only the database owner (SQL editor) can change admins.

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = uid);
$$;

create table public.blocked_words (
  word text primary key check (word ~ '^[a-z]{2,40}$'),
  created_at timestamptz not null default now()
);
alter table public.blocked_words enable row level security;
-- Only admins can see or edit the plain list; friends never see the words themselves.
create policy "blocked words admin" on public.blocked_words for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Friends' apps get salted hashes only, so they can block words while typing without learning them.
create or replace function public.blocked_word_hashes()
returns setof text language sql stable security definer set search_path = public, extensions as $$
  select encode(digest('marconi:' || word, 'sha256'), 'hex') from blocked_words;
$$;
grant execute on function public.blocked_word_hashes() to authenticated;

-- Same normalisation as the app: lower-case, undo common look-alikes (4→a, @→a, 0→o, 1→i, 3→e, 5/$→s),
-- split into words, and also join runs of single letters ("r a t h a n" → "rathan").
create or replace function public.text_tokens(t text)
returns text[] language plpgsql immutable as $$
declare
  norm text := translate(lower(coalesce(t, '')), '4@0135$', 'aaoiess');
  parts text[] := regexp_split_to_array(norm, '[^a-z]+');
  out text[] := '{}';
  run text := '';
  p text;
begin
  foreach p in array parts loop
    if p = '' then continue; end if;
    out := out || p;
    if length(p) = 1 then run := run || p;
    else
      if length(run) > 1 then out := out || run; end if;
      run := '';
    end if;
  end loop;
  if length(run) > 1 then out := out || run; end if;
  return out;
end $$;

create or replace function public.contains_blocked(t text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocked_words where word = any (public.text_tokens(t)));
$$;

create or replace function public.reject_blocked_words()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin(auth.uid()) then return new; end if;
  if tg_table_name = 'messages' and public.contains_blocked(new.body) then
    raise exception 'This message contains a word that is not allowed.' using errcode = 'P0001';
  end if;
  if tg_table_name = 'profiles' and (public.contains_blocked(new.username) or public.contains_blocked(new.display_name)) then
    raise exception 'This name contains a word that is not allowed.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger messages_blocked_words before insert on public.messages
  for each row execute function public.reject_blocked_words();
create trigger profiles_blocked_words before insert or update on public.profiles
  for each row execute function public.reject_blocked_words();
