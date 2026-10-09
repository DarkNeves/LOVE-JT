-- Recurrences reuse the existing atomic purchase RPC. Applied migrations stay untouched.
begin;
create table public.finance_credit_recurring_rules (
  id uuid primary key default gen_random_uuid(), room_id text not null references public.room(room_id),
  owner_user_id text not null default auth.uid()::text, card_id uuid not null,
  title text not null check(char_length(btrim(title)) between 1 and 160),
  category_id uuid not null references public.finance_categories(id),
  amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
  recurrence_day integer not null check(recurrence_day between 1 and 31),
  starts_on date not null check(starts_on between date '1000-01-01' and date '9999-12-31'),
  next_month date not null check(extract(day from next_month)=1),
  is_active boolean not null default true, cancelled_at timestamptz,
  request_key text not null check(char_length(request_key) between 1 and 200), initial_input jsonb not null,
  last_error text check(last_error in ('limit','archived','closed','category')), effective_month date not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(card_id,owner_user_id) references public.finance_credit_cards(id,owner_user_id),
  unique(id,card_id,owner_user_id), unique(owner_user_id,request_key),
  check((is_active and cancelled_at is null) or (not is_active and cancelled_at is not null))
);
-- Append-only snapshots prevent later edits from changing unmaterialized past months.
create table public.finance_credit_recurring_versions (
  rule_id uuid not null references public.finance_credit_recurring_rules(id), effective_month date not null,
  card_id uuid not null, owner_user_id text not null, title text not null,
  category_id uuid not null references public.finance_categories(id), amount_cents bigint not null,
  recurrence_day integer not null check(recurrence_day between 1 and 31),
  primary key(rule_id,effective_month),
  foreign key(rule_id,card_id,owner_user_id) references public.finance_credit_recurring_rules(id,card_id,owner_user_id)
);
alter table public.finance_credit_purchases add column recurring_rule_id uuid,
  add column recurring_month date,
  add constraint finance_credit_purchase_recurring_fk foreign key(recurring_rule_id,card_id,owner_user_id)
    references public.finance_credit_recurring_rules(id,card_id,owner_user_id),
  add constraint finance_credit_purchase_recurring_check check(
    (recurring_rule_id is null and recurring_month is null) or
    (recurring_rule_id is not null and recurring_month is not null and extract(day from recurring_month)=1 and installment_count=1)),
  add constraint finance_credit_purchase_recurring_unique unique(recurring_rule_id,recurring_month);
create index finance_credit_recurring_card_idx on public.finance_credit_recurring_rules(card_id,is_active,next_month);
alter table public.finance_credit_recurring_rules enable row level security;
alter table public.finance_credit_recurring_versions enable row level security;
revoke all on public.finance_credit_recurring_rules,public.finance_credit_recurring_versions from public,anon,authenticated;
grant select on public.finance_credit_recurring_rules,public.finance_credit_recurring_versions to authenticated;
create policy credit_recurring_owner on public.finance_credit_recurring_rules for select to authenticated
 using(owner_user_id=auth.uid()::text and public.is_room_member(room_id));
create policy credit_recurring_version_owner on public.finance_credit_recurring_versions for select to authenticated
 using(owner_user_id=auth.uid()::text and exists(select 1 from public.finance_credit_recurring_rules r where r.id=rule_id));
create trigger credit_recurring_category before insert or update on public.finance_credit_recurring_rules
 for each row execute function public.validate_finance_credit_category();
create trigger credit_recurring_version_category before insert or update on public.finance_credit_recurring_versions
 for each row execute function public.validate_finance_credit_category();
create trigger credit_recurring_touch before update on public.finance_credit_recurring_rules
 for each row execute function public.touch_user_profile_updated_at();

create function public.create_finance_credit_recurring(p_card_id uuid,p_title text,p_category_id uuid,p_amount_cents bigint,
 p_starts_on date,p_recurrence_day integer,p_request_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.finance_credit_cards; r public.finance_credit_recurring_rules; result jsonb; input jsonb; m date;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_recurrence_day is null or p_recurrence_day not between 1 and 31 or p_request_key is null
   or char_length(btrim(p_request_key)) not between 1 and 200 then raise exception 'Invalid recurrence' using errcode='23514'; end if;
 perform pg_advisory_xact_lock(hashtextextended('recurring:'||auth.uid()::text||':'||btrim(p_request_key),0));
 select * into c from public.finance_credit_cards where id=p_card_id and owner_user_id=auth.uid()::text
   and public.is_room_member(room_id) for update;
 if not found then raise exception 'Card not found' using errcode='P0002'; end if;
 input:=jsonb_build_array(p_card_id,btrim(p_title),p_category_id,p_amount_cents,p_starts_on,p_recurrence_day);
 select * into r from public.finance_credit_recurring_rules where owner_user_id=auth.uid()::text and request_key=btrim(p_request_key);
 if found then
   if r.initial_input is distinct from input then raise exception 'Conflicting attempt' using errcode='PVC02'; end if;
   select public.finance_credit_purchase_result(p) into result from public.finance_credit_purchases p
     where p.recurring_rule_id=r.id and p.recurring_month=date_trunc('month',r.starts_on)::date;
   return jsonb_build_object('rule',to_jsonb(r)-'initial_input'-'request_key','result',result);
 end if;
 m:=date_trunc('month',p_starts_on)::date;
 insert into public.finance_credit_recurring_rules(room_id,owner_user_id,card_id,title,category_id,amount_cents,recurrence_day,
  starts_on,next_month,request_key,initial_input,effective_month)
 values(c.room_id,auth.uid()::text,c.id,btrim(p_title),p_category_id,p_amount_cents,p_recurrence_day,p_starts_on,
  (m+interval '1 month')::date,btrim(p_request_key),input,m) returning * into r;
 insert into public.finance_credit_recurring_versions values(r.id,m,c.id,r.owner_user_id,r.title,r.category_id,r.amount_cents,r.recurrence_day);
 result:=public.create_finance_credit_purchase(c.id,r.title,r.category_id,r.amount_cents,p_starts_on,1,'recurring:'||r.id::text||':'||m::text);
 update public.finance_credit_purchases set recurring_rule_id=r.id,recurring_month=m where id=(result->'purchase'->>'id')::uuid;
 select public.finance_credit_purchase_result(p) into result from public.finance_credit_purchases p where id=(result->'purchase'->>'id')::uuid;
 return jsonb_build_object('rule',to_jsonb(r)-'initial_input'-'request_key','result',result);
end; $$;

-- Internal bounded catch-up. Lock card BEFORE rule, matching purchase/create/edit lock order.
create function public.materialize_finance_credit_recurring_rule(p_rule_id uuid,p_as_of date) returns integer
language plpgsql security definer set search_path='' as $$
declare r public.finance_credit_recurring_rules; v public.finance_credit_recurring_versions; c public.finance_credit_cards;
 d date; result jsonb; n integer:=0; code text;
begin
 select c0.* into c from public.finance_credit_cards c0 join public.finance_credit_recurring_rules r0 on r0.card_id=c0.id
  where r0.id=p_rule_id and r0.owner_user_id=auth.uid()::text and public.is_room_member(r0.room_id) for update of c0;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
 select * into r from public.finance_credit_recurring_rules where id=p_rule_id for update;
 if not r.is_active then return 0; end if;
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

create function public.ensure_finance_credit_recurring(p_card_id uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare r record; n integer:=0;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.finance_credit_cards where id=p_card_id and owner_user_id=auth.uid()::text and public.is_room_member(room_id)) then
  raise exception 'Card not found' using errcode='P0002'; end if;
 for r in select id from public.finance_credit_recurring_rules where card_id=p_card_id and is_active order by id loop
  n:=n+public.materialize_finance_credit_recurring_rule(r.id,current_date);
 end loop;
 return n;
end; $$;

create function public.edit_finance_credit_recurring(p_rule_id uuid,p_title text,p_category_id uuid,p_amount_cents bigint,p_recurrence_day integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.finance_credit_recurring_rules; m date;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 perform 1 from public.finance_credit_cards c join public.finance_credit_recurring_rules r0 on r0.card_id=c.id
  where r0.id=p_rule_id and r0.owner_user_id=auth.uid()::text and public.is_room_member(r0.room_id) for update of c;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
 select * into r from public.finance_credit_recurring_rules where id=p_rule_id for update;
 if not r.is_active then raise exception 'Cancelled recurrence' using errcode='PVC07'; end if;
 m:=greatest((date_trunc('month',current_date)+interval '1 month')::date,r.next_month);
 update public.finance_credit_recurring_rules set title=btrim(p_title),category_id=p_category_id,amount_cents=p_amount_cents,
  recurrence_day=p_recurrence_day,effective_month=m,last_error=null where id=r.id returning * into r;
 -- Repeated edits before the effective month replace only the not-yet-effective snapshot.
 insert into public.finance_credit_recurring_versions values(r.id,m,r.card_id,r.owner_user_id,r.title,r.category_id,r.amount_cents,r.recurrence_day)
  on conflict(rule_id,effective_month) do update set title=excluded.title,category_id=excluded.category_id,
   amount_cents=excluded.amount_cents,recurrence_day=excluded.recurrence_day;
 return to_jsonb(r)-'initial_input'-'request_key';
end; $$;

create function public.cancel_finance_credit_recurring(p_rule_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.finance_credit_recurring_rules;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 perform 1 from public.finance_credit_cards c join public.finance_credit_recurring_rules r0 on r0.card_id=c.id
  where r0.id=p_rule_id and r0.owner_user_id=auth.uid()::text and public.is_room_member(r0.room_id) for update of c;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
 update public.finance_credit_recurring_rules set is_active=false,cancelled_at=coalesce(cancelled_at,now()),last_error=null where id=p_rule_id returning * into r;
 return to_jsonb(r)-'initial_input'-'request_key';
end; $$;

create function public.get_finance_credit_future(p_card_id uuid,p_date date,p_offset integer default 0,p_horizon integer default 3) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.finance_credit_cards; cycle jsonb; current_month date; m date; rows jsonb:='[]'; invoices jsonb;
 projected jsonb; confirmed numeric; predicted numeric; future_total numeric; commitments bigint; k integer;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_offset is null or p_offset not between 0 and 117 or p_horizon is null or p_horizon not between 1 and 3
  or p_date is null or p_date not between date '1000-01-01' and date '9990-12-31' then raise exception 'Invalid horizon' using errcode='23514'; end if;
 select * into c from public.finance_credit_cards where id=p_card_id and owner_user_id=auth.uid()::text and public.is_room_member(room_id);
 if not found then raise exception 'Card not found' using errcode='P0002'; end if;
 cycle:=public.finance_credit_cycle(p_date,c.closing_day,c.due_day,0);
 current_month:=date_trunc('month',(cycle->>'closes_on')::date)::date;
 select coalesce(sum(amount_cents),0) into future_total from public.finance_credit_installments where card_id=c.id and competence_date>current_month;
 for k in 1..p_horizon loop
  m:=(current_month+(p_offset+k)*interval '1 month')::date;
  select coalesce(sum(i.amount_cents),0),count(i.id) into confirmed,commitments
   from public.finance_credit_installments i where card_id=c.id and competence_date=m;
  select coalesce(jsonb_agg(to_jsonb(q) order by closes_on,due_on),'[]') into invoices from (
   select v.id,v.closes_on,v.due_on,coalesce(sum(i.amount_cents),0)::text as amount_cents,count(i.id) as commitments
    from public.finance_credit_invoices v join public.finance_credit_installments i on i.invoice_id=v.id
    where v.card_id=c.id and i.competence_date=m group by v.id) q;
  -- Only project unmaterialized, future source months. Closing-month references remain authoritative.
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'),coalesce(sum(q.amount_cents),0) into projected,predicted from (
   select r.id as rule_id,v.title,v.category_id,v.amount_cents,d.purchase_date,
     (cy.cycle->>'closes_on')::date as closes_on,(cy.cycle->>'due_on')::date as due_on
   from public.finance_credit_recurring_rules r
   cross join lateral (select (m-interval '1 month')::date as source_month union all select m) sm
   join lateral (select * from public.finance_credit_recurring_versions where rule_id=r.id and effective_month<=sm.source_month order by effective_month desc limit 1) v on true
   cross join lateral (select sm.source_month+least(v.recurrence_day,extract(day from sm.source_month+interval '1 month - 1 day')::integer)-1 as purchase_date) d
   cross join lateral (select public.finance_credit_cycle(d.purchase_date,c.closing_day,c.due_day,0) as cycle) cy
   where r.card_id=c.id and r.is_active and c.is_active and d.purchase_date>current_date and d.purchase_date>=r.starts_on
    and date_trunc('month',(cy.cycle->>'closes_on')::date)::date=m
    and not exists(select 1 from public.finance_credit_purchases p where p.recurring_rule_id=r.id and p.recurring_month=sm.source_month)
  ) q;
  rows:=rows||jsonb_build_array(jsonb_build_object('competence_date',m,'confirmed_cents',confirmed::text,
   'projected_cents',predicted::text,'commitments',commitments,'invoices',invoices,'projections',projected));
 end loop;
 return jsonb_build_object('months',rows,'future_installments_cents',future_total::text,
  'next_offset',case when p_offset+p_horizon<120 then p_offset+p_horizon else null end);
end; $$;

create function public.ensure_room_credit_recurring(p_room_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c record; changed jsonb:='[]'; n integer;
begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 for c in select distinct card_id from public.finance_credit_recurring_rules
  where room_id=p_room_id and owner_user_id=auth.uid()::text and is_active and next_month<=date_trunc('month',current_date)::date order by card_id loop
  n:=public.ensure_finance_credit_recurring(c.card_id);
  if n>0 then changed:=changed||jsonb_build_array((select public.finance_credit_card_json(card) from public.finance_credit_cards card where id=c.card_id)); end if;
 end loop;
 return changed;
end; $$;
revoke all on function public.ensure_room_credit_recurring(text) from public,anon,authenticated;
grant execute on function public.ensure_room_credit_recurring(text) to authenticated;

revoke all on function public.get_finance_credit_future(uuid,date,integer,integer) from public,anon,authenticated;
grant execute on function public.get_finance_credit_future(uuid,date,integer,integer) to authenticated;
revoke all on function public.create_finance_credit_recurring(uuid,text,uuid,bigint,date,integer,text),
 public.materialize_finance_credit_recurring_rule(uuid,date),public.ensure_finance_credit_recurring(uuid),
 public.edit_finance_credit_recurring(uuid,text,uuid,bigint,integer),public.cancel_finance_credit_recurring(uuid) from public,anon,authenticated;
grant execute on function public.create_finance_credit_recurring(uuid,text,uuid,bigint,date,integer,text),
 public.ensure_finance_credit_recurring(uuid),public.edit_finance_credit_recurring(uuid,text,uuid,bigint,integer),
 public.cancel_finance_credit_recurring(uuid) to authenticated;
commit;
