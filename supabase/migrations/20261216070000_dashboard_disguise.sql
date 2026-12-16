alter table public.user_settings drop constraint if exists user_settings_disguise_check;
alter table public.user_settings add constraint user_settings_disguise_check check (disguise in ('calculator', 'assistant', 'dashboard'));
