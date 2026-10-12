-- Explicit owner action: reuse an existing automatic rule as a fixed schedule.
-- No automatic conversion, financial backfill, purchase edits or RLS changes.
begin;
create function public.schedule_finance_credit_recurring(p_rule_id uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare r public.finance_credit_recurring_rules; c public.finance_credit_cards;
 s public.finance_credit_fixed_schedules; p record; m date; tid uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select c0.* into c from public.finance_credit_cards c0 join public.finance_credit_recurring_rules r0 on r0.card_id=c0.id
  where r0.id=p_rule_id and r0.owner_user_id=auth.uid()::text and c0.owner_user_id=auth.uid()::text
   and public.is_room_member(r0.room_id) for update of c0;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
 select * into r from public.finance_credit_recurring_rules where id=p_rule_id for update;
 select * into s from public.finance_credit_fixed_schedules where recurring_rule_id=r.id;
 if not found then
  if not r.is_active then raise exception 'Cancelled recurrence' using errcode='PVC07'; end if;
  if not c.is_active then raise exception 'Archived card' using errcode='PVC03'; end if;
  insert into public.finance_credit_fixed_schedules(recurring_rule_id,card_id,owner_user_id,room_id,scope)
   values(r.id,c.id,r.owner_user_id,r.room_id,'personal') returning * into s;
  -- Only tracking is added. Reuse the original purchase snapshots, including
  -- the first charge whose date can differ from the rule's recurrence day.
  for p in select id from public.finance_credit_purchases where recurring_rule_id=r.id order by recurring_month,id loop
   perform public.sync_finance_credit_fixed(p.id);
  end loop;
 end if;
 m:=greatest(date_trunc('month',public.finance_credit_today())::date,date_trunc('month',r.starts_on)::date);
 perform public.ensure_finance_credit_fixed_month(r.room_id,m,'mine');
 select id into tid from public.finance_credit_fixed_tracking where recurring_rule_id=r.id and recurring_month=m;
 if not found then select id into tid from public.finance_credit_fixed_tracking where recurring_rule_id=r.id order by recurring_month desc limit 1; end if;
 return jsonb_build_object('rule',(to_jsonb(r)-'initial_input'-'request_key')||jsonb_build_object('fixed_scope',s.scope),
  'occurrence',public.finance_credit_tracking_json(tid),'result',null,'transaction',null);
end; $$;
revoke all on function public.schedule_finance_credit_recurring(uuid) from public,anon,authenticated;
grant execute on function public.schedule_finance_credit_recurring(uuid) to authenticated;
commit;
