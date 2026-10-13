-- One canonical Agenda event per completed goal, committed with the goal's status.
begin;
alter table public.events add column monthly_goal_id uuid
  references public.couple_monthly_goals(id) on delete cascade;
create unique index events_monthly_goal_unique_idx on public.events(monthly_goal_id)
  where monthly_goal_id is not null;

-- Table-level legacy INSERT/DELETE grants remain valid for manual events.
-- Linked events are server-managed and cannot be forged/moved/deleted by clients.
create function public.guard_monthly_goal_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if (tg_op <> 'DELETE' and new.monthly_goal_id is not null)
      or (tg_op <> 'INSERT' and old.monthly_goal_id is not null) then
      raise exception 'Goal completion events are managed by the goal' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;
revoke all on function public.guard_monthly_goal_event() from public, anon, authenticated;
create trigger events_guard_monthly_goal before insert or update or delete on public.events
  for each row execute function public.guard_monthly_goal_event();

create function public.sync_monthly_goal_agenda(p_goal public.couple_monthly_goals) returns void
language plpgsql security definer set search_path = '' as $$
declare
  zone text;
  member_1 text;
  member_2 text;
  starts timestamptz;
  ends timestamptz;
begin
  if p_goal.completed_at is null then
    delete from public.events where monthly_goal_id = p_goal.id;
    return;
  end if;
  select r.user_1, r.user_2, coalesce(u.timezone, 'UTC') into member_1, member_2, zone
    from public.room r left join public.users u on u.user_id = r.user_1 where r.room_id = p_goal.room_id;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = zone) then zone := 'UTC'; end if;
  -- completion_date is the existing, validated civil day of the achievement.
  starts := p_goal.completion_date::timestamp at time zone zone;
  ends := (p_goal.completion_date + 1)::timestamp at time zone zone;
  insert into public.events(room_id, user_1, user_2, scope, owner_user_id, title,
    start_time, start_timezone, end_time, end_timezone, all_day, category_id, status, recurrence, monthly_goal_id)
  values(p_goal.room_id, member_1, member_2, 'couple', null, 'Meta concluída: ' || p_goal.chosen_option,
    starts, zone, ends, zone, true, 'goals', 'completed', null, p_goal.id)
  on conflict (monthly_goal_id) where monthly_goal_id is not null do update set
    title = excluded.title, start_time = excluded.start_time, start_timezone = excluded.start_timezone,
    end_time = excluded.end_time, end_timezone = excluded.end_timezone,
    all_day = true, category_id = 'goals', status = 'completed', recurrence = null
  where (events.title, events.start_time, events.start_timezone, events.end_time, events.end_timezone, events.status)
    is distinct from (excluded.title, excluded.start_time, excluded.start_timezone, excluded.end_time, excluded.end_timezone, excluded.status);
end; $$;
revoke all on function public.sync_monthly_goal_agenda(public.couple_monthly_goals) from public, anon, authenticated;

create function public.monthly_goal_agenda_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.sync_monthly_goal_agenda(new);
  return new;
end; $$;
revoke all on function public.monthly_goal_agenda_trigger() from public, anon, authenticated;
create trigger couple_monthly_goals_sync_agenda after insert or update of completed_at, completion_date, chosen_option
  on public.couple_monthly_goals for each row execute function public.monthly_goal_agenda_trigger();
-- Existing achievements get the same linkage, without rewriting goal/photo data.
do $$ declare goal public.couple_monthly_goals; begin
  for goal in select * from public.couple_monthly_goals where completed_at is not null loop
    perform public.sync_monthly_goal_agenda(goal);
  end loop;
end; $$;
commit;
