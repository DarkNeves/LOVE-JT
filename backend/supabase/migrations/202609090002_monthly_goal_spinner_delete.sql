create or replace function public.delete_monthly_goal(p_goal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_id text := auth.uid()::text;
  goal public.couple_monthly_goals;
begin
  select * into goal
  from public.couple_monthly_goals
  where id = p_goal_id
  for update;

  if goal.id is null then
    raise exception 'Monthly goal not found' using errcode = 'P0002';
  end if;
  if actor_id is null or not exists (
    select 1 from public.room r
    where r.room_id = goal.room_id
      and (r.user_1 = actor_id or r.user_2 = actor_id)
  ) then
    raise exception 'User is not a member of this room' using errcode = '42501';
  end if;
  if goal.spun_by is distinct from actor_id then
    raise exception 'Only the user who spun this wheel can delete the monthly goal' using errcode = '42501';
  end if;

  delete from public.couple_monthly_goals where id = goal.id;
  return goal.id;
end;
$$;

revoke all on function public.delete_monthly_goal(uuid) from public, anon;
grant execute on function public.delete_monthly_goal(uuid) to authenticated;
