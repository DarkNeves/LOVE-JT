-- Love JT: neutral dark surfaces, shared-note Web Push deduplication, and couple monthly goals.
-- Safe additive migration; existing couple and user data is preserved.

create extension if not exists pgcrypto;

alter table public.users
  add column if not exists dark_background_style text not null default 'dark';

alter table public.users
  drop constraint if exists users_dark_background_style_check;

alter table public.users
  add constraint users_dark_background_style_check
    check (dark_background_style in ('black', 'dark', 'gray'));

create table if not exists public.note_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.couple_notes(id) on delete cascade,
  note_updated_at timestamptz not null,
  recipient_user_id text not null references public.users(user_id) on delete cascade,
  subscription_id uuid not null references public.user_web_push_subscriptions(id) on delete cascade,
  sent_at timestamptz not null default now(),
  unique (note_id, note_updated_at, subscription_id)
);

create index if not exists note_push_deliveries_sent_idx
  on public.note_push_deliveries (sent_at);

alter table public.note_push_deliveries enable row level security;
revoke all on table public.note_push_deliveries from anon, authenticated;
grant select, insert, update, delete on table public.note_push_deliveries to service_role;

create table if not exists public.couple_monthly_goals (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete cascade,
  goal_month date not null check (goal_month = date_trunc('month', goal_month)::date),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  chosen_option text check (chosen_option is null or char_length(btrim(chosen_option)) between 1 and 120),
  created_by text not null references public.users(user_id) on delete restrict,
  spun_by text references public.users(user_id) on delete restrict,
  spun_at timestamptz,
  completion_date date,
  completion_caption text check (completion_caption is null or char_length(completion_caption) <= 500),
  completed_by text references public.users(user_id) on delete restrict,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, goal_month),
  check ((chosen_option is null and spun_at is null and spun_by is null) or (chosen_option is not null and spun_at is not null and spun_by is not null)),
  check ((completed_at is null and completion_date is null and completed_by is null) or (completed_at is not null and completion_date is not null and completed_by is not null))
);

create index if not exists couple_monthly_goals_room_month_idx
  on public.couple_monthly_goals (room_id, goal_month desc);

create table if not exists public.couple_monthly_goal_photos (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.couple_monthly_goals(id) on delete cascade,
  media_url text not null check (media_url ~ '^https://'),
  cloudinary_public_id text,
  display_order smallint not null check (display_order between 0 and 9),
  created_at timestamptz not null default now(),
  unique (goal_id, display_order)
);

create index if not exists couple_monthly_goal_photos_goal_idx
  on public.couple_monthly_goal_photos (goal_id, display_order);

alter table public.couple_monthly_goals enable row level security;
alter table public.couple_monthly_goal_photos enable row level security;

revoke all on table public.couple_monthly_goals from anon, authenticated;
revoke all on table public.couple_monthly_goal_photos from anon, authenticated;
grant select on table public.couple_monthly_goals to authenticated;
grant select on table public.couple_monthly_goal_photos to authenticated;
grant select, insert, update, delete on table public.couple_monthly_goals to service_role;
grant select, insert, update, delete on table public.couple_monthly_goal_photos to service_role;

drop policy if exists couple_monthly_goals_select_members on public.couple_monthly_goals;
create policy couple_monthly_goals_select_members
  on public.couple_monthly_goals for select to authenticated
  using (exists (
    select 1 from public.room r
    where r.room_id = couple_monthly_goals.room_id
      and (r.user_1 = auth.uid()::text or r.user_2 = auth.uid()::text)
  ));

drop policy if exists couple_monthly_goal_photos_select_members on public.couple_monthly_goal_photos;
create policy couple_monthly_goal_photos_select_members
  on public.couple_monthly_goal_photos for select to authenticated
  using (exists (
    select 1
    from public.couple_monthly_goals goal
    join public.room r on r.room_id = goal.room_id
    where goal.id = couple_monthly_goal_photos.goal_id
      and (r.user_1 = auth.uid()::text or r.user_2 = auth.uid()::text)
  ));

create or replace function public.couple_current_month(p_room_id text)
returns date
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  room_timezone text;
begin
  select coalesce(u.timezone, 'UTC') into room_timezone
  from public.room r
  left join public.users u on u.user_id = r.user_1
  where r.room_id = p_room_id
    and (r.user_1 = auth.uid()::text or r.user_2 = auth.uid()::text);
  if room_timezone is null then
    raise exception 'User is not a member of this room' using errcode = '42501';
  end if;
  begin
    return date_trunc('month', current_timestamp at time zone room_timezone)::date;
  exception when invalid_parameter_value then
    return date_trunc('month', current_timestamp at time zone 'UTC')::date;
  end;
end;
$$;

create or replace function public.set_current_monthly_goal_options(p_room_id text, p_options jsonb)
returns public.couple_monthly_goals
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  current_month date;
  clean_options jsonb := '[]'::jsonb;
  option_value text;
  normalized_value text;
  normalized_seen text[] := array[]::text[];
  saved_goal public.couple_monthly_goals;
begin
  if actor_id is null or not exists (
    select 1 from public.room r where r.room_id = p_room_id and (r.user_1 = actor_id or r.user_2 = actor_id)
  ) then raise exception 'User is not a member of this room' using errcode = '42501'; end if;
  if p_options is null or jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) > 5 then
    raise exception 'Monthly goal options must be an array with at most five entries' using errcode = '22023';
  end if;
  for option_value in select jsonb_array_elements_text(p_options) loop
    option_value := regexp_replace(btrim(option_value), '\s+', ' ', 'g');
    normalized_value := translate(
      lower(option_value),
      'áàâãäéèêëíìîïóòôõöúùûüçñ',
      'aaaaaeeeeiiiiooooouuuucn'
    );
    if option_value = '' or char_length(option_value) > 120 then
      raise exception 'Each option must contain between 1 and 120 characters' using errcode = '22023';
    end if;
    if normalized_value = any(normalized_seen) then
      raise exception 'Monthly goal options must be unique' using errcode = '22023';
    end if;
    normalized_seen := array_append(normalized_seen, normalized_value);
    clean_options := clean_options || jsonb_build_array(option_value);
  end loop;
  current_month := public.couple_current_month(p_room_id);
  insert into public.couple_monthly_goals (room_id, goal_month, options, created_by)
  values (p_room_id, current_month, clean_options, actor_id)
  on conflict (room_id, goal_month) do update
    set options = excluded.options, updated_at = now()
    where couple_monthly_goals.chosen_option is null
  returning * into saved_goal;
  if saved_goal.id is null then
    raise exception 'The monthly goal is already locked' using errcode = '55000';
  end if;
  return saved_goal;
end;
$$;

create or replace function public.spin_current_monthly_goal(p_room_id text)
returns public.couple_monthly_goals
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  current_month date;
  goal public.couple_monthly_goals;
  option_count integer;
begin
  if actor_id is null or not exists (
    select 1 from public.room r where r.room_id = p_room_id and (r.user_1 = actor_id or r.user_2 = actor_id)
  ) then raise exception 'User is not a member of this room' using errcode = '42501'; end if;
  current_month := public.couple_current_month(p_room_id);
  select * into goal from public.couple_monthly_goals
  where room_id = p_room_id and goal_month = current_month for update;
  if goal.id is null then raise exception 'Add options before spinning' using errcode = '55000'; end if;
  if goal.chosen_option is not null then return goal; end if;
  option_count := jsonb_array_length(goal.options);
  if option_count < 2 then raise exception 'At least two options are required' using errcode = '22023'; end if;
  update public.couple_monthly_goals
  set chosen_option = goal.options ->> floor(random() * option_count)::integer,
      spun_by = actor_id,
      spun_at = now(),
      updated_at = now()
  where id = goal.id returning * into goal;
  return goal;
end;
$$;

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
begin
  if actor_id is null or not exists (
    select 1 from public.room r where r.room_id = p_room_id and (r.user_1 = actor_id or r.user_2 = actor_id)
  ) then raise exception 'User is not a member of this room' using errcode = '42501'; end if;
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
  if char_length(coalesce(p_caption, '')) > 500 then raise exception 'Caption is too long' using errcode = '22023'; end if;
  if p_photos is null or jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) not between 1 and 10 then
    raise exception 'Between one and ten completion photos are required' using errcode = '22023';
  end if;
  current_month := public.couple_current_month(p_room_id);
  select * into goal from public.couple_monthly_goals
  where room_id = p_room_id and goal_month = current_month for update;
  if goal.id is null or goal.chosen_option is null then raise exception 'Spin the monthly goal first' using errcode = '55000'; end if;
  if goal.completed_at is not null then return goal; end if;
  for photo in select value from jsonb_array_elements(p_photos) loop
    if coalesce(photo ->> 'media_url', '') !~ '^https://' then
      raise exception 'Completion photo URL is invalid' using errcode = '22023';
    end if;
    insert into public.couple_monthly_goal_photos (goal_id, media_url, cloudinary_public_id, display_order)
    values (goal.id, photo ->> 'media_url', nullif(photo ->> 'cloudinary_public_id', ''), photo_index);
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

revoke all on function public.couple_current_month(text) from public, anon;
revoke all on function public.set_current_monthly_goal_options(text, jsonb) from public, anon;
revoke all on function public.spin_current_monthly_goal(text) from public, anon;
revoke all on function public.complete_current_monthly_goal(text, date, text, jsonb) from public, anon;
grant execute on function public.couple_current_month(text) to authenticated;
grant execute on function public.set_current_monthly_goal_options(text, jsonb) to authenticated;
grant execute on function public.spin_current_monthly_goal(text) to authenticated;
grant execute on function public.complete_current_monthly_goal(text, date, text, jsonb) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.couple_monthly_goals;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.couple_monthly_goal_photos;
exception when duplicate_object then null;
end $$;
