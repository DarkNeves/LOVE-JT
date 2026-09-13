-- Love JT: authenticate the Agenda pg_net worker without using gateway auth headers.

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
      'x-cron-secret', cron_secret,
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
