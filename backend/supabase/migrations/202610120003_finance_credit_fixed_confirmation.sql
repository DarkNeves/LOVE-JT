-- Fixed credit schedules wait for explicit confirmation. Applied migrations/history stay intact.
begin;
alter table public.finance_credit_fixed_tracking alter column purchase_id drop not null,
 add constraint credit_fixed_confirmed_purchase check(tracking_status<>'confirmed' or purchase_id is not null);

create function public.guard_finance_credit_fixed_tracking() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.finance_credit_fixed_schedules s where s.recurring_rule_id=new.recurring_rule_id
  and s.owner_user_id=new.owner_user_id and s.room_id=new.room_id and s.scope=new.scope) then
  raise exception 'Invalid schedule context' using errcode='23514'; end if;
 if new.purchase_id is not null and not exists(select 1 from public.finance_credit_purchases p
  join public.finance_credit_fixed_schedules s on s.recurring_rule_id=p.recurring_rule_id
  where p.id=new.purchase_id and p.recurring_rule_id=new.recurring_rule_id and p.recurring_month=new.recurring_month
   and p.owner_user_id=new.owner_user_id and p.card_id=s.card_id and p.title=new.title
   and p.category_id=new.category_id and p.total_amount_cents=new.amount_cents and p.purchase_date=new.due_at) then
  raise exception 'Invalid tracking purchase' using errcode='23514'; end if;
 if tg_op='UPDATE' and old.purchase_id is not null and (new.purchase_id is distinct from old.purchase_id
  or (new.recurring_rule_id,new.recurring_month,new.room_id,new.owner_user_id,new.scope,new.title,new.category_id,new.amount_cents,new.due_day,new.due_at)
   is distinct from (old.recurring_rule_id,old.recurring_month,old.room_id,old.owner_user_id,old.scope,old.title,old.category_id,old.amount_cents,old.due_day,old.due_at)) then
  raise exception 'Materialized tracking history is immutable' using errcode='23514'; end if;
 return new;
end; $$;
create trigger credit_fixed_tracking_context before insert or update on public.finance_credit_fixed_tracking
 for each row execute function public.guard_finance_credit_fixed_tracking();

-- Same automatic engine, with only the explicit integrated-rule exclusion added.
create or replace function public.materialize_finance_credit_recurring_rule(p_rule_id uuid,p_as_of date) returns integer
language plpgsql security definer set search_path='' as $$
declare r public.finance_credit_recurring_rules; v public.finance_credit_recurring_versions; c public.finance_credit_cards;
 d date; result jsonb; n integer:=0; code text;
begin
 select c0.* into c from public.finance_credit_cards c0 join public.finance_credit_recurring_rules r0 on r0.card_id=c0.id
  where r0.id=p_rule_id and r0.owner_user_id=auth.uid()::text and public.is_room_member(r0.room_id) for update of c0;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
 select * into r from public.finance_credit_recurring_rules where id=p_rule_id for update;
 if not r.is_active or exists(select 1 from public.finance_credit_fixed_schedules where recurring_rule_id=r.id) then return 0; end if;
 while n<12 and r.next_month<=date_trunc('month',p_as_of)::date loop
  select * into v from public.finance_credit_recurring_versions where rule_id=r.id and effective_month<=r.next_month order by effective_month desc limit 1;
  d:=r.next_month+least(v.recurrence_day,extract(day from r.next_month+interval '1 month - 1 day')::integer)-1;
  if d>p_as_of then exit; end if;
  begin
   result:=public.create_finance_credit_purchase(c.id,v.title,v.category_id,v.amount_cents,d,1,'recurring:'||r.id::text||':'||r.next_month::text);
   update public.finance_credit_purchases set recurring_rule_id=r.id,recurring_month=r.next_month where id=(result->'purchase'->>'id')::uuid;
  exception when sqlstate 'PVC01' or sqlstate 'PVC03' or sqlstate 'PVC04' or check_violation then
   get stacked diagnostics code=returned_sqlstate;
   update public.finance_credit_recurring_rules set last_error=case code when 'PVC01' then 'limit' when 'PVC03' then 'archived' when 'PVC04' then 'closed' else 'category' end where id=r.id;
   return n;
  end;
  r.next_month:=(r.next_month+interval '1 month')::date; n:=n+1;
  update public.finance_credit_recurring_rules set next_month=r.next_month,last_error=null where id=r.id;
 end loop;
 return n;
end; $$;

create or replace function public.finance_credit_tracking_json(p_id uuid) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'fixed_expense_id',t.recurring_rule_id,'credit_recurring_rule_id',t.recurring_rule_id,
  'credit_purchase_id',t.purchase_id,'room_id',t.room_id,'owner_user_id',t.owner_user_id,'scope',t.scope,
  'month',t.recurring_month,'title',t.title,'category_id',t.category_id,'amount_cents',t.amount_cents,
  'due_day',t.due_day,'due_at',t.due_at,'currency','BRL','payment_method','credit_card','is_active',r.is_active,
  'tracking_status',t.tracking_status,'status',case when t.tracking_status='confirmed' then 'paid' else 'pending' end,
  'transaction_id',null,'paid_at',null,'card_name',case when t.owner_user_id=auth.uid()::text then c.name else null end,
  'definition',case when t.owner_user_id=auth.uid()::text then jsonb_build_object(
   'id',r.id,'room_id',r.room_id,'owner_user_id',r.owner_user_id,'scope',t.scope,'title',r.title,
   'category_id',r.category_id,'amount_cents',r.amount_cents,'due_day',r.recurrence_day,'start_month',date_trunc('month',r.starts_on)::date,
   'credit_recurring_rule',(to_jsonb(r)-'initial_input'-'request_key')||jsonb_build_object('fixed_scope',t.scope)) else null end)
 from public.finance_credit_fixed_tracking t join public.finance_credit_recurring_rules r on r.id=t.recurring_rule_id
 join public.finance_credit_cards c on c.id=r.card_id where t.id=p_id;
$$;

create function public.ensure_finance_credit_fixed_month(p_room_id text,p_month date,p_view text) returns void
 language plpgsql security definer set search_path='' as $$
declare snapshot_rule_id uuid;
begin
 -- Serialize snapshot creation with future-version refresh, including shared readers.
 -- No card/rule locks are acquired after these locks, preserving the purchase lock order.
 for snapshot_rule_id in select s.recurring_rule_id from public.finance_credit_fixed_schedules s
  join public.finance_credit_recurring_rules r on r.id=s.recurring_rule_id
  where s.room_id=p_room_id and r.is_active and p_month>=date_trunc('month',r.starts_on)::date
   and ((p_view='mine' and s.owner_user_id=auth.uid()::text) or (p_view='couple' and s.scope='couple'))
  order by s.recurring_rule_id loop
  perform pg_advisory_xact_lock(hashtextextended('fixed-version:'||snapshot_rule_id::text,0));
 end loop;
 insert into public.finance_credit_fixed_tracking(recurring_rule_id,recurring_month,room_id,owner_user_id,scope,
  title,category_id,amount_cents,due_day,due_at)
 select r.id,p_month,s.room_id,s.owner_user_id,s.scope,v.title,v.category_id,v.amount_cents,v.recurrence_day,
  public.finance_fixed_due_date(p_month,v.recurrence_day)
 from public.finance_credit_fixed_schedules s join public.finance_credit_recurring_rules r on r.id=s.recurring_rule_id
 join lateral(select * from public.finance_credit_recurring_versions where rule_id=r.id and effective_month<=p_month
  order by effective_month desc limit 1) v on true
 where s.room_id=p_room_id and r.is_active and p_month>=date_trunc('month',r.starts_on)::date
  and ((p_view='mine' and s.owner_user_id=auth.uid()::text) or (p_view='couple' and s.scope='couple'))
 on conflict(recurring_rule_id,recurring_month) do nothing;
end; $$;

create or replace function public.create_finance_credit_fixed(p_room_id text,p_scope text,p_card_id uuid,p_title text,
 p_category_id uuid,p_amount_cents bigint,p_starts_on date,p_recurrence_day integer,p_request_key text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare r public.finance_credit_recurring_rules; c public.finance_credit_cards; s public.finance_credit_fixed_schedules;
 input jsonb; m date; tid uuid;
begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 if p_scope is null or p_scope not in ('personal','couple') or p_request_key is null
  or char_length(btrim(p_request_key)) not between 1 and 200 or p_starts_on is null
  or p_starts_on not between date '1000-01-01' and date '9999-12-31'
  or p_recurrence_day is null or p_recurrence_day not between 1 and 31 then raise exception 'Invalid schedule' using errcode='23514'; end if;
 perform pg_advisory_xact_lock(hashtextextended('recurring:'||auth.uid()::text||':'||btrim(p_request_key),0));
 select * into c from public.finance_credit_cards where id=p_card_id and room_id=p_room_id and owner_user_id=auth.uid()::text for update;
 if not found then raise exception 'Card not found' using errcode='P0002'; end if;
 if p_scope='couple' and not exists(select 1 from public.finance_categories where id=p_category_id
  and (room_id is null or (room_id=p_room_id and scope='couple'))) then raise exception 'Shared category required' using errcode='23514'; end if;
 input:=jsonb_build_array(p_card_id,btrim(p_title),p_category_id,p_amount_cents,p_starts_on,p_recurrence_day);
 select * into r from public.finance_credit_recurring_rules where owner_user_id=auth.uid()::text and request_key=btrim(p_request_key);
 if found then
  select * into s from public.finance_credit_fixed_schedules where recurring_rule_id=r.id;
  if not found or s.scope<>p_scope or s.room_id<>p_room_id or r.initial_input is distinct from input then
   raise exception 'Conflicting attempt' using errcode='PVC02'; end if;
 else
  if not c.is_active then raise exception 'Archived card' using errcode='PVC03'; end if;
  m:=date_trunc('month',p_starts_on)::date;
  insert into public.finance_credit_recurring_rules(room_id,owner_user_id,card_id,title,category_id,amount_cents,
   recurrence_day,starts_on,next_month,request_key,initial_input,effective_month)
  values(p_room_id,auth.uid()::text,c.id,btrim(p_title),p_category_id,p_amount_cents,p_recurrence_day,p_starts_on,m,btrim(p_request_key),input,m)
  returning * into r;
  insert into public.finance_credit_recurring_versions values(r.id,m,c.id,r.owner_user_id,r.title,r.category_id,r.amount_cents,r.recurrence_day);
  insert into public.finance_credit_fixed_schedules values(r.id,c.id,r.owner_user_id,p_room_id,p_scope);
  insert into public.finance_credit_fixed_tracking(recurring_rule_id,recurring_month,room_id,owner_user_id,scope,
   title,category_id,amount_cents,due_day,due_at)
  values(r.id,m,p_room_id,r.owner_user_id,p_scope,r.title,r.category_id,r.amount_cents,r.recurrence_day,
   public.finance_fixed_due_date(m,r.recurrence_day));
 end if;
 select id into tid from public.finance_credit_fixed_tracking where recurring_rule_id=r.id and recurring_month=date_trunc('month',r.starts_on)::date;
 return jsonb_build_object('rule',(to_jsonb(r)-'initial_input'-'request_key')||jsonb_build_object('fixed_scope',p_scope),
  'occurrence',public.finance_credit_tracking_json(tid),'result',null,'transaction',null);
end; $$;

-- Attach a real purchase to a pre-existing pending snapshot, without rewriting history.
create or replace function public.sync_finance_credit_fixed(p_purchase_id uuid) returns void
 language plpgsql security definer set search_path='' as $$
declare p public.finance_credit_purchases; s public.finance_credit_fixed_schedules; v public.finance_credit_recurring_versions;
begin
 select * into p from public.finance_credit_purchases where id=p_purchase_id;
 select * into s from public.finance_credit_fixed_schedules where recurring_rule_id=p.recurring_rule_id;
 if not found then return; end if;
 if p.owner_user_id<>s.owner_user_id or p.card_id<>s.card_id then raise exception 'Invalid recurring link' using errcode='23514'; end if;
 select * into v from public.finance_credit_recurring_versions where rule_id=p.recurring_rule_id
  and effective_month<=p.recurring_month order by effective_month desc limit 1;
 insert into public.finance_credit_fixed_tracking(recurring_rule_id,purchase_id,recurring_month,room_id,owner_user_id,
  scope,title,category_id,amount_cents,due_day,due_at)
 values(p.recurring_rule_id,p.id,p.recurring_month,s.room_id,s.owner_user_id,s.scope,p.title,p.category_id,
  p.total_amount_cents,v.recurrence_day,p.purchase_date)
 on conflict(recurring_rule_id,recurring_month) do update set purchase_id=excluded.purchase_id
  where public.finance_credit_fixed_tracking.purchase_id is null;
 if s.scope='couple' then perform public.finance_shared_credit_bridge(p.id,s.room_id); end if;
end; $$;

create or replace function public.list_finance_integrated_scheduled(p_room_id text,p_month date,p_view text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare cash jsonb; credit jsonb;
begin
 cash:=public.list_finance_fixed_occurrences(p_room_id,p_month,p_view);
 perform public.ensure_room_credit_recurring(p_room_id); -- common recurrences only; fixed rules are excluded above
 perform public.ensure_finance_credit_fixed_month(p_room_id,p_month,p_view);
 select coalesce(jsonb_agg(public.finance_credit_tracking_json(id) order by due_at,id),'[]') into credit
 from public.finance_credit_fixed_tracking where room_id=p_room_id and recurring_month=p_month
  and ((p_view='mine' and owner_user_id=auth.uid()::text) or (p_view='couple' and scope='couple'));
 return cash||credit;
end; $$;

create function public.refresh_finance_credit_fixed_version() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.finance_credit_fixed_schedules where recurring_rule_id=new.rule_id) then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended('fixed-version:'||new.rule_id::text,0));
 update public.finance_credit_fixed_tracking t set title=v.title,category_id=v.category_id,amount_cents=v.amount_cents,
  due_day=v.recurrence_day,due_at=public.finance_fixed_due_date(t.recurring_month,v.recurrence_day)
 from public.finance_credit_recurring_versions v where t.recurring_rule_id=new.rule_id and t.purchase_id is null
  and t.tracking_status='pending' and t.recurring_month>=new.effective_month
  and t.recurring_month>date_trunc('month',public.finance_credit_today())::date and v.rule_id=t.recurring_rule_id
  and v.effective_month=(select max(v2.effective_month) from public.finance_credit_recurring_versions v2
   where v2.rule_id=t.recurring_rule_id and v2.effective_month<=t.recurring_month);
 return new;
end; $$;
create trigger credit_fixed_future_version after insert or update on public.finance_credit_recurring_versions
 for each row execute function public.refresh_finance_credit_fixed_version();

create or replace function public.confirm_finance_credit_tracking(p_tracking_id uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare t public.finance_credit_fixed_tracking; r public.finance_credit_recurring_rules; c public.finance_credit_cards;
 p public.finance_credit_purchases; result jsonb; created boolean:=false; transaction jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('fixed-confirm:'||p_tracking_id::text,0));
 select c0.* into c from public.finance_credit_fixed_tracking t0
 join public.finance_credit_fixed_schedules s on s.recurring_rule_id=t0.recurring_rule_id
 join public.finance_credit_cards c0 on c0.id=s.card_id
 where t0.id=p_tracking_id and t0.owner_user_id=auth.uid()::text and c0.owner_user_id=auth.uid()::text
  and c0.room_id=t0.room_id and public.is_room_member(t0.room_id) for update of c0;
 if not found then raise exception 'Tracking not found' using errcode='P0002'; end if;
 select r0.* into r from public.finance_credit_recurring_rules r0 join public.finance_credit_fixed_tracking t0 on t0.recurring_rule_id=r0.id
 where t0.id=p_tracking_id for update of r0;
 select * into t from public.finance_credit_fixed_tracking where id=p_tracking_id for update;
 if t.tracking_status<>'confirmed' and (t.due_at>public.finance_credit_today()
  or t.recurring_month>date_trunc('month',public.finance_credit_today())::date) then
  raise exception 'Future charge cannot be confirmed' using errcode='23514'; end if;
 select * into p from public.finance_credit_purchases where recurring_rule_id=t.recurring_rule_id and recurring_month=t.recurring_month;
 if not found then
  if t.tracking_status='confirmed' or t.purchase_id is not null then raise exception 'Invalid tracking link' using errcode='23514'; end if;
  if not r.is_active then raise exception 'Cancelled recurrence' using errcode='PVC07'; end if;
  result:=public.create_finance_credit_purchase(c.id,t.title,t.category_id,t.amount_cents,t.due_at,1,
   'recurring:'||r.id::text||':'||t.recurring_month::text);
  update public.finance_credit_purchases set recurring_rule_id=r.id,recurring_month=t.recurring_month
   where id=(result->'purchase'->>'id')::uuid returning * into p;
  created:=true;
 else
  if p.card_id<>c.id or p.owner_user_id<>t.owner_user_id or (t.purchase_id is not null and t.purchase_id<>p.id) then
   raise exception 'Invalid existing purchase' using errcode='23514'; end if;
  perform public.sync_finance_credit_fixed(p.id);
 end if;
 update public.finance_credit_fixed_tracking set purchase_id=p.id,tracking_status='confirmed',confirmed_by=t.owner_user_id,
  confirmed_at=coalesce(confirmed_at,clock_timestamp()) where id=t.id;
 if created then update public.finance_credit_recurring_rules set next_month=greatest(next_month,(t.recurring_month+interval '1 month')::date),last_error=null where id=r.id; end if;
 result:=public.finance_credit_purchase_result(p);
 select to_jsonb(ft) into transaction from public.finance_transactions ft where ft.credit_purchase_id=p.id;
 return jsonb_build_object('occurrence',public.finance_credit_tracking_json(t.id),'result',result,'transaction',transaction,'created',created);
end; $$;

revoke all on function public.guard_finance_credit_fixed_tracking(),public.ensure_finance_credit_fixed_month(text,date,text),
 public.refresh_finance_credit_fixed_version(),public.materialize_finance_credit_recurring_rule(uuid,date),
 public.sync_finance_credit_fixed(uuid),public.finance_credit_tracking_json(uuid) from public,anon,authenticated;
revoke all on function public.create_finance_credit_fixed(text,text,uuid,text,uuid,bigint,date,integer,text),
 public.list_finance_integrated_scheduled(text,date,text),public.confirm_finance_credit_tracking(uuid) from public,anon,authenticated;
grant execute on function public.create_finance_credit_fixed(text,text,uuid,text,uuid,bigint,date,integer,text),
 public.list_finance_integrated_scheduled(text,date,text),public.confirm_finance_credit_tracking(uuid) to authenticated;
commit;
