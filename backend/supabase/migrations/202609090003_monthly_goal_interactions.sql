create table if not exists public.couple_monthly_goal_interactions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.couple_monthly_goals(id) on delete cascade,
  user_id text not null references public.users(user_id) on delete cascade,
  liked boolean not null default false,
  favorited boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint couple_monthly_goal_interactions_goal_user_key unique (goal_id, user_id)
);

alter table public.couple_monthly_goal_interactions enable row level security;

grant select on table public.couple_monthly_goal_interactions to authenticated;
grant select, insert, update, delete on table public.couple_monthly_goal_interactions to service_role;

drop policy if exists couple_monthly_goal_interactions_select_members on public.couple_monthly_goal_interactions;
create policy couple_monthly_goal_interactions_select_members
  on public.couple_monthly_goal_interactions for select to authenticated
  using (exists (
    select 1
    from public.couple_monthly_goals goal
    join public.room r on r.room_id = goal.room_id
    where goal.id = couple_monthly_goal_interactions.goal_id
      and (r.user_1 = auth.uid()::text or r.user_2 = auth.uid()::text)
  ));

create or replace function public.set_monthly_goal_interaction(
  p_goal_id uuid,
  p_liked boolean,
  p_favorited boolean
)
returns public.couple_monthly_goal_interactions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  saved_interaction public.couple_monthly_goal_interactions;
begin
  if actor_id is null or not exists (
    select 1
    from public.couple_monthly_goals goal
    join public.room r on r.room_id = goal.room_id
    where goal.id = p_goal_id
      and (r.user_1 = actor_id or r.user_2 = actor_id)
  ) then
    raise exception 'User is not a member of this monthly goal room' using errcode = '42501';
  end if;

  insert into public.couple_monthly_goal_interactions (goal_id, user_id, liked, favorited)
  values (p_goal_id, actor_id, coalesce(p_liked, false), coalesce(p_favorited, false))
  on conflict (goal_id, user_id) do update
    set liked = excluded.liked,
        favorited = excluded.favorited,
        updated_at = now()
  returning * into saved_interaction;

  return saved_interaction;
end;
$$;

revoke all on function public.set_monthly_goal_interaction(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_monthly_goal_interaction(uuid, boolean, boolean) to authenticated;
