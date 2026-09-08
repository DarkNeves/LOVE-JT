-- Love JT: secure PWA Web Push subscriptions and Agenda reminder delivery deduplication.
-- Apply manually, then deploy/configure the agenda-reminders Edge Function and pg_cron job.

create extension if not exists pgcrypto;
create extension if not exists supabase_vault with schema vault;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.user_web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(user_id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2048),
  p256dh text not null check (char_length(p256dh) between 20 and 512),
  auth text not null check (char_length(auth) between 5 and 256),
  expiration_time timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_web_push_subscriptions_user_idx
  on public.user_web_push_subscriptions (user_id);

create table if not exists public.agenda_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  user_id text not null references public.users(user_id) on delete cascade,
  subscription_id uuid not null references public.user_web_push_subscriptions(id) on delete cascade,
  days_before smallint not null check (days_before in (1, 2)),
  event_start_time timestamptz not null,
  sent_at timestamptz not null default now(),
  unique (event_id, user_id, subscription_id, days_before, event_start_time)
);

create index if not exists agenda_reminder_deliveries_sent_idx
  on public.agenda_reminder_deliveries (sent_at);

alter table public.user_web_push_subscriptions enable row level security;
alter table public.agenda_reminder_deliveries enable row level security;

revoke all on table public.user_web_push_subscriptions from anon, authenticated;
revoke all on table public.agenda_reminder_deliveries from anon, authenticated;
grant select, insert, update, delete on table public.user_web_push_subscriptions to service_role;
grant select, insert, update, delete on table public.agenda_reminder_deliveries to service_role;

create or replace function public.invoke_agenda_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  function_url text;
  cron_secret text;
  request_id bigint;
begin
  select decrypted_secret into function_url
  from vault.decrypted_secrets
  where name = 'agenda_reminder_function_url'
  limit 1;

  select decrypted_secret into cron_secret
  from vault.decrypted_secrets
  where name = 'agenda_reminder_cron_secret'
  limit 1;

  if function_url is null or cron_secret is null then
    raise exception 'Agenda reminder Vault secrets are not configured';
  end if;

  select net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || cron_secret,
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  ) into request_id;

  return request_id;
end;
$$;

revoke all on function public.invoke_agenda_reminders() from public, anon, authenticated;
grant execute on function public.invoke_agenda_reminders() to service_role;
