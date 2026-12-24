-- Which app saved the device: 'admin' (COHA Workflow) or 'user'. Admin devices only ever get the fixed cryptic alerts.
alter table public.push_subscriptions add column edition text not null default 'user' check (edition in ('admin', 'user'));
