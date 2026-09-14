alter table public.couple_posts
  add column if not exists card_color text null;

alter table public.couple_posts
  drop constraint if exists couple_posts_card_color_check,
  add constraint couple_posts_card_color_check
    check (card_color is null or card_color ~ '^#[0-9A-Fa-f]{6}$');

drop function if exists public.create_couple_post_with_media(
  text, text, text, text, text, text, smallint, smallint, numeric, date, text, jsonb
);

create function public.create_couple_post_with_media(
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
  p_additional_media jsonb default '[]'::jsonb,
  p_card_color text default null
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
    memory_layout,
    card_color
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
    p_memory_layout,
    p_card_color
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
  text, text, text, text, text, text, smallint, smallint, numeric, date, text, jsonb, text
) from public, anon;

grant execute on function public.create_couple_post_with_media(
  text, text, text, text, text, text, smallint, smallint, numeric, date, text, jsonb, text
) to authenticated, service_role;
