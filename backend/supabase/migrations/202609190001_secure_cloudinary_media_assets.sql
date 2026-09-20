-- Server-owned Cloudinary asset registry. Client-provided Cloudinary identifiers
-- are never sufficient to attach or delete media.
create extension if not exists pgcrypto;

create table if not exists public.cloudinary_media_assets (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete cascade,
  uploaded_by_user_id text not null references public.users(user_id) on delete restrict,
  cloudinary_public_id text not null unique check (char_length(btrim(cloudinary_public_id)) between 1 and 500),
  resource_type text not null default 'image' check (resource_type in ('image', 'video', 'raw')),
  secure_url text check (secure_url is null or secure_url ~ '^https://'),
  status text not null default 'pending' check (status in ('pending', 'ready', 'attached', 'deleted')),
  owner_type text check (owner_type is null or owner_type in ('post', 'monthly_goal')),
  owner_record_id uuid,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  attached_at timestamptz,
  deleted_at timestamptz,
  check ((owner_type is null) = (owner_record_id is null))
);

create index if not exists cloudinary_media_assets_room_idx
  on public.cloudinary_media_assets (room_id, status);
create index if not exists cloudinary_media_assets_owner_idx
  on public.cloudinary_media_assets (owner_type, owner_record_id, status);

alter table public.cloudinary_media_assets enable row level security;
revoke all on table public.cloudinary_media_assets from public, anon, authenticated;
grant select, insert, update, delete on table public.cloudinary_media_assets to service_role;

alter table public.couple_posts
  add column if not exists media_asset_id uuid references public.cloudinary_media_assets(id) on delete set null;
alter table public.couple_post_media
  add column if not exists media_asset_id uuid references public.cloudinary_media_assets(id) on delete set null;
alter table public.couple_monthly_goal_photos
  add column if not exists media_asset_id uuid references public.cloudinary_media_assets(id) on delete set null;

create unique index if not exists couple_posts_media_asset_idx
  on public.couple_posts (media_asset_id) where media_asset_id is not null;
create unique index if not exists couple_post_media_asset_idx
  on public.couple_post_media (media_asset_id) where media_asset_id is not null;
create unique index if not exists couple_monthly_goal_photos_media_asset_idx
  on public.couple_monthly_goal_photos (media_asset_id) where media_asset_id is not null;

-- New memories must be created through the validated asset-claiming function.
revoke insert on table public.couple_posts from authenticated;
revoke insert on table public.couple_post_media from authenticated;
revoke execute on function public.create_couple_post_with_media(
  text, text, text, text, text, text, smallint, smallint, numeric, date, text, jsonb, text
) from authenticated;

create or replace function public.create_couple_post_with_assets(
  p_room_id text,
  p_author_user_id text,
  p_caption text,
  p_primary_media_asset_id uuid,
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
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  created_post public.couple_posts;
  primary_asset public.cloudinary_media_assets;
  media_asset public.cloudinary_media_assets;
  media_item jsonb;
  additional_asset_id uuid;
begin
  if actor_id is null or actor_id <> p_author_user_id then
    raise exception 'Invalid media resource' using errcode = '42501';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'Invalid media resource' using errcode = '42501';
  end if;
  if p_additional_media is null
    or jsonb_typeof(p_additional_media) <> 'array'
    or jsonb_array_length(p_additional_media) > 9 then
    raise exception 'Invalid media resource' using errcode = '22023';
  end if;

  select * into primary_asset
  from public.cloudinary_media_assets
  where id = p_primary_media_asset_id
  for update;

  if primary_asset.id is null
    or primary_asset.room_id <> p_room_id
    or primary_asset.uploaded_by_user_id <> actor_id
    or primary_asset.resource_type <> 'image'
    or primary_asset.status <> 'ready'
    or primary_asset.owner_record_id is not null
    or primary_asset.secure_url is null then
    raise exception 'Invalid media resource' using errcode = '42501';
  end if;

  insert into public.couple_posts (
    room_id, author_user_id, caption, media_url, cloudinary_public_id, media_asset_id,
    display_aspect_ratio, frame_position_x, frame_position_y, frame_zoom,
    moment_date, memory_layout, card_color
  ) values (
    p_room_id, actor_id, p_caption, primary_asset.secure_url,
    primary_asset.cloudinary_public_id, primary_asset.id,
    p_display_aspect_ratio, p_frame_position_x, p_frame_position_y, p_frame_zoom,
    p_moment_date, p_memory_layout, p_card_color
  ) returning * into created_post;

  update public.cloudinary_media_assets
  set status = 'attached', owner_type = 'post', owner_record_id = created_post.id, attached_at = now()
  where id = primary_asset.id and status = 'ready' and owner_record_id is null;

  for media_item in select value from jsonb_array_elements(p_additional_media) loop
    begin
      additional_asset_id := (media_item ->> 'media_asset_id')::uuid;
    exception when others then
      raise exception 'Invalid media resource' using errcode = '22023';
    end;

    select * into media_asset
    from public.cloudinary_media_assets
    where id = additional_asset_id
    for update;

    if media_asset.id is null
      or media_asset.room_id <> p_room_id
      or media_asset.uploaded_by_user_id <> actor_id
      or media_asset.resource_type <> 'image'
      or media_asset.status <> 'ready'
      or media_asset.owner_record_id is not null
      or media_asset.secure_url is null then
      raise exception 'Invalid media resource' using errcode = '42501';
    end if;

    insert into public.couple_post_media (
      post_id, media_url, cloudinary_public_id, media_asset_id, display_order,
      frame_position_x, frame_position_y, frame_zoom
    ) values (
      created_post.id, media_asset.secure_url, media_asset.cloudinary_public_id,
      media_asset.id, (media_item ->> 'display_order')::smallint,
      (media_item ->> 'frame_position_x')::smallint,
      (media_item ->> 'frame_position_y')::smallint,
      (media_item ->> 'frame_zoom')::numeric
    );

    update public.cloudinary_media_assets
    set status = 'attached', owner_type = 'post', owner_record_id = created_post.id, attached_at = now()
    where id = media_asset.id and status = 'ready' and owner_record_id is null;
  end loop;

  return next created_post;
end;
$$;

revoke all on function public.create_couple_post_with_assets(
  text, text, text, uuid, text, smallint, smallint, numeric, date, text, jsonb, text
) from public, anon;
grant execute on function public.create_couple_post_with_assets(
  text, text, text, uuid, text, smallint, smallint, numeric, date, text, jsonb, text
) to authenticated;

create or replace function public.complete_current_monthly_goal(
  p_room_id text,
  p_completion_date date,
  p_caption text,
  p_photos jsonb
)
returns public.couple_monthly_goals
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  current_month date;
  room_timezone text;
  couple_today date;
  goal public.couple_monthly_goals;
  photo jsonb;
  photo_index integer := 0;
  asset_id uuid;
  media_asset public.cloudinary_media_assets;
begin
  if actor_id is null or not public.is_room_member(p_room_id) then
    raise exception 'Invalid media resource' using errcode = '42501';
  end if;
  select coalesce(u.timezone, 'UTC') into room_timezone
  from public.room r
  left join public.users u on u.user_id = r.user_1
  where r.room_id = p_room_id;
  begin
    couple_today := (current_timestamp at time zone room_timezone)::date;
  exception when invalid_parameter_value then
    couple_today := (current_timestamp at time zone 'UTC')::date;
  end;
  if p_completion_date is null or p_completion_date > couple_today then
    raise exception 'A valid completion date is required' using errcode = '22023';
  end if;
  if char_length(coalesce(p_caption, '')) > 500 then
    raise exception 'Caption is too long' using errcode = '22023';
  end if;
  if p_photos is null or jsonb_typeof(p_photos) <> 'array'
    or jsonb_array_length(p_photos) not between 1 and 10 then
    raise exception 'Invalid media resource' using errcode = '22023';
  end if;

  current_month := public.couple_current_month(p_room_id);
  select * into goal from public.couple_monthly_goals
  where room_id = p_room_id and goal_month = current_month for update;
  if goal.id is null or goal.chosen_option is null then
    raise exception 'Spin the monthly goal first' using errcode = '55000';
  end if;
  if goal.completed_at is not null then return goal; end if;

  for photo in select value from jsonb_array_elements(p_photos) loop
    begin
      asset_id := (photo ->> 'media_asset_id')::uuid;
    exception when others then
      raise exception 'Invalid media resource' using errcode = '22023';
    end;

    select * into media_asset
    from public.cloudinary_media_assets
    where id = asset_id
    for update;

    if media_asset.id is null
      or media_asset.room_id <> p_room_id
      or media_asset.uploaded_by_user_id <> actor_id
      or media_asset.resource_type <> 'image'
      or media_asset.status <> 'ready'
      or media_asset.owner_record_id is not null
      or media_asset.secure_url is null then
      raise exception 'Invalid media resource' using errcode = '42501';
    end if;

    insert into public.couple_monthly_goal_photos (
      goal_id, media_url, cloudinary_public_id, media_asset_id, display_order
    ) values (
      goal.id, media_asset.secure_url, media_asset.cloudinary_public_id, media_asset.id, photo_index
    );
    update public.cloudinary_media_assets
    set status = 'attached', owner_type = 'monthly_goal', owner_record_id = goal.id, attached_at = now()
    where id = media_asset.id and status = 'ready' and owner_record_id is null;
    photo_index := photo_index + 1;
  end loop;

  update public.couple_monthly_goals
  set completion_date = p_completion_date,
      completion_caption = nullif(btrim(coalesce(p_caption, '')), ''),
      completed_by = actor_id,
      completed_at = now(),
      updated_at = now()
  where id = goal.id returning * into goal;
  return goal;
end;
$$;

revoke all on function public.complete_current_monthly_goal(text, date, text, jsonb) from public, anon;
grant execute on function public.complete_current_monthly_goal(text, date, text, jsonb) to authenticated;

create or replace function public.update_monthly_goal_photos(
  p_goal_id uuid,
  p_photos jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  goal public.couple_monthly_goals;
  requested_photo jsonb;
  existing_photo public.couple_monthly_goal_photos;
  media_asset public.cloudinary_media_assets;
  asset_id uuid;
  requested_photo_id uuid;
  photo_index integer := 0;
  seen_assets uuid[] := array[]::uuid[];
  resolved_photos jsonb := '[]'::jsonb;
begin
  select * into goal from public.couple_monthly_goals where id = p_goal_id for update;
  if goal.id is null
    or actor_id is null
    or not public.is_room_member(goal.room_id)
    or goal.spun_by is distinct from actor_id
    or goal.completed_at is null then
    raise exception 'Invalid media resource' using errcode = '42501';
  end if;
  if p_photos is null or jsonb_typeof(p_photos) <> 'array'
    or jsonb_array_length(p_photos) not between 1 and 10 then
    raise exception 'Invalid media resource' using errcode = '22023';
  end if;

  for requested_photo in select value from jsonb_array_elements(p_photos) loop
    if requested_photo ? 'id' then
      begin
        requested_photo_id := (requested_photo ->> 'id')::uuid;
      exception when others then
        raise exception 'Invalid media resource' using errcode = '22023';
      end;
      select * into existing_photo
      from public.couple_monthly_goal_photos
      where id = requested_photo_id and goal_id = goal.id;
      asset_id := existing_photo.media_asset_id;
      select * into media_asset
      from public.cloudinary_media_assets
      where id = asset_id
        and room_id = goal.room_id
        and owner_type = 'monthly_goal'
        and owner_record_id = goal.id
        and status = 'attached';
    elsif requested_photo ? 'media_asset_id' then
      begin
        asset_id := (requested_photo ->> 'media_asset_id')::uuid;
      exception when others then
        raise exception 'Invalid media resource' using errcode = '22023';
      end;
      select * into media_asset
      from public.cloudinary_media_assets
      where id = asset_id
        and room_id = goal.room_id
        and uploaded_by_user_id = actor_id
        and resource_type = 'image'
        and status = 'ready'
        and owner_record_id is null
      for update;
    else
      raise exception 'Invalid media resource' using errcode = '22023';
    end if;

    if media_asset.id is null or media_asset.secure_url is null or asset_id = any(seen_assets) then
      raise exception 'Invalid media resource' using errcode = '42501';
    end if;
    seen_assets := array_append(seen_assets, asset_id);
    resolved_photos := resolved_photos || jsonb_build_array(jsonb_build_object(
      'media_asset_id', media_asset.id,
      'media_url', media_asset.secure_url,
      'cloudinary_public_id', media_asset.cloudinary_public_id
    ));
  end loop;

  -- Assets omitted from the new photo list are no longer owned by this goal.
  -- Return them to the reusable state without trusting client media metadata.
  update public.cloudinary_media_assets
  set status = 'ready',
      owner_type = null,
      owner_record_id = null,
      attached_at = null
  where room_id = goal.room_id
    and owner_type = 'monthly_goal'
    and owner_record_id = goal.id
    and status = 'attached'
    and not (id = any(seen_assets));

  delete from public.couple_monthly_goal_photos where goal_id = goal.id;
  for requested_photo in select value from jsonb_array_elements(resolved_photos) loop
    insert into public.couple_monthly_goal_photos (
      goal_id, media_url, cloudinary_public_id, media_asset_id, display_order
    ) values (
      goal.id,
      requested_photo ->> 'media_url',
      requested_photo ->> 'cloudinary_public_id',
      (requested_photo ->> 'media_asset_id')::uuid,
      photo_index
    );
    update public.cloudinary_media_assets
    set status = 'attached', owner_type = 'monthly_goal', owner_record_id = goal.id, attached_at = now()
    where id = (requested_photo ->> 'media_asset_id')::uuid
      and status = 'ready' and owner_record_id is null;
    photo_index := photo_index + 1;
  end loop;
  return goal.id;
end;
$$;

revoke all on function public.update_monthly_goal_photos(uuid, jsonb) from public, anon;
grant execute on function public.update_monthly_goal_photos(uuid, jsonb) to authenticated;
