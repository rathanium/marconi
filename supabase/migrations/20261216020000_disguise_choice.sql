-- Which disguise discreet mode uses, so push alerts match it.
alter table public.user_settings
  add column disguise text not null default 'calculator' check (disguise in ('calculator', 'assistant'));
