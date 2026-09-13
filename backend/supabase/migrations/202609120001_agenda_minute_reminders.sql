-- Love JT: exact Agenda reminder stages with one lightweight minutely worker.
-- Existing delivery history is preserved and normalized to minute offsets.

alter table public.agenda_reminder_deliveries
  add column if not exists minutes_before integer;

update public.agenda_reminder_deliveries
set minutes_before = days_before * 1440
where minutes_before is null;

alter table public.agenda_reminder_deliveries
  alter column minutes_before set not null,
  alter column days_before drop not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.agenda_reminder_deliveries'::regclass
      and conname = 'agenda_reminder_deliveries_minutes_before_check'
  ) then
    alter table public.agenda_reminder_deliveries
      add constraint agenda_reminder_deliveries_minutes_before_check
      check (minutes_before in (2880, 1440, 1200, 960, 420, 180, 30, 15, 0));
  end if;
end $$;

-- Consolidate only duplicate delivery records for the same logical stage.
-- This permits a stable stage-level unique key without resetting history.
with ranked_deliveries as (
  select
    id,
    row_number() over (
      partition by event_id, user_id, subscription_id, minutes_before
      order by sent_at, id
    ) as duplicate_number
  from public.agenda_reminder_deliveries
)
delete from public.agenda_reminder_deliveries delivery
using ranked_deliveries ranked
where delivery.id = ranked.id
  and ranked.duplicate_number > 1;

do $$
declare
  old_constraint record;
begin
  for old_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.agenda_reminder_deliveries'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) like '%days_before%'
      and pg_get_constraintdef(oid) like '%event_start_time%'
  loop
    execute format(
      'alter table public.agenda_reminder_deliveries drop constraint %I',
      old_constraint.conname
    );
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.agenda_reminder_deliveries'::regclass
      and conname = 'agenda_reminder_deliveries_stage_key'
  ) then
    alter table public.agenda_reminder_deliveries
      add constraint agenda_reminder_deliveries_stage_key
      unique (event_id, user_id, subscription_id, minutes_before);
  end if;
end $$;

create index if not exists events_start_time_idx
  on public.events (start_time);

do $$
declare
  reminder_job_id bigint;
  duplicate_job record;
begin
  select jobid into reminder_job_id
  from cron.job
  where jobname = 'love-jt-agenda-reminders'
  order by jobid
  limit 1;

  if reminder_job_id is null then
    for duplicate_job in
      select jobid
      from cron.job
      where position('invoke_agenda_reminders' in command) > 0
    loop
      perform cron.unschedule(duplicate_job.jobid);
    end loop;

    perform cron.schedule(
      'love-jt-agenda-reminders',
      '* * * * *',
      'select public.invoke_agenda_reminders();'
    );
  else
    perform cron.alter_job(
      reminder_job_id,
      schedule := '* * * * *',
      command := 'select public.invoke_agenda_reminders();',
      active := true
    );

    for duplicate_job in
      select jobid
      from cron.job
      where jobid <> reminder_job_id
        and position('invoke_agenda_reminders' in command) > 0
    loop
      perform cron.unschedule(duplicate_job.jobid);
    end loop;
  end if;
end $$;
