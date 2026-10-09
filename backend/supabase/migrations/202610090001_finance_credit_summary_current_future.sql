-- Etapa 6: read-only summary. No historical rows or applied migrations change.
-- Reference months continue to be the closing month. Past unpaid invoices remain
-- current commitments; months after each card's current cycle are confirmed future.
begin;
create or replace function public.get_finance_credit_summary(p_room_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb; today date := public.finance_credit_today();
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  with cards as materialized (
    select c.id, c.is_active,
      date_trunc('month', (public.finance_credit_cycle(today, c.closing_day, c.due_day, 0)->>'closes_on')::date)::date as current_month
    from public.finance_credit_cards c
    where c.room_id = p_room_id and c.owner_user_id = auth.uid()::text
  ), invoices as materialized (
    select v.id, v.due_on,
      date_trunc('month', v.closes_on)::date <= c.current_month as is_current,
      coalesce(sum(public.finance_credit_remaining(i.id)), 0) as remaining_due_cents
    from cards c join public.finance_credit_invoices v on v.card_id = c.id
    left join public.finance_credit_installments i on i.invoice_id = v.id
    group by v.id, v.due_on, v.closes_on, c.current_month
  )
  select jsonb_build_object(
    'active_count', (select count(*) from cards where is_active),
    -- Retained for compatibility: ALL confirmed outstanding commitments.
    'total_outstanding_cents', coalesce(sum(remaining_due_cents), 0)::text,
    'current_invoices_due_cents', coalesce(sum(remaining_due_cents) filter (where is_current), 0)::text,
    'future_installments_cents', coalesce(sum(remaining_due_cents) filter (where not is_current), 0)::text,
    'next_due_on', min(due_on) filter (where remaining_due_cents > 0),
    'available_cash_cents', public.finance_credit_available_cash(p_room_id)::text,
    'as_of', today
  ) into result from invoices;
  return result;
end;
$$;
revoke all on function public.get_finance_credit_summary(text) from public, anon;
grant execute on function public.get_finance_credit_summary(text) to authenticated;
commit;
