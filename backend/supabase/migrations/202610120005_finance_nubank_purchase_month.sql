-- Nubank expenses follow purchase month; other issuers and invoice ledgers stay unchanged.
-- Reporting only: no UPDATE/backfill of purchases, installments, invoices or shared events.
begin;
create function public.finance_credit_analytic_month(p_issuer text,p_purchase_date date,p_number integer,p_invoice_month date)
 returns date language sql immutable set search_path='' as $$
 select case when p_issuer='nubank' then (date_trunc('month',p_purchase_date)+(p_number-1)*interval '1 month')::date
  else p_invoice_month end;
$$;

create function public.read_finance_credit_analytics(p_room_id text,p_from date,p_to date,p_card_id uuid,p_limit integer,p_offset integer,p_invoice_basis boolean)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb;
begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 or p_from is null or p_to is null
  or p_from>=p_to or p_invoice_basis is null then raise exception 'Invalid page' using errcode='23514'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by competence_date desc,installment_id desc),'[]') into rows from (
  select p.id,i.id::text installment_id,c.id card_id,c.owner_user_id,p.title,p.category_id,p.purchase_date,d.report_month competence_date,
   i.amount_cents,i.installment_number,p.installment_count,p.total_amount_cents,public.finance_credit_remaining(i.id)::text remaining_cents,
   exists(select 1 from public.finance_credit_refunds f where f.purchase_id=p.id) refunded,false adjustment,
   i.competence_date invoice_competence_date
  from public.finance_credit_installments i join public.finance_credit_purchases p on p.id=i.purchase_id
  join public.finance_credit_cards c on c.id=i.card_id
  cross join lateral(select case when p_invoice_basis then i.competence_date
   else public.finance_credit_analytic_month(c.issuer_code,p.purchase_date,i.installment_number,i.competence_date) end as report_month) d
  where c.room_id=p_room_id and c.owner_user_id=auth.uid()::text and (p_card_id is null or c.id=p_card_id)
   and d.report_month>=p_from and d.report_month<p_to
  union all
  select p.id,'refund:'||f.id||':'||i.id,c.id,c.owner_user_id,'Estorno · '||p.title,p.category_id,p.purchase_date,
   d.report_month,-i.amount_cents,i.installment_number,p.installment_count,p.total_amount_cents,'0',true,true,
   greatest(i.competence_date,date_trunc('month',f.refunded_at at time zone 'America/Manaus')::date)
  from public.finance_credit_refunds f join public.finance_credit_installments i on i.purchase_id=f.purchase_id
  join public.finance_credit_purchases p on p.id=f.purchase_id join public.finance_credit_cards c on c.id=f.card_id
  cross join lateral(select greatest(case when p_invoice_basis then i.competence_date
   else public.finance_credit_analytic_month(c.issuer_code,p.purchase_date,i.installment_number,i.competence_date) end,
   date_trunc('month',f.refunded_at at time zone 'America/Manaus')::date) as report_month) d
  where c.room_id=p_room_id and c.owner_user_id=auth.uid()::text and (p_card_id is null or c.id=p_card_id)
   and d.report_month>=p_from and d.report_month<p_to
  order by competence_date desc,installment_id desc limit p_limit+1 offset p_offset) q;
 return jsonb_build_object('installments',case when jsonb_array_length(rows)>p_limit then rows-p_limit else rows end,
  'next_offset',case when jsonb_array_length(rows)>p_limit then p_offset+p_limit else null end);
end; $$;
create or replace function public.list_finance_credit_analytics(p_room_id text,p_from date,p_to date,p_card_id uuid default null,p_limit integer default 200,p_offset integer default 0)
 returns jsonb language sql security definer set search_path='' as $$
 select public.read_finance_credit_analytics(p_room_id,p_from,p_to,p_card_id,p_limit,p_offset,false);
$$;
-- Future invoice details retain their existing invoice-based month, separate from Finance reports.
create function public.list_finance_credit_invoice_analytics(p_room_id text,p_from date,p_to date,p_card_id uuid default null,p_limit integer default 200,p_offset integer default 0)
 returns jsonb language sql security definer set search_path='' as $$
 select public.read_finance_credit_analytics(p_room_id,p_from,p_to,p_card_id,p_limit,p_offset,true);
$$;

-- Same financial dates in Meu and Nós. The definer read validates room membership
-- and explicitly hides the private card ID from the other member. No issuer/name/last4 are exposed.
create or replace function public.list_finance_shared_credit(p_room_id text,p_from date,p_to date,p_limit integer default 200,p_offset integer default 0)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb;
begin
 if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not permitted' using errcode='42501'; end if;
 if p_from is null or p_to is null or p_from>=p_to or p_limit is null or p_limit not between 1 and 200
  or p_offset is null or p_offset<0 then raise exception 'Invalid page' using errcode='23514'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by competence_date desc,installment_id desc),'[]') into rows from (
  select m.purchase_id id,m.source_event_id installment_id,
   case when c.owner_user_id=auth.uid()::text and c.room_id=p_room_id then c.id else null end card_id,
   m.owner_user_id,m.title,m.category_id,m.purchase_date,d.report_month competence_date,m.amount_cents,m.installment_number,m.installment_count,
   m.refund_id is not null adjustment,m.recurring_rule_id,m.competence_date invoice_competence_date
  from public.finance_shared_credit_movements m join public.finance_credit_installments i on i.id=m.installment_id
  join public.finance_credit_cards c on c.id=i.card_id
  left join public.finance_credit_refunds f on f.id=m.refund_id
  cross join lateral(select case when m.refund_id is null
   then public.finance_credit_analytic_month(c.issuer_code,m.purchase_date,m.installment_number,i.competence_date)
   else greatest(public.finance_credit_analytic_month(c.issuer_code,m.purchase_date,m.installment_number,i.competence_date),
    date_trunc('month',f.refunded_at at time zone 'America/Manaus')::date) end as report_month) d
  where m.room_id=p_room_id and d.report_month>=p_from and d.report_month<p_to
  order by competence_date desc,m.source_event_id desc limit p_limit+1 offset p_offset) q;
 return jsonb_build_object('installments',case when jsonb_array_length(rows)>p_limit then rows-p_limit else rows end,
  'next_offset',case when jsonb_array_length(rows)>p_limit then p_offset+p_limit else null end,'materialized_cards','[]'::jsonb);
end; $$;

-- Raw competence_date still describes the invoice; a separate field drives immediate reporting.
create or replace function public.finance_credit_purchase_result(p_purchase public.finance_credit_purchases) returns jsonb
 language sql stable set search_path='' as $$
 select jsonb_build_object('purchase',to_jsonb(p_purchase),
  'installments',coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('analytic_competence_date',
   public.finance_credit_analytic_month(c.issuer_code,p_purchase.purchase_date,i.installment_number,i.competence_date)) order by i.installment_number)
   from public.finance_credit_installments i where i.purchase_id=p_purchase.id),'[]'::jsonb),
  'invoices',coalesce((select jsonb_agg(public.finance_credit_invoice_json(v.id) order by v.closes_on)
   from public.finance_credit_invoices v where exists(select 1 from public.finance_credit_installments i
    where i.purchase_id=p_purchase.id and i.invoice_id=v.id)),'[]'::jsonb),
  'limit',public.finance_credit_limit(c),'card',public.finance_credit_card_json(c),'summary',public.get_finance_credit_summary(c.room_id))
 from public.finance_credit_cards c where c.id=p_purchase.card_id;
$$;
create or replace function public.get_finance_credit_invoice(p_invoice_id uuid,p_offset integer default 0) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare v public.finance_credit_invoices; c public.finance_credit_cards; rows jsonb; months jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 then raise exception 'Invalid page' using errcode='23514'; end if;
 select v0.* into v from public.finance_credit_invoices v0 join public.finance_credit_cards c0 on c0.id=v0.card_id
  where v0.id=p_invoice_id and c0.owner_user_id=auth.uid()::text and public.is_room_member(c0.room_id) for share of c0;
 if not found then raise exception 'Invoice not found' using errcode='P0002'; end if;
 select * into c from public.finance_credit_cards where id=v.card_id;
 select coalesce(jsonb_agg(to_jsonb(q) order by created_at desc,installment_id desc),'[]') into rows from (
  select p.id,i.id installment_id,p.title,p.category_id,p.purchase_date,i.amount_cents,i.installment_number,p.installment_count,
   p.total_amount_cents,public.finance_credit_remaining(i.id)::text remaining_cents,
   exists(select 1 from public.finance_credit_refunds f where f.purchase_id=p.id) refunded,i.created_at,
   public.finance_credit_analytic_month(c.issuer_code,p.purchase_date,i.installment_number,i.competence_date) analytic_competence_date
  from public.finance_credit_installments i join public.finance_credit_purchases p on p.id=i.purchase_id
  where i.invoice_id=v.id order by i.created_at desc,i.id desc limit 51 offset p_offset) q;
 select coalesce(jsonb_agg(report_month order by report_month),'[]') into months from (
  select distinct public.finance_credit_analytic_month(c.issuer_code,p.purchase_date,i.installment_number,i.competence_date) as report_month
  from public.finance_credit_installments i join public.finance_credit_purchases p on p.id=i.purchase_id where i.invoice_id=v.id) d;
 return jsonb_build_object('invoice',public.finance_credit_invoice_json(v.id),'analytic_months',months,
  'available_cash_cents',public.finance_credit_available_cash(c.room_id)::text,
  'purchases',case when jsonb_array_length(rows)>50 then rows-'50'::integer else rows end,
  'next_offset',case when jsonb_array_length(rows)>50 then p_offset+50 else null end);
end; $$;

revoke all on function public.finance_credit_analytic_month(text,date,integer,date),
 public.read_finance_credit_analytics(text,date,date,uuid,integer,integer,boolean) from public,anon,authenticated;
revoke all on function public.list_finance_credit_invoice_analytics(text,date,date,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.list_finance_credit_invoice_analytics(text,date,date,uuid,integer,integer) to authenticated;
commit;
