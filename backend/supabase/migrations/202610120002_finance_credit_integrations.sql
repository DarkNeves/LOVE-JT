-- Additive integrations. Existing cash, purchase, invoice and recurring RPCs remain authoritative.
begin;
alter table public.finance_transactions add column credit_purchase_id uuid unique
 references public.finance_credit_purchases(id),
 add constraint finance_transaction_credit_link_shape check(credit_purchase_id is null or
 (type='expense' and scope='couple' and payer_user_id=owner_user_id and payer_user_id is not null
  and payment_method='credit_card' and source='manual'));

create table public.finance_shared_credit_movements (
 source_event_id text primary key, transaction_id uuid not null references public.finance_transactions(id),
 purchase_id uuid not null references public.finance_credit_purchases(id),
 installment_id uuid not null references public.finance_credit_installments(id),
 refund_id uuid references public.finance_credit_refunds(id),
 room_id text not null references public.room(room_id), owner_user_id text not null,
 title text not null, category_id uuid not null references public.finance_categories(id),
 amount_cents bigint not null check(amount_cents<>0), competence_date date not null,
 purchase_date date not null, installment_number integer not null, installment_count integer not null,
 recurring_rule_id uuid references public.finance_credit_recurring_rules(id),
 check((refund_id is null and amount_cents>0) or (refund_id is not null and amount_cents<0))
);
create index shared_credit_period_idx on public.finance_shared_credit_movements(room_id,competence_date,source_event_id);

create table public.finance_credit_fixed_schedules (
 recurring_rule_id uuid primary key, card_id uuid not null, owner_user_id text not null,
 room_id text not null references public.room(room_id), scope text not null check(scope in ('personal','couple')),
 foreign key(recurring_rule_id,card_id,owner_user_id)
  references public.finance_credit_recurring_rules(id,card_id,owner_user_id)
);
create table public.finance_credit_fixed_tracking (
 id uuid primary key default gen_random_uuid(),
 recurring_rule_id uuid not null references public.finance_credit_fixed_schedules(recurring_rule_id),
 purchase_id uuid not null unique references public.finance_credit_purchases(id),
 recurring_month date not null check(extract(day from recurring_month)=1),
 room_id text not null references public.room(room_id), owner_user_id text not null,
 scope text not null check(scope in ('personal','couple')), title text not null,
 category_id uuid not null references public.finance_categories(id), amount_cents bigint not null check(amount_cents>0),
 due_day integer not null check(due_day between 1 and 31), due_at date not null,
 tracking_status text not null default 'pending' check(tracking_status in ('pending','confirmed')),
 confirmed_by text, confirmed_at timestamptz,
 unique(recurring_rule_id,recurring_month),
 check((tracking_status='pending' and confirmed_by is null and confirmed_at is null) or
  (tracking_status='confirmed' and confirmed_by is not null and confirmed_by=owner_user_id and confirmed_at is not null))
);
create index credit_tracking_period_idx on public.finance_credit_fixed_tracking(room_id,recurring_month);
alter table public.finance_shared_credit_movements enable row level security;
alter table public.finance_credit_fixed_schedules enable row level security;
alter table public.finance_credit_fixed_tracking enable row level security;
revoke all on public.finance_shared_credit_movements,public.finance_credit_fixed_schedules,
 public.finance_credit_fixed_tracking from public,anon,authenticated;
grant select on public.finance_shared_credit_movements,public.finance_credit_fixed_tracking to authenticated;
-- The private link includes card_id: never grant partner access to it.
grant select on public.finance_credit_fixed_schedules to authenticated;
create policy shared_credit_room on public.finance_shared_credit_movements for select to authenticated
 using(public.is_room_member(room_id));
create policy credit_schedule_owner on public.finance_credit_fixed_schedules for select to authenticated
 using(owner_user_id=auth.uid()::text and public.is_room_member(room_id));
create policy credit_tracking_visible on public.finance_credit_fixed_tracking for select to authenticated
 using(public.is_room_member(room_id) and (scope='couple' or owner_user_id=auth.uid()::text));

create function public.guard_finance_credit_bridge() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if tg_op<>'INSERT' and old.credit_purchase_id is not null then
  raise exception 'Linked credit history is immutable; use the card refund operation' using errcode='42501';
 end if;
 if tg_op='DELETE' then return old; end if;
 if new.credit_purchase_id is not null and not exists(
  select 1 from public.finance_credit_purchases p join public.finance_credit_cards c on c.id=p.card_id
  where p.id=new.credit_purchase_id and p.owner_user_id=new.owner_user_id and c.room_id=new.room_id
   and p.title=new.title and p.category_id=new.category_id and p.total_amount_cents=new.amount_cents
   and p.purchase_date=new.occurred_at and new.currency='BRL') then
  raise exception 'Invalid credit bridge' using errcode='23514';
 end if;
 return new;
end; $$;
create trigger finance_credit_bridge_guard before insert or update or delete on public.finance_transactions
 for each row execute function public.guard_finance_credit_bridge();

-- Internal projection writes actual installment events, using exactly the existing analytical refund date.
create function public.sync_finance_shared_credit(p_purchase_id uuid) returns void
 language plpgsql security definer set search_path='' as $$
begin
 insert into public.finance_shared_credit_movements
 select i.id::text,t.id,p.id,i.id,null,t.room_id,t.owner_user_id,p.title,p.category_id,i.amount_cents,
  i.competence_date,p.purchase_date,i.installment_number,p.installment_count,p.recurring_rule_id
 from public.finance_transactions t join public.finance_credit_purchases p on p.id=t.credit_purchase_id
 join public.finance_credit_installments i on i.purchase_id=p.id where p.id=p_purchase_id
 on conflict(source_event_id) do nothing;
 insert into public.finance_shared_credit_movements
 select 'refund:'||f.id||':'||i.id,t.id,p.id,i.id,f.id,t.room_id,t.owner_user_id,'Estorno · '||p.title,
  p.category_id,-i.amount_cents,greatest(i.competence_date,date_trunc('month',f.refunded_at at time zone 'America/Manaus')::date),
  p.purchase_date,i.installment_number,p.installment_count,p.recurring_rule_id
 from public.finance_transactions t join public.finance_credit_purchases p on p.id=t.credit_purchase_id
 join public.finance_credit_installments i on i.purchase_id=p.id
 join public.finance_credit_refunds f on f.purchase_id=p.id where p.id=p_purchase_id
 on conflict(source_event_id) do nothing;
end; $$;
create function public.finance_shared_credit_bridge(p_purchase_id uuid,p_room_id text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare p public.finance_credit_purchases; t public.finance_transactions;
begin
 select * into p from public.finance_credit_purchases where id=p_purchase_id;
 insert into public.finance_transactions(room_id,owner_user_id,type,scope,title,category_id,amount_cents,
  currency,occurred_at,payer_user_id,payment_method,credit_purchase_id)
 values(p_room_id,p.owner_user_id,'expense','couple',p.title,p.category_id,p.total_amount_cents,
  'BRL',p.purchase_date,p.owner_user_id,'credit_card',p.id)
 on conflict(credit_purchase_id) do nothing;
 select * into t from public.finance_transactions where credit_purchase_id=p.id;
 perform public.sync_finance_shared_credit(p.id);
 return to_jsonb(t);
end; $$;

create function public.create_finance_shared_credit_purchase(p_room_id text,p_payer_user_id text,
 p_card_id uuid,p_title text,p_category_id uuid,p_total_amount_cents bigint,p_purchase_date date,
 p_installment_count integer,p_idempotency_key text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare result jsonb; prior uuid; bridge jsonb;
begin
 if auth.uid() is null or p_payer_user_id is distinct from auth.uid()::text
  or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 if not exists(select 1 from public.finance_credit_cards where id=p_card_id and owner_user_id=auth.uid()::text
  and room_id=p_room_id) then raise exception 'Card not found' using errcode='P0002'; end if;
 if not exists(select 1 from public.finance_categories where id=p_category_id and
  (room_id is null or (room_id=p_room_id and scope='couple'))) then
  raise exception 'Shared category required' using errcode='23514'; end if;
 if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 1 and 200 then
  raise exception 'Invalid attempt' using errcode='23514'; end if;
 -- Same lock as the purchase RPC: an ordinary purchase cannot race a shared retry.
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||btrim(p_idempotency_key),0));
 select id into prior from public.finance_credit_purchases where owner_user_id=auth.uid()::text
  and idempotency_key=btrim(p_idempotency_key);
 if found and not exists(select 1 from public.finance_transactions where credit_purchase_id=prior
  and room_id=p_room_id and payer_user_id=p_payer_user_id) then
  raise exception 'Conflicting attempt' using errcode='PVC02'; end if;
 result:=public.create_finance_credit_purchase(p_card_id,p_title,p_category_id,p_total_amount_cents,
  p_purchase_date,p_installment_count,p_idempotency_key);
 bridge:=public.finance_shared_credit_bridge((result->'purchase'->>'id')::uuid,p_room_id);
 return jsonb_build_object('result',result,'transaction',bridge);
end; $$;

-- Owner RLS on purchases makes card_id NULL for the partner, even in the batched shared read.
create function public.list_finance_shared_credit(p_room_id text,p_from date,p_to date,p_limit integer default 200,p_offset integer default 0)
 returns jsonb language plpgsql security invoker set search_path='' as $$
declare rows jsonb;
begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 if p_from is null or p_to is null or p_from>=p_to or p_limit is null or p_limit not between 1 and 200
  or p_offset is null or p_offset<0 then raise exception 'Invalid page' using errcode='23514'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by competence_date desc,installment_id desc),'[]') into rows from (
  select m.purchase_id id,m.source_event_id installment_id,p.card_id,m.owner_user_id,m.title,m.category_id,
   m.purchase_date,m.competence_date,m.amount_cents,m.installment_number,m.installment_count,
   m.refund_id is not null adjustment,m.recurring_rule_id
  from public.finance_shared_credit_movements m left join public.finance_credit_purchases p on p.id=m.purchase_id
  where m.room_id=p_room_id and m.competence_date>=p_from and m.competence_date<p_to
  order by m.competence_date desc,m.source_event_id desc limit p_limit+1 offset p_offset) q;
 return jsonb_build_object('installments',case when jsonb_array_length(rows)>p_limit then rows-p_limit else rows end,
  'next_offset',case when jsonb_array_length(rows)>p_limit then p_offset+p_limit else null end,'materialized_cards','[]'::jsonb);
end; $$;

create function public.sync_finance_credit_fixed(p_purchase_id uuid) returns void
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
  p.total_amount_cents,v.recurrence_day,p.purchase_date) on conflict(recurring_rule_id,recurring_month) do nothing;
 if s.scope='couple' then perform public.finance_shared_credit_bridge(p.id,s.room_id); end if;
end; $$;
create function public.finance_credit_integration_event() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='finance_credit_refunds' then perform public.sync_finance_shared_credit(new.purchase_id);
 else perform public.sync_finance_credit_fixed(new.id); end if;
 return new;
end; $$;
create trigger credit_fixed_materialized after update of recurring_rule_id,recurring_month on public.finance_credit_purchases
 for each row execute function public.finance_credit_integration_event();
create trigger shared_credit_refund after insert on public.finance_credit_refunds
 for each row execute function public.finance_credit_integration_event();

create function public.guard_finance_credit_shared_rule() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.finance_credit_fixed_schedules where recurring_rule_id=new.id and scope='couple')
  and not exists(select 1 from public.finance_categories where id=new.category_id and
  (room_id is null or (room_id=new.room_id and scope='couple'))) then
  raise exception 'Shared category required' using errcode='23514'; end if;
 return new;
end; $$;
create trigger shared_credit_rule_category before update on public.finance_credit_recurring_rules
 for each row execute function public.guard_finance_credit_shared_rule();

create function public.create_finance_credit_fixed(p_room_id text,p_scope text,p_card_id uuid,p_title text,
 p_category_id uuid,p_amount_cents bigint,p_starts_on date,p_recurrence_day integer,p_request_key text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare saved jsonb; r public.finance_credit_recurring_rules; s public.finance_credit_fixed_schedules; pid uuid;
begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 if p_scope is null or p_scope not in ('personal','couple') or p_request_key is null
  or char_length(btrim(p_request_key)) not between 1 and 200 then raise exception 'Invalid schedule' using errcode='23514'; end if;
 if not exists(select 1 from public.finance_credit_cards where id=p_card_id and room_id=p_room_id
  and owner_user_id=auth.uid()::text) then raise exception 'Card not found' using errcode='P0002'; end if;
 if p_scope='couple' and not exists(select 1 from public.finance_categories where id=p_category_id
  and (room_id is null or (room_id=p_room_id and scope='couple'))) then raise exception 'Shared category required' using errcode='23514'; end if;
 perform pg_advisory_xact_lock(hashtextextended('recurring:'||auth.uid()::text||':'||btrim(p_request_key),0));
 select * into r from public.finance_credit_recurring_rules where owner_user_id=auth.uid()::text and request_key=btrim(p_request_key);
 if found then
  select * into s from public.finance_credit_fixed_schedules where recurring_rule_id=r.id;
  if not found or s.scope<>p_scope or s.room_id<>p_room_id then raise exception 'Conflicting attempt' using errcode='PVC02'; end if;
 end if;
 saved:=public.create_finance_credit_recurring(p_card_id,p_title,p_category_id,p_amount_cents,p_starts_on,p_recurrence_day,p_request_key);
 insert into public.finance_credit_fixed_schedules(recurring_rule_id,card_id,owner_user_id,room_id,scope)
 values((saved->'rule'->>'id')::uuid,p_card_id,auth.uid()::text,p_room_id,p_scope) on conflict(recurring_rule_id) do nothing;
 pid:=(saved->'result'->'purchase'->>'id')::uuid;
 perform public.sync_finance_credit_fixed(pid);
 return saved||jsonb_build_object('rule',(saved->'rule')||jsonb_build_object('fixed_scope',p_scope),
  'transaction',(select to_jsonb(t) from public.finance_transactions t where credit_purchase_id=pid));
end; $$;

create function public.finance_credit_tracking_json(p_id uuid) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'fixed_expense_id',t.recurring_rule_id,'credit_recurring_rule_id',t.recurring_rule_id,
  'credit_purchase_id',t.purchase_id,'room_id',t.room_id,'owner_user_id',t.owner_user_id,'scope',t.scope,
  'month',t.recurring_month,'title',t.title,'category_id',t.category_id,'amount_cents',t.amount_cents,
  'due_day',t.due_day,'due_at',t.due_at,'currency','BRL','payment_method','credit_card',
  'tracking_status',t.tracking_status,'status',case when t.tracking_status='confirmed' then 'paid' else 'pending' end,
  'transaction_id',null,'paid_at',null,'card_name',case when t.owner_user_id=auth.uid()::text then c.name else null end,
  'definition',case when t.owner_user_id=auth.uid()::text then jsonb_build_object(
   'id',r.id,'room_id',r.room_id,'owner_user_id',r.owner_user_id,'scope',t.scope,'title',r.title,
   'category_id',r.category_id,'amount_cents',r.amount_cents,'due_day',r.recurrence_day,'start_month',date_trunc('month',r.starts_on)::date,
   'credit_recurring_rule',(to_jsonb(r)-'initial_input'-'request_key')||jsonb_build_object('fixed_scope',t.scope)) else null end)
 from public.finance_credit_fixed_tracking t join public.finance_credit_recurring_rules r on r.id=t.recurring_rule_id
 join public.finance_credit_cards c on c.id=r.card_id where t.id=p_id;
$$;
create function public.list_finance_integrated_scheduled(p_room_id text,p_month date,p_view text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare cash jsonb; credit jsonb;
begin
 -- Existing RPC validates room/month/view and materializes only the selected cash month.
 cash:=public.list_finance_fixed_occurrences(p_room_id,p_month,p_view);
 perform public.ensure_room_credit_recurring(p_room_id);
 select coalesce(jsonb_agg(public.finance_credit_tracking_json(id) order by due_at,id),'[]') into credit
 from public.finance_credit_fixed_tracking where room_id=p_room_id and recurring_month=p_month
  and ((p_view='mine' and owner_user_id=auth.uid()::text) or (p_view='couple' and scope='couple'));
 return cash||credit;
end; $$;
create function public.confirm_finance_credit_tracking(p_tracking_id uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare t public.finance_credit_fixed_tracking;
begin
 select * into t from public.finance_credit_fixed_tracking where id=p_tracking_id and owner_user_id=auth.uid()::text
  and public.is_room_member(room_id) for update;
 if not found then raise exception 'Tracking not found' using errcode='P0002'; end if;
 if t.due_at>public.finance_credit_today() or t.recurring_month>date_trunc('month',public.finance_credit_today())::date then
  raise exception 'Future charge cannot be confirmed' using errcode='23514'; end if;
 update public.finance_credit_fixed_tracking set tracking_status='confirmed',confirmed_by=t.owner_user_id,
  confirmed_at=coalesce(confirmed_at,clock_timestamp()) where id=t.id;
 return public.finance_credit_tracking_json(t.id);
end; $$;

revoke all on function public.guard_finance_credit_bridge(),public.sync_finance_shared_credit(uuid),
 public.finance_shared_credit_bridge(uuid,text),public.sync_finance_credit_fixed(uuid),public.finance_credit_integration_event(),
 public.guard_finance_credit_shared_rule(),public.finance_credit_tracking_json(uuid),
 public.create_finance_shared_credit_purchase(text,text,uuid,text,uuid,bigint,date,integer,text),
 public.list_finance_shared_credit(text,date,date,integer,integer),
 public.create_finance_credit_fixed(text,text,uuid,text,uuid,bigint,date,integer,text),
 public.list_finance_integrated_scheduled(text,date,text),public.confirm_finance_credit_tracking(uuid) from public,anon,authenticated;
grant execute on function public.create_finance_shared_credit_purchase(text,text,uuid,text,uuid,bigint,date,integer,text),
 public.list_finance_shared_credit(text,date,date,integer,integer),
 public.create_finance_credit_fixed(text,text,uuid,text,uuid,bigint,date,integer,text),
 public.list_finance_integrated_scheduled(text,date,text),public.confirm_finance_credit_tracking(uuid) to authenticated;
commit;
