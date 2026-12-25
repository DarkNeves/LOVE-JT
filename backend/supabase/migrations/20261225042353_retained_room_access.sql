-- An explicitly retained room remains usable by its sole member.
-- Ordinary invitations and temporary rooms keep their existing lifecycle.
alter table public.room
  add column invite_closed boolean not null default false,
  add column single_member_access boolean not null default false,
  add constraint room_single_member_access_check
    check (not single_member_access or (
      invite_closed and filled is true and (user_1 is null) <> (user_2 is null)
    ));

drop policy if exists room_insert_creator on public.room;
create policy room_insert_creator
  on public.room for insert to authenticated
  with check (
    user_1 = auth.uid()::text
    and user_2 is null
    and not invite_closed
    and not single_member_access
    and not public.current_user_has_room()
  );

create or replace function public.can_access_or_join_room(p_room_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.room as candidate_room
      where candidate_room.room_id = p_room_id
        and (
          candidate_room.user_1 = auth.uid()::text
          or candidate_room.user_2 = auth.uid()::text
          or (
            not candidate_room.invite_closed
            and (candidate_room.user_1 is null or candidate_room.user_2 is null)
          )
        )
    );
$$;

-- Pairing cannot be expressed safely as a normal UPDATE policy because the
-- caller is intentionally not a member until the update succeeds.
create or replace function public.join_couple_room(p_room_id text)
returns public.room
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id text := auth.uid()::text;
  target_room public.room;
  actor_anniversary date;
  other_room_count integer;
begin
  if actor_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;

  select * into target_room
  from public.room
  where room_id = p_room_id
  for update;

  if target_room.room_id is null or target_room.invite_closed then
    raise exception 'Room not found' using errcode = 'P0002';
  end if;

  if target_room.user_1 = actor_id or target_room.user_2 = actor_id then
    raise exception 'User already in this room' using errcode = '23505';
  end if;

  select count(*) into other_room_count
  from public.room as existing_room
  where existing_room.room_id <> p_room_id
    and (existing_room.user_1 = actor_id or existing_room.user_2 = actor_id);

  if other_room_count > 1 or exists (
    select 1
    from public.room as existing_room
    where existing_room.room_id <> p_room_id
      and (
        (existing_room.user_1 = actor_id and (existing_room.user_2 is not null or existing_room.single_member_access))
        or (existing_room.user_2 = actor_id and (existing_room.user_1 is not null or existing_room.single_member_access))
      )
  ) then
    raise exception 'User already belongs to a paired room' using errcode = '23505';
  end if;

  if target_room.user_1 is not null and target_room.user_2 is not null then
    raise exception 'Room is already full' using errcode = '23505';
  end if;

  if target_room.relationship_start_date is null then
    select anniversary_date::date into actor_anniversary
    from public.users
    where user_id = actor_id;
  end if;

  update public.room
  set user_1 = case when target_room.user_1 is null then actor_id else target_room.user_1 end,
      user_2 = case when target_room.user_1 is not null then actor_id else target_room.user_2 end,
      filled = case
        when target_room.user_1 is null then target_room.user_2 is not null
        else target_room.user_1 is not null
      end,
      relationship_start_date = coalesce(target_room.relationship_start_date, actor_anniversary)
  where room_id = p_room_id
  returning * into target_room;

  return target_room;
end;
$$;

create or replace function public.leave_couple_room(p_room_id text)
returns public.room
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id text := auth.uid()::text;
  target_room public.room;
begin
  if actor_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;

  select * into target_room
  from public.room
  where room_id = p_room_id
  for update;

  if target_room.room_id is null then
    raise exception 'Room not found' using errcode = 'P0002';
  end if;

  if target_room.single_member_access then
    raise exception 'This room cannot be left through self-service' using errcode = '42501';
  end if;

  if target_room.user_1 = actor_id then
    update public.room
    set user_1 = null, filled = true
    where room_id = p_room_id
    returning * into target_room;
  elsif target_room.user_2 = actor_id then
    update public.room
    set user_2 = null, filled = true
    where room_id = p_room_id
    returning * into target_room;
  else
    raise exception 'User is not a member of this room' using errcode = '42501';
  end if;

  return target_room;
end;
$$;
