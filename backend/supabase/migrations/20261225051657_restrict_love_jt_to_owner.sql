-- Pin the already authorized account once, without embedding its real ID
-- in release artifacts or changing its profile, session or room.
create schema love_jt_private;
revoke all on schema love_jt_private from public, anon, authenticated;
grant usage on schema love_jt_private to anon, authenticated, service_role, supabase_auth_admin;

create table love_jt_private.owner_access (
  singleton boolean primary key default true check (singleton),
  account_id uuid not null
);
alter table love_jt_private.owner_access enable row level security;
revoke all on table love_jt_private.owner_access from public, anon, authenticated, service_role, supabase_auth_admin;

do $$
declare
  allowed_id uuid;
begin
  select id into strict allowed_id from auth.users
  where raw_app_meta_data @> '{"love_jt_private_access":true}'
    and deleted_at is null and (banned_until is null or banned_until <= now());

  if not exists (
    select 1 from public.room
    where single_member_access and invite_closed and filled
      and allowed_id::text in (user_1, user_2)
      and (user_1 is null) <> (user_2 is null)
  ) then
    raise exception 'The approved account must belong to the retained room';
  end if;

  insert into love_jt_private.owner_access (account_id) values (allowed_id);
end
$$;

create function love_jt_private.is_owner_id(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from love_jt_private.owner_access where account_id = p_user_id);
$$;
revoke all on function love_jt_private.is_owner_id(uuid) from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function love_jt_private.is_owner_id(uuid) to anon, authenticated, service_role, supabase_auth_admin;

-- The API passes the ID returned by Auth, never an ID provided in the request.
create function public.love_jt_is_owner(p_user_id uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select love_jt_private.is_owner_id(p_user_id);
$$;
revoke all on function public.love_jt_is_owner(uuid) from public, anon, authenticated, service_role;
grant execute on function public.love_jt_is_owner(uuid) to service_role;

-- Protect direct REST requests, including older RPCs that bypass table RLS.
create function love_jt_private.enforce_data_access() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if current_user <> 'service_role' and not love_jt_private.is_owner_id(auth.uid()) then
    raise insufficient_privilege using message = 'Este projeto foi encerrado.';
  end if;
end;
$$;
revoke all on function love_jt_private.enforce_data_access() from public, anon, authenticated, service_role;
grant execute on function love_jt_private.enforce_data_access() to anon, authenticated, service_role;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_db_role_setting settings
    cross join lateral unnest(settings.setconfig) setting
    where setting like 'pgrst.db_pre_request=%'
  ) then
    raise exception 'Review the existing PostgREST request hook before installing the owner guard';
  end if;
end
$$;
alter role authenticator set pgrst.db_pre_request = 'love_jt_private.enforce_data_access';
notify pgrst, 'reload config';

-- Realtime and Storage do not run the PostgREST request hook. Keep the
-- existing permissive policies and require the same owner check alongside them.
do $$
declare
  target record;
begin
  for target in
    select ns.nspname as schema_name, rel.relname as table_name
    from pg_catalog.pg_class rel
    join pg_catalog.pg_namespace ns on ns.oid = rel.relnamespace
    where rel.relkind in ('r', 'p') and rel.relrowsecurity and (
      ns.nspname = 'public'
      or (ns.nspname = 'storage' and rel.relname in ('buckets', 'objects'))
      or (ns.nspname = 'realtime' and rel.relname = 'messages')
    )
  loop
    execute format(
      'create policy love_jt_owner_only on %I.%I as restrictive for all to anon, authenticated
       using ((select love_jt_private.is_owner_id(auth.uid())))
       with check ((select love_jt_private.is_owner_id(auth.uid())))',
      target.schema_name, target.table_name
    );
  end loop;
end
$$;

-- Enable these two Postgres hooks in the hosted Supabase Auth settings.
create function love_jt_private.only_owner_access_token(event jsonb) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not love_jt_private.is_owner_id((event ->> 'user_id')::uuid) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'Este projeto foi encerrado.'
    ));
  end if;
  return jsonb_build_object('claims', event -> 'claims');
end;
$$;

create function love_jt_private.reject_new_account(event jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Os cadastros foram encerrados.'
  ));
$$;

revoke all on function love_jt_private.only_owner_access_token(jsonb), love_jt_private.reject_new_account(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function love_jt_private.only_owner_access_token(jsonb), love_jt_private.reject_new_account(jsonb)
  to supabase_auth_admin;
