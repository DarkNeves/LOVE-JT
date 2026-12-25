-- The API owns deletion so the database and Cloudinary use the same scope.
-- A persisted operation serializes edits to a memory and allows retries after
-- either service fails. Existing pending requests never become confirmations.
revoke delete on public.couple_posts from public, anon, authenticated;
revoke delete on public.couple_post_media from public, anon, authenticated;
revoke insert on public.couple_post_delete_requests from public, anon, authenticated;
revoke update (status, responded_by, responded_at)
  on public.couple_post_delete_requests from public, anon, authenticated;

create table public.couple_post_deletions (
  post_id uuid primary key references public.couple_posts(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  photo_id uuid,
  photo_url text,
  assets jsonb not null
);

alter table public.couple_post_deletions enable row level security;
revoke all on public.couple_post_deletions from public, anon, authenticated;
grant select, insert, delete on public.couple_post_deletions to service_role;

create function public.process_couple_post_deletion(
  p_actor text,
  p_post_id uuid,
  p_photo_id uuid,
  p_photo_url text,
  p_operation_id uuid
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  post public.couple_posts;
  operation public.couple_post_deletions;
  promoted public.couple_post_media;
  removable_assets jsonb;
  remaining_count integer;
begin
  select * into post from public.couple_posts where id = p_post_id for update;
  if not found or not exists (
    select 1 from public.room
    where room_id = post.room_id and p_actor in (user_1, user_2)
    for share
  ) then
    raise exception 'Memory not found' using errcode = 'P0002';
  end if;

  select * into operation from public.couple_post_deletions where post_id = post.id;

  if p_operation_id is not null then
    if operation.id is distinct from p_operation_id then
      raise exception 'Deletion operation has changed' using errcode = '55000';
    end if;

    if operation.photo_url is null then
      delete from public.couple_posts where id = post.id;
    else
      if operation.photo_id is null then
        select * into strict promoted from public.couple_post_media
        where post_id = post.id order by display_order limit 1;
        delete from public.couple_post_media where id = promoted.id;
        update public.couple_posts set
          media_url = promoted.media_url,
          cloudinary_public_id = promoted.cloudinary_public_id,
          media_asset_id = promoted.media_asset_id,
          frame_position_x = promoted.frame_position_x,
          frame_position_y = promoted.frame_position_y,
          frame_zoom = promoted.frame_zoom
        where id = post.id;
      else
        delete from public.couple_post_media where id = operation.photo_id and post_id = post.id;
      end if;

      select 1 + count(*) into remaining_count from public.couple_post_media where post_id = post.id;
      update public.couple_posts
      set updated_at = now(),
          memory_layout = case
            when remaining_count = 1 then 'single'
            when remaining_count = 2 and memory_layout in ('split', 'stacked', 'feature') then memory_layout
            when remaining_count = 2 then 'split'
            when remaining_count = 3 and memory_layout in ('hero-pair', 'balanced') then memory_layout
            when remaining_count = 3 then 'balanced'
            when remaining_count = 4 then 'grid'
            when remaining_count = 5 and memory_layout in ('mosaic', 'feature', 'hero-pair', 'balanced', 'stacked', 'grid') then memory_layout
            when memory_layout in ('mosaic', 'grid') then memory_layout
            else 'grid'
          end
      where id = post.id;
      delete from public.couple_post_deletions where post_id = post.id;
    end if;

    delete from public.cloudinary_media_assets
    where room_id = post.room_id and owner_type = 'post' and owner_record_id = post.id
      and id in (
        select (asset ->> 'asset_id')::uuid
        from jsonb_array_elements(operation.assets) as assets(asset)
      );
    return jsonb_build_object('post_id', post.id, 'post_deleted', operation.photo_url is null);
  end if;

  if operation.id is not null then
    if operation.photo_id is distinct from p_photo_id or operation.photo_url is distinct from p_photo_url then
      raise exception 'Retry the pending deletion first' using errcode = '55000';
    end if;
    return jsonb_build_object('id', operation.id, 'assets', operation.assets);
  end if;

  if p_photo_url is not null then
    if (p_photo_id is null and post.media_url is distinct from p_photo_url) or (
      p_photo_id is not null and not exists (
        select 1 from public.couple_post_media
        where id = p_photo_id and post_id = post.id and media_url = p_photo_url
      )
    ) then
      raise exception 'Photo not found' using errcode = 'P0002';
    end if;
    if not exists (select 1 from public.couple_post_media where post_id = post.id) then
      raise exception 'Confirm deletion of the entire memory for its last photo' using errcode = '55000';
    end if;
  elsif p_photo_id is not null then
    raise exception 'A photo URL is required' using errcode = '22023';
  end if;

  -- Use stored references only. An object still referenced by a different
  -- photo, memory, goal or managed upload must remain in Cloudinary.
  with photos as (
    select null::uuid as photo_id, post.media_url as url,
      post.cloudinary_public_id as public_id, post.media_asset_id as asset_id
    union all
    select m.id, m.media_url, m.cloudinary_public_id, m.media_asset_id
    from public.couple_post_media m where m.post_id = post.id
  ), targets as (
    select * from photos
    where p_photo_url is null or photo_id is not distinct from p_photo_id
  )
  select coalesce(jsonb_agg(distinct jsonb_build_object(
    'asset_id', target.asset_id,
    'url', target.url,
    'public_id', target.public_id,
    'resource_type', asset.resource_type,
    'verified', asset.id is not null
  )), '[]'::jsonb) into removable_assets
  from targets target
  left join public.cloudinary_media_assets asset on
    asset.id = target.asset_id and asset.room_id = post.room_id
    and asset.owner_type = 'post' and asset.owner_record_id = post.id
    and asset.status in ('attached', 'deleted') and asset.cloudinary_public_id = target.public_id
  where not exists (
    select 1 from photos other
    where p_photo_url is not null and other.photo_id is distinct from p_photo_id
      and (other.public_id = target.public_id or other.url = target.url)
  ) and not exists (
    select 1 from public.couple_posts other
    where other.id <> post.id and (other.cloudinary_public_id = target.public_id or other.media_url = target.url)
  ) and not exists (
    select 1 from public.couple_post_media other
    where other.post_id <> post.id and (other.cloudinary_public_id = target.public_id or other.media_url = target.url)
  ) and not exists (
    select 1 from public.couple_monthly_goal_photos other
    where other.cloudinary_public_id = target.public_id or other.media_url = target.url
  ) and not exists (
    select 1 from public.users other where other.photo_url = target.url
  ) and not exists (
    select 1 from public.cloudinary_media_assets other
    where (other.cloudinary_public_id = target.public_id or other.secure_url = target.url)
      and other.id is distinct from target.asset_id and other.status <> 'deleted'
  );

  insert into public.couple_post_deletions (post_id, photo_id, photo_url, assets)
  values (post.id, p_photo_id, p_photo_url, removable_assets)
  returning * into operation;
  return jsonb_build_object('id', operation.id, 'assets', operation.assets);
end;
$$;

revoke execute on function public.process_couple_post_deletion(text, uuid, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.process_couple_post_deletion(text, uuid, uuid, text, uuid)
  to service_role;
