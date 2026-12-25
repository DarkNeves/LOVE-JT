-- Only the API may delete goals, after checking and removing exclusive media.
revoke execute on function public.delete_monthly_goal(uuid) from public, anon, authenticated;

create table public.monthly_goal_deletions (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete cascade,
  requested_goal_id uuid,
  goal_ids uuid[] not null,
  assets jsonb not null,
  completed_at timestamptz
);

create unique index monthly_goal_deletions_pending_room
  on public.monthly_goal_deletions (room_id) where completed_at is null;

alter table public.monthly_goal_deletions enable row level security;
revoke all on public.monthly_goal_deletions from public, anon, authenticated;
grant select, insert, update on public.monthly_goal_deletions to service_role;

-- Goal completion and photo editing already lock the goal row. Reject writes
-- after its deletion plan has been saved, including direct calls to their RPCs.
create function public.guard_monthly_goal_deletion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target_id uuid;
begin
  if tg_table_name = 'couple_monthly_goals' then
    target_id := old.id;
  else
    target_id := case when tg_op = 'INSERT' then new.goal_id else old.goal_id end;
  end if;

  if exists (
    select 1 from public.monthly_goal_deletions
    where completed_at is null and (
      target_id = any(goal_ids) or (tg_op = 'UPDATE' and tg_table_name = 'couple_monthly_goal_photos'
        and (to_jsonb(new) ->> 'goal_id')::uuid = any(goal_ids))
    )
  ) then
    raise exception 'Conclua a exclusão pendente desta meta.' using errcode = '55000';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.guard_monthly_goal_deletion() from public, anon, authenticated;
create trigger monthly_goals_guard_deletion before update on public.couple_monthly_goals
  for each row execute function public.guard_monthly_goal_deletion();
create trigger monthly_goal_photos_guard_deletion
  before insert or update or delete on public.couple_monthly_goal_photos
  for each row execute function public.guard_monthly_goal_deletion();

create function public.process_monthly_goal_deletion(
  p_room_id text,
  p_actor text,
  p_goal_id uuid,
  p_request_id uuid,
  p_finalize boolean
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  operation public.monthly_goal_deletions;
  room_goal_ids uuid[];
  removable_assets jsonb;
begin
  perform 1 from public.room
  where room_id = p_room_id and p_actor in (user_1, user_2)
  for update;
  if not found then
    raise exception 'Sala não encontrada.' using errcode = '42501';
  end if;

  select * into operation from public.monthly_goal_deletions where id = p_request_id;
  if operation.id is not null and (
    operation.room_id <> p_room_id or operation.requested_goal_id is distinct from p_goal_id
  ) then
    raise exception 'Operação de exclusão inválida.' using errcode = '22023';
  end if;
  if operation.completed_at is not null then
    return jsonb_build_object('id', operation.id, 'goal_ids', operation.goal_ids, 'assets', '[]'::jsonb);
  end if;

  if p_finalize then
    if operation.id is null then
      raise exception 'Operação de exclusão não encontrada.' using errcode = '55000';
    end if;

    -- The cascade can remove photo rows once the plan is marked complete.
    -- All catalog writes and the receipt commit in the same transaction.
    update public.monthly_goal_deletions set completed_at = now(), assets = '[]'::jsonb
    where id = operation.id;
    delete from public.couple_monthly_goals
    where room_id = p_room_id and id = any(operation.goal_ids);
    delete from public.cloudinary_media_assets
    where room_id = p_room_id and owner_type = 'monthly_goal'
      and owner_record_id = any(operation.goal_ids)
      and id in (
        select (asset ->> 'asset_id')::uuid
        from jsonb_array_elements(operation.assets) as assets(asset)
      );
    return jsonb_build_object('id', operation.id, 'goal_ids', operation.goal_ids, 'assets', '[]'::jsonb);
  end if;

  if operation.id is null then
    select * into operation from public.monthly_goal_deletions
    where room_id = p_room_id and completed_at is null;
  end if;
  if operation.id is not null then
    if operation.requested_goal_id is distinct from p_goal_id then
      raise exception 'Conclua a exclusão pendente antes de iniciar outra.' using errcode = '55000';
    end if;
    return jsonb_build_object('id', operation.id, 'goal_ids', operation.goal_ids, 'assets', operation.assets);
  end if;

  select array(select id from public.couple_monthly_goals
    where room_id = p_room_id and (p_goal_id is null or id = p_goal_id)
    order by id for update) into room_goal_ids;
  if p_goal_id is not null and cardinality(room_goal_ids) = 0 then
    raise exception 'Meta não encontrada.' using errcode = 'P0002';
  end if;

  with target_photos as (
    select p.goal_id, p.media_url as url, p.cloudinary_public_id as public_id, p.media_asset_id as asset_id
    from public.couple_monthly_goal_photos p where p.goal_id = any(room_goal_ids)
    union
    select a.owner_record_id, a.secure_url, a.cloudinary_public_id, a.id
    from public.cloudinary_media_assets a
    where a.room_id = p_room_id and a.owner_type = 'monthly_goal'
      and a.owner_record_id = any(room_goal_ids) and a.status in ('attached', 'deleted')
  ), targets as (
    select goal_id, url, asset_id, coalesce(public_id,
      substring(url from '^https://res[.]cloudinary[.]com/[^/]+/image/upload/v[0-9]+/(.+)[.][a-zA-Z0-9]+$')
    ) as public_id
    from target_photos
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
    asset.id = target.asset_id and asset.room_id = p_room_id
    and asset.owner_type = 'monthly_goal' and asset.owner_record_id = target.goal_id
    and asset.status in ('attached', 'deleted') and asset.cloudinary_public_id = target.public_id
  where not exists (
    select 1 from public.couple_monthly_goal_photos other
    where not (other.goal_id = any(room_goal_ids))
      and (other.cloudinary_public_id = target.public_id or other.media_url = target.url or other.media_asset_id = target.asset_id)
  ) and not exists (
    select 1 from public.couple_posts other where
      other.cloudinary_public_id = target.public_id or other.media_url = target.url or other.media_asset_id = target.asset_id
  ) and not exists (
    select 1 from public.couple_post_media other where
      other.cloudinary_public_id = target.public_id or other.media_url = target.url or other.media_asset_id = target.asset_id
  ) and not exists (
    select 1 from public.users other where other.photo_url = target.url
      or other.avatar_media_asset_id = target.asset_id or other.cover_media_asset_id = target.asset_id
  ) and not exists (
    select 1 from public.profile_media other where other.media_url = target.url or other.media_asset_id = target.asset_id
  ) and not exists (
    select 1 from public.cloudinary_media_assets other
    where (other.cloudinary_public_id = target.public_id or other.secure_url = target.url)
      and other.id is distinct from target.asset_id and other.status <> 'deleted'
      and not (other.room_id = p_room_id and other.owner_type is not distinct from 'monthly_goal'
        and coalesce(other.owner_record_id = any(room_goal_ids), false))
  );

  insert into public.monthly_goal_deletions (id, room_id, requested_goal_id, goal_ids, assets)
  values (coalesce(p_request_id, gen_random_uuid()), p_room_id, p_goal_id, room_goal_ids, removable_assets)
  returning * into operation;
  return jsonb_build_object('id', operation.id, 'goal_ids', operation.goal_ids, 'assets', operation.assets);
end;
$$;

revoke all on function public.process_monthly_goal_deletion(text, text, uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.process_monthly_goal_deletion(text, text, uuid, uuid, boolean) to service_role;
