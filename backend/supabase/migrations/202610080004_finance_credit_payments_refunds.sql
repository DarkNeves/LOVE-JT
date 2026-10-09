-- Stage 5. Append-only settlement ledger; original cycles, purchases and installments stay intact.
begin;
create function public.finance_credit_today() returns date language sql stable set search_path='' as $$
 select (now() at time zone 'America/Manaus')::date;
$$;
alter table public.finance_transactions add column source text not null default 'manual'
 check(source in ('manual','credit_invoice_payment'));
create table public.finance_credit_invoice_payments (
 id uuid primary key default gen_random_uuid(), room_id text not null references public.room(room_id),
 owner_user_id text not null, card_id uuid not null, invoice_id uuid not null,
 amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
 paid_at timestamptz not null default clock_timestamp(), idempotency_key text not null check(char_length(idempotency_key) between 1 and 200),
 finance_transaction_id uuid not null unique references public.finance_transactions(id), created_at timestamptz not null default now(),
 foreign key(card_id,owner_user_id) references public.finance_credit_cards(id,owner_user_id),
 foreign key(invoice_id,card_id) references public.finance_credit_invoices(id,card_id),
 unique(id,card_id), unique(owner_user_id,idempotency_key)
);
create table public.finance_credit_refunds (
 id uuid primary key default gen_random_uuid(), room_id text not null references public.room(room_id),
 owner_user_id text not null, card_id uuid not null, purchase_id uuid not null unique,
 amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
 credit_cents bigint not null check(credit_cents between 0 and amount_cents),
 refunded_at timestamptz not null default clock_timestamp(), idempotency_key text not null check(char_length(idempotency_key) between 1 and 200),
 created_at timestamptz not null default now(),
 foreign key(card_id,owner_user_id) references public.finance_credit_cards(id,owner_user_id),
 foreign key(purchase_id,card_id) references public.finance_credit_purchases(id,card_id),
 unique(id,card_id), unique(owner_user_id,idempotency_key)
);
alter table public.finance_credit_installments add constraint finance_credit_installment_card_key unique(id,card_id);
create table public.finance_credit_allocations (
 id uuid primary key default gen_random_uuid(), card_id uuid not null, installment_id uuid not null,
 kind text not null check(kind in ('payment','refund','credit')), amount_cents bigint not null check(amount_cents>0),
 payment_id uuid, refund_id uuid, created_at timestamptz not null default clock_timestamp(),
 foreign key(installment_id,card_id) references public.finance_credit_installments(id,card_id),
 foreign key(payment_id,card_id) references public.finance_credit_invoice_payments(id,card_id),
 foreign key(refund_id,card_id) references public.finance_credit_refunds(id,card_id),
 check((kind='payment' and payment_id is not null and refund_id is null) or
  (kind in ('refund','credit') and refund_id is not null and payment_id is null)),
 unique(payment_id,installment_id), unique(refund_id,installment_id,kind)
);
create index credit_allocation_installment_idx on public.finance_credit_allocations(installment_id);
create index credit_allocation_card_idx on public.finance_credit_allocations(card_id);
create index credit_refund_card_idx on public.finance_credit_refunds(card_id);
create index credit_payment_invoice_idx on public.finance_credit_invoice_payments(invoice_id,paid_at);
do $$ declare t text; begin
 foreach t in array array['finance_credit_invoice_payments','finance_credit_refunds','finance_credit_allocations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy credit_ledger_owner on public.%I for select to authenticated using(exists(select 1 from public.finance_credit_cards c where c.id=card_id and c.owner_user_id=auth.uid()::text and public.is_room_member(c.room_id)))',t);
 end loop;
end; $$;

-- Internal functions use a single ledger for every limit/due calculation.
create function public.finance_credit_remaining(p_id uuid) returns numeric language sql stable set search_path='' as $$
 select i.amount_cents-coalesce((select sum(a.amount_cents) from public.finance_credit_allocations a where a.installment_id=i.id),0)
 from public.finance_credit_installments i where i.id=p_id;
$$;
create function public.finance_credit_wallet(p_card uuid) returns numeric language sql stable set search_path='' as $$
 select coalesce((select sum(credit_cents) from public.finance_credit_refunds where card_id=p_card),0)
 -coalesce((select sum(amount_cents) from public.finance_credit_allocations where card_id=p_card and kind='credit'),0);
$$;
create or replace function public.finance_credit_limit(p_card public.finance_credit_cards) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('credit_limit_cents',p_card.credit_limit_cents::text,'used_limit_cents',u::text,
 'available_limit_cents',(p_card.credit_limit_cents-u)::text) from
 (select coalesce(sum(public.finance_credit_remaining(id)),0) u from public.finance_credit_installments where card_id=p_card.id) q;
$$;
create or replace function public.finance_credit_card_json(p_card public.finance_credit_cards) returns jsonb language sql stable set search_path='' as $$
 select to_jsonb(p_card)||jsonb_build_object('limit',public.finance_credit_limit(p_card),
 'credit_balance_cents',public.finance_credit_wallet(p_card.id)::text,
 'has_history',exists(select 1 from public.finance_credit_invoices where card_id=p_card.id));
$$;
create function public.finance_credit_invoice_json(p_id uuid) returns jsonb language sql stable set search_path='' as $$
 select to_jsonb(v)||jsonb_build_object('due_cents',due::text,'original_cents',original::text,
 'settled_cents',(original-due)::text,'status',case when v.closes_on>=public.finance_credit_today() then 'open'
  when due=0 then 'paid' when v.due_on<public.finance_credit_today() then 'overdue' else 'closed' end,
 'payments',coalesce((select jsonb_agg(to_jsonb(p)-'idempotency_key' order by paid_at desc) from
 (select * from public.finance_credit_invoice_payments where invoice_id=v.id order by paid_at desc,id desc limit 20) p),'[]'))
 from public.finance_credit_invoices v cross join lateral
 (select coalesce(sum(public.finance_credit_remaining(i.id)),0) due,coalesce(sum(i.amount_cents),0) original from public.finance_credit_installments i where invoice_id=v.id) q where v.id=p_id;
$$;
create or replace function public.get_finance_credit_summary(p_room_id text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 select jsonb_build_object('active_count',(select count(*) from public.finance_credit_cards where room_id=p_room_id and owner_user_id=auth.uid()::text and is_active),
 'total_outstanding_cents',coalesce(sum(public.finance_credit_remaining(i.id)),0)::text,
 'next_due_on',min(v.due_on) filter(where public.finance_credit_remaining(i.id)>0)) into result
 from public.finance_credit_cards c join public.finance_credit_installments i on i.card_id=c.id join public.finance_credit_invoices v on v.id=i.invoice_id
 where c.room_id=p_room_id and c.owner_user_id=auth.uid()::text;
 return result;
end; $$;
create function public.finance_credit_apply_wallet(p_card uuid) returns void language plpgsql set search_path='' as $$
declare r record; i record; available numeric; n bigint; begin
 -- Earliest due cycle first, then purchase registration/id. Remainder stays on its refund lot.
 for r in select f.*,f.credit_cents-coalesce((select sum(a.amount_cents) from public.finance_credit_allocations a where a.refund_id=f.id and kind='credit'),0) available
  from public.finance_credit_refunds f where f.card_id=p_card order by f.refunded_at,f.id loop
  available:=r.available;
  if available<=0 then continue; end if;
  for i in select i0.id,public.finance_credit_remaining(i0.id) remaining from public.finance_credit_installments i0
   join public.finance_credit_invoices v on v.id=i0.invoice_id where i0.card_id=p_card and public.finance_credit_remaining(i0.id)>0
   order by v.due_on,v.closes_on,v.id,i0.created_at,i0.id loop
   n:=least(available,i.remaining)::bigint;
   insert into public.finance_credit_allocations(card_id,installment_id,kind,amount_cents,refund_id)
    values(p_card,i.id,'credit',n,r.id);
   available:=available-n; if available=0 then exit; end if;
  end loop;
 end loop;
end; $$;

-- Serialize cash writes and payments with the same account row used by Caixinha.
-- This is also acquired by manual/fixed writes, so a concurrent debit cannot race the check.
create function public.finance_lock_cash_write() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.finance_transactions; begin
 if tg_op<>'INSERT' then
  if old.source='credit_invoice_payment' then raise exception 'Payment audit is immutable' using errcode='42501'; end if;
  r:=old;
 else r:=new; end if;
 insert into public.finance_savings_accounts(room_id,owner_user_id) values(r.room_id,r.owner_user_id) on conflict(room_id,owner_user_id) do nothing;
 perform 1 from public.finance_savings_accounts where room_id=r.room_id and owner_user_id=r.owner_user_id for update;
 if tg_op='DELETE' then return old; end if;
 return new;
end; $$;
create trigger finance_cash_lock before insert or update or delete on public.finance_transactions for each row execute function public.finance_lock_cash_write();
alter table public.finance_transactions add constraint credit_payment_cash_shape check(source<>'credit_invoice_payment' or
 (type='expense' and scope='personal' and category_id is null and currency='BRL'));

create function public.finance_credit_available_cash(p_room text) returns numeric language sql stable set search_path='' as $$
 select coalesce((select sum(case when type='income' then amount_cents else -amount_cents end) from public.finance_transactions
 where room_id=p_room and owner_user_id=auth.uid()::text and occurred_at>=date_trunc('month',public.finance_credit_today())::date and occurred_at<(date_trunc('month',public.finance_credit_today())+interval '1 month')::date),0)
 -coalesce((select balance_cents from public.finance_savings_accounts where room_id=p_room and owner_user_id=auth.uid()::text),0);
$$;
create function public.finance_credit_mutation_result(p_card public.finance_credit_cards,p_invoice uuid default null) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('card',public.finance_credit_card_json(p_card),'summary',public.get_finance_credit_summary(p_card.room_id),
 'invoice',public.finance_credit_invoice_json(p_invoice),'available_cash_cents',public.finance_credit_available_cash(p_card.room_id)::text,
 'balances',coalesce((select jsonb_agg(public.finance_credit_invoice_json(v.id)) from public.finance_credit_invoices v where v.card_id=p_card.id and
 (v.id=p_invoice or (v.closes_on=(public.finance_credit_cycle(public.finance_credit_today(),p_card.closing_day,p_card.due_day,0)->>'closes_on')::date
 and v.due_on=(public.finance_credit_cycle(public.finance_credit_today(),p_card.closing_day,p_card.due_day,0)->>'due_on')::date))),'[]'));
$$;
create function public.pay_finance_credit_invoice(p_invoice_id uuid,p_idempotency_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.finance_credit_cards; v public.finance_credit_invoices; p public.finance_credit_invoice_payments;
 t public.finance_transactions; due numeric; i record; stamp timestamptz; begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 1 and 200 then raise exception 'Invalid attempt' using errcode='23514'; end if;
 perform pg_advisory_xact_lock(hashtextextended('credit-pay:'||auth.uid()::text||':'||btrim(p_idempotency_key),0));
 select c0.* into c from public.finance_credit_cards c0 join public.finance_credit_invoices v0 on v0.card_id=c0.id
 where v0.id=p_invoice_id and c0.owner_user_id=auth.uid()::text and public.is_room_member(c0.room_id) for update of c0;
 if not found then raise exception 'Invoice not found' using errcode='P0002'; end if;
 select * into p from public.finance_credit_invoice_payments where owner_user_id=auth.uid()::text and idempotency_key=btrim(p_idempotency_key);
 if found then
  if p.invoice_id<>p_invoice_id then raise exception 'Conflicting attempt' using errcode='PVC02'; end if;
  select * into t from public.finance_transactions where id=p.finance_transaction_id;
  return public.finance_credit_mutation_result(c,p_invoice_id)||jsonb_build_object('payment',to_jsonb(p),'transaction',to_jsonb(t));
 end if;
 select * into v from public.finance_credit_invoices where id=p_invoice_id for update;
 perform public.finance_credit_apply_wallet(c.id);
 select coalesce(sum(public.finance_credit_remaining(id)),0) into due from public.finance_credit_installments where invoice_id=v.id;
 if due<=0 then raise exception 'Invoice has no due amount' using errcode='PVC09'; end if;
 if due>9007199254740991 then raise exception 'Payment too large' using errcode='22003'; end if;
 insert into public.finance_savings_accounts(room_id,owner_user_id) values(c.room_id,auth.uid()::text) on conflict(room_id,owner_user_id) do nothing;
 perform 1 from public.finance_savings_accounts where room_id=c.room_id and owner_user_id=auth.uid()::text for update;
 if exists(select 1 from public.finance_transactions where room_id=c.room_id and owner_user_id=auth.uid()::text
 and occurred_at>=date_trunc('month',public.finance_credit_today())::date and occurred_at<date_trunc('month',public.finance_credit_today())+interval '1 month' and currency<>'BRL') then
 raise exception 'Unsupported currency' using errcode='PVS04'; end if;
 if due>public.finance_credit_available_cash(c.room_id) then raise exception 'Insufficient cash' using errcode='PVC08'; end if;
 stamp:=clock_timestamp();
 insert into public.finance_transactions(room_id,owner_user_id,type,scope,title,amount_cents,occurred_at,source,notes)
 values(c.room_id,auth.uid()::text,'expense','personal','Pagamento de fatura',due::bigint,public.finance_credit_today(),'credit_invoice_payment',c.name||coalesce(' •••• '||c.last4,'')) returning * into t;
 insert into public.finance_credit_invoice_payments(room_id,owner_user_id,card_id,invoice_id,amount_cents,paid_at,idempotency_key,finance_transaction_id)
 values(c.room_id,auth.uid()::text,c.id,v.id,due::bigint,stamp,btrim(p_idempotency_key),t.id) returning * into p;
 for i in select id,public.finance_credit_remaining(id) remaining from public.finance_credit_installments where invoice_id=v.id loop
  if i.remaining>0 then insert into public.finance_credit_allocations(card_id,installment_id,kind,amount_cents,payment_id)
  values(c.id,i.id,'payment',i.remaining::bigint,p.id); end if;
 end loop;
 return public.finance_credit_mutation_result(c,v.id)||jsonb_build_object('payment',to_jsonb(p),'transaction',to_jsonb(t));
end; $$;
create function public.refund_finance_credit_purchase(p_purchase_id uuid,p_idempotency_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.finance_credit_cards; p public.finance_credit_purchases; f public.finance_credit_refunds; paid numeric; i record; begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 1 and 200 then raise exception 'Invalid attempt' using errcode='23514'; end if;
 perform pg_advisory_xact_lock(hashtextextended('credit-refund:'||auth.uid()::text||':'||btrim(p_idempotency_key),0));
 select c0.* into c from public.finance_credit_cards c0 join public.finance_credit_purchases p0 on p0.card_id=c0.id
 where p0.id=p_purchase_id and c0.owner_user_id=auth.uid()::text and public.is_room_member(c0.room_id) for update of c0;
 if not found then raise exception 'Purchase not found' using errcode='P0002'; end if;
 select * into f from public.finance_credit_refunds where owner_user_id=auth.uid()::text and idempotency_key=btrim(p_idempotency_key);
 if found then
  if f.purchase_id<>p_purchase_id then raise exception 'Conflicting attempt' using errcode='PVC02'; end if;
  return public.finance_credit_mutation_result(c)||jsonb_build_object('refund',to_jsonb(f),
   'refund_invoices',(select jsonb_agg(public.finance_credit_invoice_json(v.id)) from public.finance_credit_invoices v where exists
    (select 1 from public.finance_credit_installments inst where inst.purchase_id=p_purchase_id and inst.invoice_id=v.id)));
 end if;
 if exists(select 1 from public.finance_credit_refunds where purchase_id=p_purchase_id) then raise exception 'Already refunded' using errcode='PVC10'; end if;
 select * into p from public.finance_credit_purchases where id=p_purchase_id;
 select coalesce(sum(inst.amount_cents-public.finance_credit_remaining(inst.id)),0) into paid from public.finance_credit_installments inst where purchase_id=p.id;
 insert into public.finance_credit_refunds(room_id,owner_user_id,card_id,purchase_id,amount_cents,credit_cents,idempotency_key)
 values(c.room_id,auth.uid()::text,c.id,p.id,p.total_amount_cents,paid::bigint,btrim(p_idempotency_key)) returning * into f;
 for i in select id,public.finance_credit_remaining(id) remaining from public.finance_credit_installments where purchase_id=p.id loop
  if i.remaining>0 then insert into public.finance_credit_allocations(card_id,installment_id,kind,amount_cents,refund_id)
   values(c.id,i.id,'refund',i.remaining::bigint,f.id); end if;
 end loop;
 perform public.finance_credit_apply_wallet(c.id);
 return public.finance_credit_mutation_result(c)||jsonb_build_object('refund',to_jsonb(f),
  'refund_invoices',(select jsonb_agg(public.finance_credit_invoice_json(v.id)) from public.finance_credit_invoices v where exists
   (select 1 from public.finance_credit_installments inst where inst.purchase_id=p_purchase_id and inst.invoice_id=v.id)));
end; $$;

create function public.get_finance_credit_invoice(p_invoice_id uuid,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.finance_credit_invoices; rows jsonb; begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 then raise exception 'Invalid page' using errcode='23514'; end if;
 select v0.* into v from public.finance_credit_invoices v0 join public.finance_credit_cards c on c.id=v0.card_id
 where v0.id=p_invoice_id and c.owner_user_id=auth.uid()::text and public.is_room_member(c.room_id) for share of c;
 if not found then raise exception 'Invoice not found' using errcode='P0002'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by created_at desc,installment_id desc),'[]') into rows from (
 select p.id,i.id installment_id,p.title,p.category_id,p.purchase_date,i.amount_cents,i.installment_number,p.installment_count,
 p.total_amount_cents,public.finance_credit_remaining(i.id)::text remaining_cents,
 exists(select 1 from public.finance_credit_refunds f where f.purchase_id=p.id) refunded,i.created_at
 from public.finance_credit_installments i join public.finance_credit_purchases p on p.id=i.purchase_id
 where i.invoice_id=v.id order by i.created_at desc,i.id desc limit 51 offset p_offset) q;
 return jsonb_build_object('invoice',public.finance_credit_invoice_json(v.id),
 'available_cash_cents',public.finance_credit_available_cash((select room_id from public.finance_credit_cards where id=v.card_id))::text,
 'purchases',case when jsonb_array_length(rows)>50 then rows-'50'::integer else rows end,
 'next_offset',case when jsonb_array_length(rows)>50 then p_offset+50 else null end);
end; $$;
create function public.list_finance_credit_invoices(p_card_id uuid,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb; begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 then raise exception 'Invalid page' using errcode='23514'; end if;
 if not exists(select 1 from public.finance_credit_cards where id=p_card_id and owner_user_id=auth.uid()::text and public.is_room_member(room_id)) then
  raise exception 'Card not found' using errcode='P0002'; end if;
 select coalesce(jsonb_agg(public.finance_credit_invoice_json(id) order by closes_on desc,due_on desc,id desc),'[]') into rows
 from (select * from public.finance_credit_invoices where card_id=p_card_id order by closes_on desc,due_on desc,id desc limit 51 offset p_offset) q;
 return jsonb_build_object('invoices',case when jsonb_array_length(rows)>50 then rows-50 else rows end,
 'next_offset',case when jsonb_array_length(rows)>50 then p_offset+50 else null end);
end; $$;
create or replace function public.get_finance_credit_card_details(p_card_id uuid,p_date date) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.finance_credit_cards; cy jsonb; v uuid; j jsonb; begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into c from public.finance_credit_cards where id=p_card_id and owner_user_id=auth.uid()::text and public.is_room_member(room_id) for share;
 if not found then raise exception 'Card not found' using errcode='P0002'; end if;
 cy:=public.finance_credit_cycle(p_date,c.closing_day,c.due_day,0);
 select id into v from public.finance_credit_invoices where card_id=c.id and closes_on=(cy->>'closes_on')::date and due_on=(cy->>'due_on')::date;
 j:=public.finance_credit_invoice_json(v);
 return jsonb_build_object('card',public.finance_credit_card_json(c),'cycle',cy,'current_invoice_cents',coalesce(j->>'due_cents','0'),
 'invoice',j,'available_cash_cents',public.finance_credit_available_cash(c.room_id)::text,'cash_date',public.finance_credit_today());
end; $$;

-- Analytics: past competencies remain unchanged. Each original installment is offset
-- at max(refund month, original competency); future installments therefore net to zero.
create function public.list_finance_credit_analytics(p_room_id text,p_from date,p_to date,p_card_id uuid default null,p_limit integer default 200,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb; begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 or p_from is null or p_to is null
 or p_from>=p_to then raise exception 'Invalid page' using errcode='23514'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by competence_date desc,installment_id desc),'[]') into rows from (
 select p.id,i.id::text installment_id,c.id card_id,c.owner_user_id,p.title,p.category_id,p.purchase_date,i.competence_date,i.amount_cents,
 i.installment_number,p.installment_count,p.total_amount_cents,public.finance_credit_remaining(i.id)::text remaining_cents,
 exists(select 1 from public.finance_credit_refunds f where f.purchase_id=p.id) refunded,false adjustment
 from public.finance_credit_installments i join public.finance_credit_purchases p on p.id=i.purchase_id join public.finance_credit_cards c on c.id=i.card_id
 where c.room_id=p_room_id and c.owner_user_id=auth.uid()::text and (p_card_id is null or c.id=p_card_id) and i.competence_date>=p_from and i.competence_date<p_to
 union all
 select p.id,'refund:'||f.id||':'||i.id,c.id,c.owner_user_id,'Estorno · '||p.title,p.category_id,p.purchase_date,
 greatest(i.competence_date,date_trunc('month',f.refunded_at at time zone 'America/Manaus')::date),-i.amount_cents,i.installment_number,p.installment_count,p.total_amount_cents,'0',true,true
 from public.finance_credit_refunds f join public.finance_credit_installments i on i.purchase_id=f.purchase_id
 join public.finance_credit_purchases p on p.id=f.purchase_id join public.finance_credit_cards c on c.id=f.card_id
 where c.room_id=p_room_id and c.owner_user_id=auth.uid()::text and (p_card_id is null or c.id=p_card_id)
 and greatest(i.competence_date,date_trunc('month',f.refunded_at at time zone 'America/Manaus')::date)>=p_from and greatest(i.competence_date,date_trunc('month',f.refunded_at at time zone 'America/Manaus')::date)<p_to
 order by competence_date desc,installment_id desc limit p_limit+1 offset p_offset) q;
 return jsonb_build_object('installments',case when jsonb_array_length(rows)>p_limit then rows-p_limit else rows end,
 'next_offset',case when jsonb_array_length(rows)>p_limit then p_offset+p_limit else null end);
end; $$;


-- Replaced stage 2/4 RPCs.
create or replace function public.edit_finance_credit_card(p_card_id uuid, p_name text, p_issuer_code text,
  p_color_hex text, p_last4 text, p_brand text, p_credit_limit_cents bigint, p_closing_day integer, p_due_day integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards; used numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into card from public.finance_credit_cards where id = p_card_id and owner_user_id = auth.uid()::text
    and public.is_room_member(room_id) for update;
  if not found then raise exception 'Card not found' using errcode = 'P0002'; end if;
  select coalesce(sum(public.finance_credit_remaining(id)),0) into used from public.finance_credit_installments where card_id=card.id;
  if p_credit_limit_cents < used then raise exception 'Limit below committed credit' using errcode = 'PVC05'; end if;
  -- Update configuration only. Existing invoices, purchases and installments remain byte-for-byte intact.
  update public.finance_credit_cards set name = btrim(p_name), issuer_code = btrim(p_issuer_code), color_hex = p_color_hex,
    last4 = p_last4, brand = btrim(p_brand), credit_limit_cents = p_credit_limit_cents,
    closing_day = p_closing_day, due_day = p_due_day where id = card.id returning * into card;
  return public.finance_credit_card_json(card);
end;
$$;
create or replace function public.create_finance_credit_purchase(p_card_id uuid, p_title text, p_category_id uuid,
  p_total_amount_cents bigint, p_purchase_date date, p_installment_count integer, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards; purchase public.finance_credit_purchases;
  invoice public.finance_credit_invoices; cycle jsonb; used numeric; base bigint; remainder bigint; n integer;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 160 or p_category_id is null
    or p_total_amount_cents is null or p_total_amount_cents not between 1 and 9007199254740991
    or p_purchase_date is null or p_purchase_date not between date '1000-01-01' and date '9999-12-31'
    or p_installment_count is null or p_installment_count not between 1 and 120 or p_installment_count > p_total_amount_cents
    or p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 1 and 200 then
    raise exception 'Invalid credit purchase' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || btrim(p_idempotency_key), 0));
  select * into card from public.finance_credit_cards where id = p_card_id
    and owner_user_id = auth.uid()::text and public.is_room_member(room_id) for update;
  if not found then raise exception 'Card not found' using errcode = 'P0002'; end if;
  select * into purchase from public.finance_credit_purchases
    where owner_user_id = auth.uid()::text and idempotency_key = btrim(p_idempotency_key);
  if found then
    if (purchase.card_id, purchase.title, purchase.category_id, purchase.total_amount_cents, purchase.purchase_date, purchase.installment_count)
      is distinct from (p_card_id, btrim(p_title), p_category_id, p_total_amount_cents, p_purchase_date, p_installment_count) then
      raise exception 'Idempotency key reused with different input' using errcode = 'PVC02';
    end if;
    return public.finance_credit_purchase_result(purchase);
  end if;
  if not card.is_active then raise exception 'Archived card' using errcode = 'PVC03'; end if;
  select coalesce(sum(public.finance_credit_remaining(id)),0) into used from public.finance_credit_installments where card_id=card.id;
  if greatest(0,p_total_amount_cents-public.finance_credit_wallet(card.id)) > card.credit_limit_cents - used then raise exception 'Insufficient credit' using errcode = 'PVC01'; end if;
  insert into public.finance_credit_purchases(card_id, owner_user_id, title, category_id,
    total_amount_cents, purchase_date, installment_count, idempotency_key)
    values (card.id, auth.uid()::text, btrim(p_title), p_category_id, p_total_amount_cents,
      p_purchase_date, p_installment_count, btrim(p_idempotency_key)) returning * into purchase;
  base := p_total_amount_cents / p_installment_count; remainder := p_total_amount_cents % p_installment_count;
  for n in 1..p_installment_count loop
    cycle := public.finance_credit_cycle(p_purchase_date, card.closing_day, card.due_day, n - 1);
    insert into public.finance_credit_invoices(card_id, owner_user_id, reference_year, reference_month, closes_on, due_on)
      values (card.id, auth.uid()::text, (cycle->>'reference_year')::integer, (cycle->>'reference_month')::integer,
        (cycle->>'closes_on')::date, (cycle->>'due_on')::date)
      on conflict (card_id, closes_on, due_on) do nothing;
    select * into invoice from public.finance_credit_invoices where card_id = card.id
      and closes_on = (cycle->>'closes_on')::date and due_on = (cycle->>'due_on')::date;
    -- Status is derived: paying an open cycle does not prevent later charges.
    insert into public.finance_credit_installments(purchase_id, invoice_id, card_id, installment_number, amount_cents, competence_date)
      values (purchase.id, invoice.id, card.id, n, base + case when n <= remainder then 1 else 0 end,
        date_trunc('month', invoice.closes_on)::date);
  end loop;
  perform public.finance_credit_apply_wallet(card.id);
  return public.finance_credit_purchase_result(purchase);
end;
$$;
create or replace function public.finance_credit_purchase_result(p_purchase public.finance_credit_purchases) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('purchase', to_jsonb(p_purchase),
    'installments', coalesce((select jsonb_agg(to_jsonb(i) order by i.installment_number)
      from public.finance_credit_installments i where i.purchase_id = p_purchase.id), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(public.finance_credit_invoice_json(v.id) order by v.closes_on)
      from public.finance_credit_invoices v where exists (select 1 from public.finance_credit_installments i
        where i.purchase_id = p_purchase.id and i.invoice_id = v.id)), '[]'::jsonb),
    'limit', public.finance_credit_limit(c), 'card',public.finance_credit_card_json(c), 'summary',public.get_finance_credit_summary(c.room_id)) from public.finance_credit_cards c where c.id = p_purchase.card_id;
$$;
create or replace function public.get_finance_credit_future(p_card_id uuid,p_date date,p_offset integer default 0,p_horizon integer default 3) returns jsonb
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
 select coalesce(sum(public.finance_credit_remaining(id)),0) into future_total from public.finance_credit_installments where card_id=c.id and competence_date>current_month;
 for k in 1..p_horizon loop
  m:=(current_month+(p_offset+k)*interval '1 month')::date;
  select coalesce(sum(public.finance_credit_remaining(i.id)),0),count(i.id) filter(where public.finance_credit_remaining(i.id)>0) into confirmed,commitments
   from public.finance_credit_installments i where card_id=c.id and competence_date=m;
  select coalesce(jsonb_agg(to_jsonb(q) order by closes_on,due_on),'[]') into invoices from (
   select v.id,v.closes_on,v.due_on,coalesce(sum(public.finance_credit_remaining(i.id)),0)::text as amount_cents,count(i.id) filter(where public.finance_credit_remaining(i.id)>0) as commitments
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
   where r.card_id=c.id and r.is_active and c.is_active and d.purchase_date>public.finance_credit_today() and d.purchase_date>=r.starts_on
    and date_trunc('month',(cy.cycle->>'closes_on')::date)::date=m
    and not exists(select 1 from public.finance_credit_purchases p where p.recurring_rule_id=r.id and p.recurring_month=sm.source_month)
  ) q;
  rows:=rows||jsonb_build_array(jsonb_build_object('competence_date',m,'confirmed_cents',confirmed::text,
   'projected_cents',predicted::text,'commitments',commitments,'invoices',invoices,'projections',projected));
 end loop;
 return jsonb_build_object('months',rows,'future_installments_cents',future_total::text,
  'next_offset',case when p_offset+p_horizon<120 then p_offset+p_horizon else null end);
end; $$;

revoke all on function public.list_finance_credit_invoices(uuid,integer) from public,anon,authenticated;
grant execute on function public.list_finance_credit_invoices(uuid,integer) to authenticated;
revoke all on function public.finance_credit_today(),public.finance_credit_remaining(uuid),public.finance_credit_wallet(uuid),
 public.finance_credit_invoice_json(uuid),public.finance_credit_apply_wallet(uuid),public.finance_lock_cash_write(),
 public.finance_credit_available_cash(text),public.finance_credit_mutation_result(public.finance_credit_cards,uuid)
 from public,anon,authenticated;
revoke all on function public.pay_finance_credit_invoice(uuid,text),public.refund_finance_credit_purchase(uuid,text),
 public.get_finance_credit_invoice(uuid,integer),public.list_finance_credit_analytics(text,date,date,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.pay_finance_credit_invoice(uuid,text),public.refund_finance_credit_purchase(uuid,text),
 public.get_finance_credit_invoice(uuid,integer),public.list_finance_credit_analytics(text,date,date,uuid,integer,integer) to authenticated;
commit;
