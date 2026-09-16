-- Love JT: secure the original application tables with couple-scoped RLS.
-- This migration preserves authenticated backend access, keeps invite-based
-- room pairing behind validated RPCs, and makes OAuth refresh tokens
-- service-role-only.

-- Membership checks run as the function owner so policies can safely inspect
-- public.room without recursively invoking the room policy itself.
create or replace function public.is_room_member(p_room_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.room as member_room
      where member_room.room_id = p_room_id
        and (
          member_room.user_1 = auth.uid()::text
          or member_room.user_2 = auth.uid()::text
        )
    );
$$;

create or replace function public.is_self_or_room_partner(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and (
      p_user_id = auth.uid()::text
      or exists (
        select 1
        from public.room as shared_room
        where (
          shared_room.user_1 = auth.uid()::text
          and shared_room.user_2 = p_user_id
        ) or (
          shared_room.user_2 = auth.uid()::text
          and shared_room.user_1 = p_user_id
        )
      )
    );
$$;

create or replace function public.current_user_has_room()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.room as existing_room
      where existing_room.user_1 = auth.uid()::text
        or existing_room.user_2 = auth.uid()::text
    );
$$;

revoke all on function public.is_room_member(text) from public, anon;
revoke all on function public.is_self_or_room_partner(text) from public, anon;
revoke all on function public.current_user_has_room() from public, anon;
grant execute on function public.is_room_member(text) to authenticated, service_role;
grant execute on function public.is_self_or_room_partner(text) to authenticated, service_role;
grant execute on function public.current_user_has_room() to authenticated, service_role;

-- An authenticated user may check an exact invite code when the room still has
-- a free member slot. Filled rooms remain invisible to non-members.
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
          or candidate_room.user_1 is null
          or candidate_room.user_2 is null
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

  if target_room.room_id is null then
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
        (existing_room.user_1 = actor_id and existing_room.user_2 is not null)
        or (existing_room.user_2 = actor_id and existing_room.user_1 is not null)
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

revoke all on function public.can_access_or_join_room(text) from public, anon;
revoke all on function public.join_couple_room(text) from public, anon;
revoke all on function public.leave_couple_room(text) from public, anon;
grant execute on function public.can_access_or_join_room(text) to authenticated, service_role;
grant execute on function public.join_couple_room(text) to authenticated, service_role;
grant execute on function public.leave_couple_room(text) to authenticated, service_role;

-- These tables had RLS disabled and the repository defines no prior policies
-- for them. Remove any dashboard-created/dormant policies so enabling RLS
-- cannot accidentally reactivate broader access than the explicit policies
-- below.
do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'playback_commands',
        'users',
        'chat',
        'entries',
        'library',
        'access_tokens',
        'events',
        'room_spotify_tracks',
        'spotify_tracks',
        'room_youtube_videos',
        'couple_posts',
        'couple_notes',
        'youtube_videos',
        'couple_post_delete_requests',
        'room',
        'couple_post_interactions'
      ]::text[])
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      existing_policy.policyname,
      existing_policy.tablename
    );
  end loop;
end;
$$;

alter table public.playback_commands enable row level security;
alter table public.users enable row level security;
alter table public.chat enable row level security;
alter table public.entries enable row level security;
alter table public.library enable row level security;
alter table public.access_tokens enable row level security;
alter table public.events enable row level security;
alter table public.room_spotify_tracks enable row level security;
alter table public.spotify_tracks enable row level security;
alter table public.room_youtube_videos enable row level security;
alter table public.couple_posts enable row level security;
alter table public.couple_notes enable row level security;
alter table public.youtube_videos enable row level security;
alter table public.couple_post_delete_requests enable row level security;
alter table public.room enable row level security;
alter table public.couple_post_interactions enable row level security;

-- No listed table has a public/anonymous data flow.
revoke all on table public.playback_commands from anon;
revoke all on table public.users from anon;
revoke all on table public.chat from anon;
revoke all on table public.entries from anon;
revoke all on table public.library from anon;
revoke all on table public.access_tokens from anon;
revoke all on table public.events from anon;
revoke all on table public.room_spotify_tracks from anon;
revoke all on table public.spotify_tracks from anon;
revoke all on table public.room_youtube_videos from anon;
revoke all on table public.couple_posts from anon;
revoke all on table public.couple_notes from anon;
revoke all on table public.youtube_videos from anon;
revoke all on table public.couple_post_delete_requests from anon;
revoke all on table public.room from anon;
revoke all on table public.couple_post_interactions from anon;

-- access_tokens intentionally has no anon/authenticated policies or grants.
-- The service role bypasses RLS and is the only application role allowed to
-- touch refresh_token.
revoke all on table public.access_tokens from authenticated;
grant select, insert, update, delete on table public.access_tokens to service_role;

-- Membership columns may only change through the validated pairing RPCs.
revoke update on table public.room from authenticated;
grant update (relationship_start_date, playback_state) on table public.room to authenticated;
-- Room deletion is limited to the backend's validated temporary-room cleanup.
-- The service role bypasses RLS; authenticated PostgREST clients cannot delete.
revoke delete on table public.room from authenticated;

-- Identity/link columns on deletion-workflow rows are immutable after insert.
-- Interaction upserts retain their existing table-level UPDATE grant; their
-- policy still pins user_id to auth.uid() and the post to the caller's room.
revoke update on table public.couple_post_delete_requests from authenticated;
grant update (status, responded_by, responded_at) on table public.couple_post_delete_requests to authenticated;

-- users: self-service profile writes; the partner may be read for shared UI.
drop policy if exists users_select_self_or_partner on public.users;
create policy users_select_self_or_partner
  on public.users for select to authenticated
  using (public.is_self_or_room_partner(user_id));

drop policy if exists users_insert_self on public.users;
create policy users_insert_self
  on public.users for insert to authenticated
  with check (user_id = auth.uid()::text);

drop policy if exists users_update_self on public.users;
create policy users_update_self
  on public.users for update to authenticated
  using (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- room: normal access is member-only. Pairing and leaving use the RPCs above.
drop policy if exists room_select_members on public.room;
create policy room_select_members
  on public.room for select to authenticated
  using (public.is_room_member(room_id));

drop policy if exists room_insert_creator on public.room;
create policy room_insert_creator
  on public.room for insert to authenticated
  with check (
    user_1 = auth.uid()::text
    and user_2 is null
    and not public.current_user_has_room()
  );

drop policy if exists room_update_members on public.room;
create policy room_update_members
  on public.room for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

drop policy if exists room_delete_members on public.room;

-- Direct room-owned resources.
drop policy if exists playback_commands_select_members on public.playback_commands;
create policy playback_commands_select_members
  on public.playback_commands for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists playback_commands_insert_members on public.playback_commands;
create policy playback_commands_insert_members
  on public.playback_commands for insert to authenticated
  with check (
    public.is_room_member(room_id)
    and (requested_by_user_id is null or requested_by_user_id = auth.uid()::text)
  );
drop policy if exists playback_commands_delete_members on public.playback_commands;
create policy playback_commands_delete_members
  on public.playback_commands for delete to authenticated
  using (public.is_room_member(room_id));

drop policy if exists chat_select_members on public.chat;
create policy chat_select_members
  on public.chat for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists chat_insert_sender on public.chat;
create policy chat_insert_sender
  on public.chat for insert to authenticated
  with check (public.is_room_member(room_id) and sender_id = auth.uid()::text);
drop policy if exists chat_update_sender on public.chat;
create policy chat_update_sender
  on public.chat for update to authenticated
  using (public.is_room_member(room_id) and sender_id = auth.uid()::text)
  with check (public.is_room_member(room_id) and sender_id = auth.uid()::text);
drop policy if exists chat_delete_sender on public.chat;
create policy chat_delete_sender
  on public.chat for delete to authenticated
  using (public.is_room_member(room_id) and sender_id = auth.uid()::text);

drop policy if exists events_select_members on public.events;
create policy events_select_members
  on public.events for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists events_insert_members on public.events;
create policy events_insert_members
  on public.events for insert to authenticated
  with check (
    public.is_room_member(room_id)
    and exists (
      select 1
      from public.room as event_room
      where event_room.room_id = events.room_id
        and event_room.user_1 is not distinct from events.user_1
        and event_room.user_2 is not distinct from events.user_2
    )
  );
drop policy if exists events_delete_members on public.events;
create policy events_delete_members
  on public.events for delete to authenticated
  using (public.is_room_member(room_id));

drop policy if exists room_spotify_tracks_select_members on public.room_spotify_tracks;
create policy room_spotify_tracks_select_members
  on public.room_spotify_tracks for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists room_spotify_tracks_insert_members on public.room_spotify_tracks;
create policy room_spotify_tracks_insert_members
  on public.room_spotify_tracks for insert to authenticated
  with check (public.is_room_member(room_id) and added_by_user_id = auth.uid()::text);
drop policy if exists room_spotify_tracks_update_members on public.room_spotify_tracks;
create policy room_spotify_tracks_update_members
  on public.room_spotify_tracks for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));
drop policy if exists room_spotify_tracks_delete_members on public.room_spotify_tracks;
create policy room_spotify_tracks_delete_members
  on public.room_spotify_tracks for delete to authenticated
  using (public.is_room_member(room_id));

drop policy if exists room_youtube_videos_select_members on public.room_youtube_videos;
create policy room_youtube_videos_select_members
  on public.room_youtube_videos for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists room_youtube_videos_insert_members on public.room_youtube_videos;
create policy room_youtube_videos_insert_members
  on public.room_youtube_videos for insert to authenticated
  with check (public.is_room_member(room_id) and added_by_user_id = auth.uid()::text);
drop policy if exists room_youtube_videos_update_members on public.room_youtube_videos;
create policy room_youtube_videos_update_members
  on public.room_youtube_videos for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));
drop policy if exists room_youtube_videos_delete_members on public.room_youtube_videos;
create policy room_youtube_videos_delete_members
  on public.room_youtube_videos for delete to authenticated
  using (public.is_room_member(room_id));

drop policy if exists couple_posts_select_members on public.couple_posts;
create policy couple_posts_select_members
  on public.couple_posts for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists couple_posts_insert_author on public.couple_posts;
create policy couple_posts_insert_author
  on public.couple_posts for insert to authenticated
  with check (public.is_room_member(room_id) and author_user_id = auth.uid()::text);
drop policy if exists couple_posts_delete_members on public.couple_posts;
create policy couple_posts_delete_members
  on public.couple_posts for delete to authenticated
  using (
    public.is_room_member(room_id)
    and exists (
      select 1
      from public.couple_post_delete_requests as approved_request
      where approved_request.post_id = couple_posts.id
        and approved_request.room_id = couple_posts.room_id
        and approved_request.status = 'approved'
        and approved_request.responded_by = auth.uid()::text
        and approved_request.requested_by <> auth.uid()::text
    )
  );

drop policy if exists couple_notes_select_members on public.couple_notes;
create policy couple_notes_select_members
  on public.couple_notes for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists couple_notes_insert_members on public.couple_notes;
create policy couple_notes_insert_members
  on public.couple_notes for insert to authenticated
  with check (public.is_room_member(room_id) and author_user_id = auth.uid()::text);
drop policy if exists couple_notes_update_members on public.couple_notes;
create policy couple_notes_update_members
  on public.couple_notes for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id) and author_user_id = auth.uid()::text);
-- Legacy per-user media selections remain visible to the user's current
-- partner, while only the owning user may mutate them.
drop policy if exists spotify_tracks_select_self_or_partner on public.spotify_tracks;
create policy spotify_tracks_select_self_or_partner
  on public.spotify_tracks for select to authenticated
  using (public.is_self_or_room_partner(user_id));
drop policy if exists spotify_tracks_insert_self on public.spotify_tracks;
create policy spotify_tracks_insert_self
  on public.spotify_tracks for insert to authenticated
  with check (user_id = auth.uid()::text);
drop policy if exists spotify_tracks_update_self on public.spotify_tracks;
create policy spotify_tracks_update_self
  on public.spotify_tracks for update to authenticated
  using (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);
drop policy if exists spotify_tracks_delete_self on public.spotify_tracks;
create policy spotify_tracks_delete_self
  on public.spotify_tracks for delete to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists youtube_videos_select_self_or_partner on public.youtube_videos;
create policy youtube_videos_select_self_or_partner
  on public.youtube_videos for select to authenticated
  using (public.is_self_or_room_partner(user_id));
drop policy if exists youtube_videos_insert_self on public.youtube_videos;
create policy youtube_videos_insert_self
  on public.youtube_videos for insert to authenticated
  with check (user_id = auth.uid()::text);
drop policy if exists youtube_videos_update_self on public.youtube_videos;
create policy youtube_videos_update_self
  on public.youtube_videos for update to authenticated
  using (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);
drop policy if exists youtube_videos_delete_self on public.youtube_videos;
create policy youtube_videos_delete_self
  on public.youtube_videos for delete to authenticated
  using (user_id = auth.uid()::text);

-- library.couple_id is the room identifier; entries inherit the same scope
-- through their parent library row.
drop policy if exists library_select_members on public.library;
create policy library_select_members
  on public.library for select to authenticated
  using (public.is_room_member(couple_id));
drop policy if exists library_insert_members on public.library;
create policy library_insert_members
  on public.library for insert to authenticated
  with check (public.is_room_member(couple_id));
drop policy if exists library_update_members on public.library;
create policy library_update_members
  on public.library for update to authenticated
  using (public.is_room_member(couple_id))
  with check (public.is_room_member(couple_id));
drop policy if exists library_delete_members on public.library;
create policy library_delete_members
  on public.library for delete to authenticated
  using (public.is_room_member(couple_id));

drop policy if exists entries_select_members on public.entries;
create policy entries_select_members
  on public.entries for select to authenticated
  using (exists (
    select 1
    from public.library as parent_library
    where parent_library.id::text = entries.book_id
      and public.is_room_member(parent_library.couple_id)
  ));
drop policy if exists entries_insert_members on public.entries;
create policy entries_insert_members
  on public.entries for insert to authenticated
  with check (exists (
    select 1
    from public.library as parent_library
    where parent_library.id::text = entries.book_id
      and public.is_room_member(parent_library.couple_id)
  ));
drop policy if exists entries_update_members on public.entries;
create policy entries_update_members
  on public.entries for update to authenticated
  using (exists (
    select 1
    from public.library as parent_library
    where parent_library.id::text = entries.book_id
      and public.is_room_member(parent_library.couple_id)
  ))
  with check (exists (
    select 1
    from public.library as parent_library
    where parent_library.id::text = entries.book_id
      and public.is_room_member(parent_library.couple_id)
  ));
drop policy if exists entries_delete_members on public.entries;
create policy entries_delete_members
  on public.entries for delete to authenticated
  using (exists (
    select 1
    from public.library as parent_library
    where parent_library.id::text = entries.book_id
      and public.is_room_member(parent_library.couple_id)
  ));

-- Post interaction rows are visible to the couple; each user owns only their
-- own like/favorite row.
drop policy if exists couple_post_interactions_select_members on public.couple_post_interactions;
create policy couple_post_interactions_select_members
  on public.couple_post_interactions for select to authenticated
  using (exists (
    select 1
    from public.couple_posts as parent_post
    where parent_post.id = couple_post_interactions.post_id
      and public.is_room_member(parent_post.room_id)
  ));
drop policy if exists couple_post_interactions_insert_self on public.couple_post_interactions;
create policy couple_post_interactions_insert_self
  on public.couple_post_interactions for insert to authenticated
  with check (
    user_id = auth.uid()::text
    and exists (
      select 1
      from public.couple_posts as parent_post
      where parent_post.id = couple_post_interactions.post_id
        and public.is_room_member(parent_post.room_id)
    )
  );
drop policy if exists couple_post_interactions_update_self on public.couple_post_interactions;
create policy couple_post_interactions_update_self
  on public.couple_post_interactions for update to authenticated
  using (
    user_id = auth.uid()::text
    and exists (
      select 1
      from public.couple_posts as parent_post
      where parent_post.id = couple_post_interactions.post_id
        and public.is_room_member(parent_post.room_id)
    )
  )
  with check (
    user_id = auth.uid()::text
    and exists (
      select 1
      from public.couple_posts as parent_post
      where parent_post.id = couple_post_interactions.post_id
        and public.is_room_member(parent_post.room_id)
    )
  );
-- A member may request deletion; only the other member may respond. Immutable
-- link columns plus the post/room match prevent request reassignment.
drop policy if exists couple_post_delete_requests_select_members on public.couple_post_delete_requests;
create policy couple_post_delete_requests_select_members
  on public.couple_post_delete_requests for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists couple_post_delete_requests_insert_requester on public.couple_post_delete_requests;
create policy couple_post_delete_requests_insert_requester
  on public.couple_post_delete_requests for insert to authenticated
  with check (
    requested_by = auth.uid()::text
    and status = 'pending'
    and responded_by is null
    and responded_at is null
    and public.is_room_member(room_id)
    and exists (
      select 1
      from public.couple_posts as requested_post
      where requested_post.id = couple_post_delete_requests.post_id
        and requested_post.room_id = couple_post_delete_requests.room_id
    )
  );
drop policy if exists couple_post_delete_requests_update_responder on public.couple_post_delete_requests;
create policy couple_post_delete_requests_update_responder
  on public.couple_post_delete_requests for update to authenticated
  using (
    requested_by <> auth.uid()::text
    and public.is_room_member(room_id)
  )
  with check (
    requested_by <> auth.uid()::text
    and public.is_room_member(room_id)
    and (
      responded_by = auth.uid()::text
      or (status = 'pending' and responded_by is null and responded_at is null)
    )
  );
