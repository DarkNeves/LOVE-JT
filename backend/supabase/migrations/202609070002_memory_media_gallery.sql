alter table public.couple_posts
  add column if not exists memory_layout text not null default 'single';

alter table public.couple_posts
  drop constraint if exists couple_posts_memory_layout_check,
  add constraint couple_posts_memory_layout_check
    check (memory_layout in ('single', 'split', 'stacked', 'feature', 'hero-pair', 'balanced', 'grid', 'mosaic'));

create table if not exists public.couple_post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.couple_posts(id) on delete cascade,
  media_url text not null check (media_url ~ '^https://'),
  cloudinary_public_id text not null check (char_length(btrim(cloudinary_public_id)) > 0),
  display_order smallint not null check (display_order between 1 and 9),
  frame_position_x smallint not null default 50 check (frame_position_x between 0 and 100),
  frame_position_y smallint not null default 50 check (frame_position_y between 0 and 100),
  frame_zoom numeric(4, 2) not null default 1.00 check (frame_zoom between 1.00 and 3.00),
  created_at timestamptz not null default now(),
  constraint couple_post_media_post_order_key unique (post_id, display_order)
);

create index if not exists couple_post_media_post_order_idx
  on public.couple_post_media (post_id, display_order);

alter table public.couple_post_media enable row level security;

revoke all on table public.couple_post_media from public, anon, authenticated;
grant select, insert on table public.couple_post_media to authenticated;
grant select, insert, update, delete on table public.couple_post_media to service_role;

drop policy if exists couple_post_media_select_room_members
  on public.couple_post_media;

create policy couple_post_media_select_room_members
  on public.couple_post_media
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.couple_posts as post
      join public.room as couple_room
        on couple_room.room_id = post.room_id
      where post.id = couple_post_media.post_id
        and (
          couple_room.user_1 = auth.uid()::text
          or couple_room.user_2 = auth.uid()::text
        )
    )
  );

drop policy if exists couple_post_media_insert_author
  on public.couple_post_media;

create policy couple_post_media_insert_author
  on public.couple_post_media
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.couple_posts as post
      join public.room as couple_room
        on couple_room.room_id = post.room_id
      where post.id = couple_post_media.post_id
        and post.author_user_id = auth.uid()::text
        and (
          couple_room.user_1 = auth.uid()::text
          or couple_room.user_2 = auth.uid()::text
        )
    )
  );

create or replace function public.create_couple_post_with_media(
  p_room_id text,
  p_author_user_id text,
  p_caption text,
  p_media_url text,
  p_cloudinary_public_id text,
  p_display_aspect_ratio text,
  p_frame_position_x smallint,
  p_frame_position_y smallint,
  p_frame_zoom numeric,
  p_moment_date date,
  p_memory_layout text,
  p_additional_media jsonb default '[]'::jsonb
)
returns setof public.couple_posts
language plpgsql
as $$
declare
  created_post public.couple_posts;
begin
  if coalesce(auth.role(), '') <> 'service_role'
    and (auth.uid() is null or auth.uid()::text <> p_author_user_id) then
    raise exception 'Authenticated user does not match memory author' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.room
    where room_id = p_room_id
      and (user_1 = p_author_user_id or user_2 = p_author_user_id)
  ) then
    raise exception 'Memory author is not a member of this room' using errcode = '42501';
  end if;

  insert into public.couple_posts (
    room_id,
    author_user_id,
    caption,
    media_url,
    cloudinary_public_id,
    display_aspect_ratio,
    frame_position_x,
    frame_position_y,
    frame_zoom,
    moment_date,
    memory_layout
  ) values (
    p_room_id,
    p_author_user_id,
    p_caption,
    p_media_url,
    nullif(p_cloudinary_public_id, ''),
    p_display_aspect_ratio,
    p_frame_position_x,
    p_frame_position_y,
    p_frame_zoom,
    p_moment_date,
    p_memory_layout
  ) returning * into created_post;

  insert into public.couple_post_media (
    post_id,
    media_url,
    cloudinary_public_id,
    display_order,
    frame_position_x,
    frame_position_y,
    frame_zoom
  )
  select
    created_post.id,
    item.media_url,
    item.cloudinary_public_id,
    item.display_order,
    item.frame_position_x,
    item.frame_position_y,
    item.frame_zoom
  from jsonb_to_recordset(p_additional_media) as item(
    media_url text,
    cloudinary_public_id text,
    display_order smallint,
    frame_position_x smallint,
    frame_position_y smallint,
    frame_zoom numeric
  );

  return next created_post;
end;
$$;

revoke execute on function public.create_couple_post_with_media(
  text, text, text, text, text, text, smallint, smallint, numeric, date, text, jsonb
) from public, anon;

grant execute on function public.create_couple_post_with_media(
  text, text, text, text, text, text, smallint, smallint, numeric, date, text, jsonb
) to authenticated, service_role;
