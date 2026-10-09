-- Stage 2: exact cycle identity and personal card management. No historical row updates.
begin;

-- Remove only the former month-only uniqueness; references keep their original meaning.
do $$
declare constraint_name text;
begin
  select c.conname into strict constraint_name from pg_constraint c
  where c.conrelid = 'public.finance_credit_invoices'::regclass and c.contype = 'u'
    and (select array_agg(a.attname::text order by keys.position)
      from unnest(c.conkey) with ordinality keys(attnum, position)
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = keys.attnum)
      = array['card_id', 'reference_year', 'reference_month'];
  execute format('alter table public.finance_credit_invoices drop constraint %I', constraint_name);
end;
$$;
alter table public.finance_credit_invoices add constraint finance_credit_invoices_cycle_key unique(card_id, closes_on, due_on);
create index finance_credit_invoices_reference_idx on public.finance_credit_invoices(card_id, reference_year, reference_month, closes_on);

create function public.finance_credit_card_json(p_card public.finance_credit_cards) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(p_card) || jsonb_build_object('limit', public.finance_credit_limit(p_card),
    'has_history', exists(select 1 from public.finance_credit_invoices where card_id = p_card.id)
      or exists(select 1 from public.finance_credit_purchases where card_id = p_card.id));
$$;

create or replace function public.list_finance_credit_cards(p_room_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not a room member' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(public.finance_credit_card_json(c) order by c.created_at, c.id), '[]'::jsonb)
    into result from public.finance_credit_cards c where c.owner_user_id = auth.uid()::text and c.room_id = p_room_id;
  return result;
end;
$$;

create function public.get_finance_credit_summary(p_room_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not a room member' using errcode = '42501'; end if;
  -- Archiving hides the card, never its outstanding debt. No purchase/installment arrays leave the database.
  select jsonb_build_object('active_count', (select count(*) from public.finance_credit_cards
      where room_id = p_room_id and owner_user_id = auth.uid()::text and is_active),
    'total_outstanding_cents', coalesce(sum(i.amount_cents), 0)::text,
    'next_due_on', min(v.due_on)) into result
    from public.finance_credit_cards c join public.finance_credit_invoices v on v.card_id = c.id
    join public.finance_credit_installments i on i.invoice_id = v.id
    where c.room_id = p_room_id and c.owner_user_id = auth.uid()::text and v.status <> 'paid';
  return result;
end;
$$;

create or replace function public.create_finance_credit_card(p_room_id text, p_name text, p_issuer_code text,
  p_color_hex text, p_last4 text, p_brand text, p_credit_limit_cents bigint, p_closing_day integer, p_due_day integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not a room member' using errcode = '42501'; end if;
  insert into public.finance_credit_cards(room_id, owner_user_id, name, issuer_code, color_hex, last4, brand, credit_limit_cents, closing_day, due_day)
    values (p_room_id, auth.uid()::text, btrim(p_name), btrim(p_issuer_code), p_color_hex, p_last4, btrim(p_brand), p_credit_limit_cents, p_closing_day, p_due_day)
    returning * into card;
  return public.finance_credit_card_json(card);
end;
$$;

create function public.edit_finance_credit_card(p_card_id uuid, p_name text, p_issuer_code text,
  p_color_hex text, p_last4 text, p_brand text, p_credit_limit_cents bigint, p_closing_day integer, p_due_day integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards; used numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into card from public.finance_credit_cards where id = p_card_id and owner_user_id = auth.uid()::text
    and public.is_room_member(room_id) for update;
  if not found then raise exception 'Card not found' using errcode = 'P0002'; end if;
  select coalesce(sum(total_amount_cents), 0) into used from public.finance_credit_purchases where card_id = card.id;
  if p_credit_limit_cents < used then raise exception 'Limit below committed credit' using errcode = 'PVC05'; end if;
  -- Update configuration only. Existing invoices, purchases and installments remain byte-for-byte intact.
  update public.finance_credit_cards set name = btrim(p_name), issuer_code = btrim(p_issuer_code), color_hex = p_color_hex,
    last4 = p_last4, brand = btrim(p_brand), credit_limit_cents = p_credit_limit_cents,
    closing_day = p_closing_day, due_day = p_due_day where id = card.id returning * into card;
  return public.finance_credit_card_json(card);
end;
$$;

create function public.archive_finance_credit_card(p_card_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into card from public.finance_credit_cards where id = p_card_id and owner_user_id = auth.uid()::text
    and public.is_room_member(room_id) for update;
  if not found then raise exception 'Card not found' using errcode = 'P0002'; end if;
  update public.finance_credit_cards set is_active = false where id = card.id returning * into card;
  return public.finance_credit_card_json(card);
end;
$$;

create function public.delete_finance_credit_card(p_card_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into card from public.finance_credit_cards where id = p_card_id and owner_user_id = auth.uid()::text
    and public.is_room_member(room_id) for update;
  if not found then raise exception 'Card not found' using errcode = 'P0002'; end if;
  if exists(select 1 from public.finance_credit_purchases where card_id = card.id)
    or exists(select 1 from public.finance_credit_invoices where card_id = card.id) then
    raise exception 'Card has history; archive instead' using errcode = 'PVC06';
  end if;
  delete from public.finance_credit_cards where id = card.id;
end;
$$;

create function public.get_finance_credit_card_details(p_card_id uuid, p_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards; cycle jsonb; amount numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  -- Same lock as editing/purchasing keeps configuration and limit consistent in this snapshot.
  select * into card from public.finance_credit_cards where id = p_card_id and owner_user_id = auth.uid()::text
    and public.is_room_member(room_id) for share;
  if not found then raise exception 'Card not found' using errcode = 'P0002'; end if;
  cycle := public.finance_credit_cycle(p_date, card.closing_day, card.due_day, 0);
  select coalesce(sum(i.amount_cents), 0) into amount from public.finance_credit_invoices v
    join public.finance_credit_installments i on i.invoice_id = v.id
    where v.card_id = card.id and v.closes_on = (cycle->>'closes_on')::date and v.due_on = (cycle->>'due_on')::date;
  return jsonb_build_object('card', public.finance_credit_card_json(card), 'cycle', cycle, 'current_invoice_cents', amount::text);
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
  select coalesce(sum(total_amount_cents), 0) into used from public.finance_credit_purchases where card_id = card.id;
  if p_total_amount_cents > card.credit_limit_cents - used then raise exception 'Insufficient credit' using errcode = 'PVC01'; end if;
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
    if invoice.status <> 'open' then raise exception 'Invoice already closed' using errcode = 'PVC04'; end if;
    insert into public.finance_credit_installments(purchase_id, invoice_id, card_id, installment_number, amount_cents, competence_date)
      values (purchase.id, invoice.id, card.id, n, base + case when n <= remainder then 1 else 0 end,
        date_trunc('month', invoice.closes_on)::date);
  end loop;
  return public.finance_credit_purchase_result(purchase);
end;
$$;

revoke all on function public.finance_credit_card_json(public.finance_credit_cards) from public, anon, authenticated;
revoke all on function public.get_finance_credit_summary(text) from public, anon, authenticated;
revoke all on function public.edit_finance_credit_card(uuid, text, text, text, text, text, bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.archive_finance_credit_card(uuid) from public, anon, authenticated;
revoke all on function public.delete_finance_credit_card(uuid) from public, anon, authenticated;
revoke all on function public.get_finance_credit_card_details(uuid, date) from public, anon, authenticated;
grant execute on function public.get_finance_credit_summary(text) to authenticated;
grant execute on function public.edit_finance_credit_card(uuid, text, text, text, text, text, bigint, integer, integer) to authenticated;
grant execute on function public.archive_finance_credit_card(uuid) to authenticated;
grant execute on function public.delete_finance_credit_card(uuid) to authenticated;
grant execute on function public.get_finance_credit_card_details(uuid, date) to authenticated;
-- Replaced RPCs retain their authenticated-only grants. Existing table grants and RLS stay intact.
commit;
