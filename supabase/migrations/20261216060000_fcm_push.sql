-- Android app alerts use Firebase Cloud Messaging tokens instead of Web Push.
alter table public.push_subscriptions add column kind text not null default 'web' check (kind in ('web', 'fcm'));
alter table public.push_subscriptions alter column p256dh drop not null;
alter table public.push_subscriptions alter column auth drop not null;
