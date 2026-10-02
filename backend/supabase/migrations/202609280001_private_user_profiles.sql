-- Private, couple-scoped user profiles backed by the existing users table and
-- the server-owned Cloudinary asset registry.

alter table public.cloudinary_media_assets
  drop constraint if exists cloudinary_media_assets_owner_type_check;

alter table public.cloudinary_media_assets
  add constraint cloudinary_media_assets_owner_type_check
  check (
    owner_type is null
    or owner_type in ('post', 'monthly_goal', 'profile_avatar', 'profile_cover', 'profile_gallery')
  );

alter table public.users
  add column if not exists avatar_media_asset_id uuid
    references public.cloudinary_media_assets(id) on delete set null,
  add column if not exists cover_media_asset_id uuid
    references public.cloudinary_media_assets(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.touch_user_profile_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists users_touch_profile_updated_at on public.users;
create trigger users_touch_profile_updated_at
before update on public.users
for each row execute function public.touch_user_profile_updated_at();

-- Existing profile fields remain writable under the self-only users policy.
-- Managed asset references can only be changed by the validating RPCs below.
revoke update on table public.users from authenticated;
grant update (
  user_id, email, username, birthdate, photo_url, timezone,
  location_latitude, location_longitude, location_city, location_country,
  anniversary_date, profile_bio, profile_tagline, profile_card_style,
  profile_card_color, appearance_mode, dark_background_style,
  app_background_color, primary_theme, custom_primary_color,
  home_relationship_card_filled
) on table public.users to authenticated;

create unique index if not exists users_avatar_media_asset_idx
  on public.users (avatar_media_asset_id) where avatar_media_asset_id is not null;
create unique index if not exists users_cover_media_asset_idx
  on public.users (cover_media_asset_id) where cover_media_asset_id is not null;

create table if not exists public.profile_media (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(user_id) on delete cascade,
  media_asset_id uuid not null unique references public.cloudinary_media_assets(id) on delete cascade,
  media_url text not null check (media_url ~ '^https://'),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now()
);

create index if not exists profile_media_user_order_idx
  on public.profile_media (user_id, sort_order, created_at desc);

alter table public.profile_media enable row level security;
revoke all on table public.profile_media from public, anon;
grant select on table public.profile_media to authenticated;
grant select, insert, update, delete on table public.profile_media to service_role;

drop policy if exists profile_media_select_self_or_partner on public.profile_media;
create policy profile_media_select_self_or_partner
  on public.profile_media for select to authenticated
  using (public.is_self_or_room_partner(user_id));

-- Writes are intentionally available only through the validating RPCs below.

create or replace function public.claim_profile_image(
  p_kind text,
  p_media_asset_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  candidate public.cloudinary_media_assets;
  previous_asset_id uuid;
  claimed integer;
begin
  if actor_id is null or p_kind not in ('avatar', 'cover') then
    raise exception 'Invalid profile media request' using errcode = '42501';
  end if;

  perform 1 from public.users where user_id = actor_id for update;
  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  select * into candidate
  from public.cloudinary_media_assets
  where id = p_media_asset_id
  for update;

  if candidate.id is null
    or candidate.uploaded_by_user_id <> actor_id
    or candidate.resource_type <> 'image'
    or candidate.status <> 'ready'
    or candidate.owner_record_id is not null
    or candidate.secure_url is null
    or not public.is_room_member(candidate.room_id) then
    raise exception 'Invalid profile media request' using errcode = '42501';
  end if;

  if p_kind = 'avatar' then
    select avatar_media_asset_id into previous_asset_id
    from public.users where user_id = actor_id;
    update public.users
    set avatar_media_asset_id = candidate.id,
        photo_url = candidate.secure_url
    where user_id = actor_id;
  else
    select cover_media_asset_id into previous_asset_id
    from public.users where user_id = actor_id;
    update public.users
    set cover_media_asset_id = candidate.id
    where user_id = actor_id;
  end if;

  update public.cloudinary_media_assets
  set status = 'attached',
      owner_type = case when p_kind = 'avatar' then 'profile_avatar' else 'profile_cover' end,
      owner_record_id = candidate.id,
      attached_at = now()
  where id = candidate.id
    and status = 'ready'
    and owner_record_id is null;
  get diagnostics claimed = row_count;
  if claimed <> 1 then
    raise exception 'Invalid profile media request' using errcode = '40001';
  end if;

  if previous_asset_id is not null and previous_asset_id <> candidate.id then
    update public.cloudinary_media_assets
    set status = 'ready', owner_type = null, owner_record_id = null, attached_at = null
    where id = previous_asset_id
      and uploaded_by_user_id = actor_id
      and owner_type = case when p_kind = 'avatar' then 'profile_avatar' else 'profile_cover' end;
  end if;

  return previous_asset_id;
end;
$$;

create or replace function public.remove_profile_image(p_kind text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  previous_asset_id uuid;
begin
  if actor_id is null or p_kind not in ('avatar', 'cover') then
    raise exception 'Invalid profile media request' using errcode = '42501';
  end if;

  if p_kind = 'avatar' then
    select avatar_media_asset_id into previous_asset_id
    from public.users where user_id = actor_id for update;
    update public.users
    set avatar_media_asset_id = null, photo_url = null
    where user_id = actor_id;
  else
    select cover_media_asset_id into previous_asset_id
    from public.users where user_id = actor_id for update;
    update public.users
    set cover_media_asset_id = null
    where user_id = actor_id;
  end if;

  if previous_asset_id is not null then
    update public.cloudinary_media_assets
    set status = 'ready', owner_type = null, owner_record_id = null, attached_at = null
    where id = previous_asset_id
      and uploaded_by_user_id = actor_id
      and owner_type = case when p_kind = 'avatar' then 'profile_avatar' else 'profile_cover' end;
  end if;

  return previous_asset_id;
end;
$$;

create or replace function public.add_profile_gallery_media(p_media_asset_id uuid)
returns setof public.profile_media
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  candidate public.cloudinary_media_assets;
  created_media public.profile_media;
  next_order integer;
  claimed integer;
begin
  if actor_id is null then
    raise exception 'Invalid profile media request' using errcode = '42501';
  end if;

  perform 1 from public.users where user_id = actor_id for update;
  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  select * into candidate
  from public.cloudinary_media_assets
  where id = p_media_asset_id
  for update;

  if candidate.id is null
    or candidate.uploaded_by_user_id <> actor_id
    or candidate.resource_type <> 'image'
    or candidate.status <> 'ready'
    or candidate.owner_record_id is not null
    or candidate.secure_url is null
    or not public.is_room_member(candidate.room_id) then
    raise exception 'Invalid profile media request' using errcode = '42501';
  end if;

  if (select count(*) from public.profile_media where user_id = actor_id) >= 60 then
    raise exception 'Profile gallery limit reached' using errcode = '22023';
  end if;

  select coalesce(max(sort_order), -1) + 1 into next_order
  from public.profile_media where user_id = actor_id;

  insert into public.profile_media (user_id, media_asset_id, media_url, sort_order)
  values (actor_id, candidate.id, candidate.secure_url, next_order)
  returning * into created_media;

  update public.cloudinary_media_assets
  set status = 'attached', owner_type = 'profile_gallery',
      owner_record_id = created_media.id, attached_at = now()
  where id = candidate.id
    and status = 'ready'
    and owner_record_id is null;
  get diagnostics claimed = row_count;
  if claimed <> 1 then
    raise exception 'Invalid profile media request' using errcode = '40001';
  end if;

  return next created_media;
end;
$$;

create or replace function public.remove_profile_gallery_media(p_profile_media_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  target public.profile_media;
begin
  if actor_id is null then
    raise exception 'Invalid profile media request' using errcode = '42501';
  end if;

  select * into target
  from public.profile_media
  where id = p_profile_media_id and user_id = actor_id
  for update;

  if target.id is null then
    raise exception 'Profile media not found' using errcode = 'P0002';
  end if;

  delete from public.profile_media where id = target.id and user_id = actor_id;
  update public.cloudinary_media_assets
  set status = 'ready', owner_type = null, owner_record_id = null, attached_at = null
  where id = target.media_asset_id
    and uploaded_by_user_id = actor_id
    and owner_type = 'profile_gallery'
    and owner_record_id = target.id;

  return target.media_asset_id;
end;
$$;

revoke all on function public.claim_profile_image(text, uuid) from public, anon;
revoke all on function public.remove_profile_image(text) from public, anon;
revoke all on function public.add_profile_gallery_media(uuid) from public, anon;
revoke all on function public.remove_profile_gallery_media(uuid) from public, anon;
grant execute on function public.claim_profile_image(text, uuid) to authenticated;
grant execute on function public.remove_profile_image(text) to authenticated;
grant execute on function public.add_profile_gallery_media(uuid) to authenticated;
grant execute on function public.remove_profile_gallery_media(uuid) to authenticated;
revoke all on function public.touch_user_profile_updated_at() from public, anon, authenticated;

