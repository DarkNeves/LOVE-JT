-- Love JT Stage 1: additive canonical Agenda event fields.
-- Existing rows remain couple/scheduled/timed/general events through defaults.

alter table public.events
  add column if not exists scope text not null default 'couple',
  add column if not exists owner_user_id text,
  add column if not exists all_day boolean not null default false,
  add column if not exists category_id text not null default 'general',
  add column if not exists status text not null default 'scheduled',
  add column if not exists recurrence jsonb;

-- A canonical event may omit its end. Existing end values are unchanged.
alter table public.events
  alter column end_time drop not null,
  alter column end_timezone drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_owner_user_id_fkey'
  ) then
    alter table public.events
      add constraint events_owner_user_id_fkey
      foreign key (owner_user_id) references public.users(user_id) on delete cascade
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_scope_check'
  ) then
    alter table public.events
      add constraint events_scope_check
      check (scope in ('personal', 'couple')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_scope_owner_check'
  ) then
    alter table public.events
      add constraint events_scope_owner_check
      check (
        (scope = 'personal' and owner_user_id is not null)
        or (scope = 'couple' and owner_user_id is null)
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_status_check'
  ) then
    alter table public.events
      add constraint events_status_check
      check (status in ('pending', 'scheduled', 'confirmed', 'completed', 'cancelled'))
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_category_id_check'
  ) then
    alter table public.events
      add constraint events_category_id_check
      check (category_id ~ '^[a-z0-9][a-z0-9_-]{0,49}$') not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_end_after_start_check'
  ) then
    alter table public.events
      add constraint events_end_after_start_check
      check (end_time is null or end_time > start_time) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_end_timezone_check'
  ) then
    alter table public.events
      add constraint events_end_timezone_check
      check (
        (end_time is null and end_timezone is null)
        or (end_time is not null and end_timezone is not null)
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_recurrence_check'
  ) then
    alter table public.events
      add constraint events_recurrence_check
      check (
        recurrence is null
        or (
          jsonb_typeof(recurrence) = 'object'
          and recurrence ->> 'frequency' in (
            'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom'
          )
        )
      ) not valid;
  end if;
end $$;

create index if not exists events_room_scope_owner_start_idx
  on public.events (room_id, scope, owner_user_id, start_time);

-- Room, legacy membership, scope, and ownership columns are immutable during
-- authenticated event edits. Calendar mutations use the request user's JWT,
-- not service_role, so scope/owner transitions cannot be distinguished from a
-- direct client takeover. Initial scope/ownership remains protected on INSERT
-- by events_insert_members; normal event fields remain editable below.
revoke update on table public.events from public, anon, authenticated;
revoke update (room_id, user_1, user_2, scope, owner_user_id)
  on table public.events from public, anon, authenticated;
grant update (
  title,
  start_time,
  start_timezone,
  end_time,
  end_timezone,
  all_day,
  category_id,
  status,
  recurrence
) on table public.events to authenticated;

-- Keep room membership as the outer authorization boundary. Personal rows are
-- additionally visible/mutable only to their server-derived owner.
drop policy if exists events_select_members on public.events;
create policy events_select_members
  on public.events for select to authenticated
  using (
    public.is_room_member(room_id)
    and (scope = 'couple' or owner_user_id = auth.uid()::text)
  );

drop policy if exists events_insert_members on public.events;
create policy events_insert_members
  on public.events for insert to authenticated
  with check (
    public.is_room_member(room_id)
    and (
      (scope = 'couple' and owner_user_id is null)
      or (scope = 'personal' and owner_user_id = auth.uid()::text)
    )
    and exists (
      select 1
      from public.room as event_room
      where event_room.room_id = events.room_id
        and event_room.user_1 is not distinct from events.user_1
        and event_room.user_2 is not distinct from events.user_2
    )
  );

drop policy if exists events_update_members on public.events;
create policy events_update_members
  on public.events for update to authenticated
  using (
    public.is_room_member(room_id)
    and (scope = 'couple' or owner_user_id = auth.uid()::text)
  )
  with check (
    public.is_room_member(room_id)
    and (
      (scope = 'couple' and owner_user_id is null)
      or (scope = 'personal' and owner_user_id = auth.uid()::text)
    )
  );

drop policy if exists events_delete_members on public.events;
create policy events_delete_members
  on public.events for delete to authenticated
  using (
    public.is_room_member(room_id)
    and (scope = 'couple' or owner_user_id = auth.uid()::text)
  );
