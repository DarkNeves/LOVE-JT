-- Personal credit only. No cash movements, savings changes or invoice payments.
begin;

create table public.finance_credit_cards (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete restrict,
  owner_user_id text not null default auth.uid()::text references public.users(user_id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  issuer_code text not null check (char_length(btrim(issuer_code)) between 1 and 50),
  color_hex text check (color_hex ~ '^#[0-9a-fA-F]{6}$'),
  last4 text check (last4 ~ '^[0-9]{4}$'),
  brand text check (char_length(btrim(brand)) between 1 and 50),
  credit_limit_cents bigint not null check (credit_limit_cents between 1 and 9007199254740991),
  closing_day integer not null check (closing_day between 1 and 31),
  due_day integer not null check (due_day between 1 and 31),
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, owner_user_id)
);

create table public.finance_credit_invoices (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null,
  owner_user_id text not null default auth.uid()::text,
  -- Reference is ALWAYS the closing month. Due-month references can collide:
  -- close 28/due 29: February 2026 and March 2026 both become due March 29.
  reference_year integer not null check (reference_year between 1000 and 9999),
  reference_month integer not null check (reference_month between 1 and 12),
  closes_on date not null check (closes_on between date '1000-01-01' and date '9999-12-31'),
  due_on date not null check (due_on between date '1000-01-01' and date '9999-12-31'),
  status text not null default 'open' check (status in ('open', 'closed', 'paid')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (card_id, owner_user_id) references public.finance_credit_cards(id, owner_user_id) on delete restrict,
  unique (card_id, reference_year, reference_month), unique (id, card_id),
  check (due_on > closes_on),
  check (reference_year = extract(year from closes_on) and reference_month = extract(month from closes_on))
);

create table public.finance_credit_purchases (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null,
  owner_user_id text not null default auth.uid()::text,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  category_id uuid not null references public.finance_categories(id) on delete restrict,
  total_amount_cents bigint not null check (total_amount_cents between 1 and 9007199254740991),
  purchase_date date not null check (purchase_date between date '1000-01-01' and date '9999-12-31'),
  installment_count integer not null check (installment_count between 1 and 120 and installment_count <= total_amount_cents),
  idempotency_key text not null check (char_length(btrim(idempotency_key)) between 1 and 200),
  created_at timestamptz not null default now(),
  foreign key (card_id, owner_user_id) references public.finance_credit_cards(id, owner_user_id) on delete restrict,
  unique (owner_user_id, idempotency_key), unique (id, card_id)
);

create table public.finance_credit_installments (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null, invoice_id uuid not null,
  -- Internal relational guard: a purchase cannot be assigned to another card's invoice.
  card_id uuid not null,
  installment_number integer not null check (installment_number >= 1),
  amount_cents bigint not null check (amount_cents between 1 and 9007199254740991),
  competence_date date not null check (competence_date between date '1000-01-01' and date '9999-12-01'
    and extract(day from competence_date) = 1),
  created_at timestamptz not null default now(),
  foreign key (purchase_id, card_id) references public.finance_credit_purchases(id, card_id) on delete restrict,
  foreign key (invoice_id, card_id) references public.finance_credit_invoices(id, card_id) on delete restrict,
  unique (purchase_id, installment_number)
);

create index finance_credit_cards_owner_room_idx on public.finance_credit_cards(owner_user_id, room_id, is_active);
create index finance_credit_cards_room_idx on public.finance_credit_cards(room_id);
create index finance_credit_invoices_owner_due_idx on public.finance_credit_invoices(owner_user_id, status, due_on);
create index finance_credit_purchases_card_date_idx on public.finance_credit_purchases(card_id, purchase_date);
create index finance_credit_purchases_category_idx on public.finance_credit_purchases(category_id);
create index finance_credit_installments_invoice_idx on public.finance_credit_installments(invoice_id);
create index finance_credit_installments_competence_idx on public.finance_credit_installments(competence_date);
-- Existing unique indexes cover invoice/card/reference, purchases/owner and installments/purchase.

alter table public.finance_credit_cards enable row level security;
alter table public.finance_credit_invoices enable row level security;
alter table public.finance_credit_purchases enable row level security;
alter table public.finance_credit_installments enable row level security;
revoke all on public.finance_credit_cards, public.finance_credit_invoices,
  public.finance_credit_purchases, public.finance_credit_installments from public, anon, authenticated;
grant select on public.finance_credit_cards, public.finance_credit_invoices,
  public.finance_credit_purchases, public.finance_credit_installments to authenticated;
grant insert (room_id, name, issuer_code, color_hex, last4, brand, credit_limit_cents, closing_day, due_day)
  on public.finance_credit_cards to authenticated;
-- Preserve financial history/configuration; only archival is writable in this foundation.
grant update (is_active), delete on public.finance_credit_cards to authenticated;
grant select, insert, update, delete on public.finance_credit_cards, public.finance_credit_invoices,
  public.finance_credit_purchases, public.finance_credit_installments to service_role;

create policy finance_credit_cards_select_owner on public.finance_credit_cards for select to authenticated
  using (owner_user_id = auth.uid()::text and public.is_room_member(room_id));
create policy finance_credit_cards_insert_owner on public.finance_credit_cards for insert to authenticated
  with check (owner_user_id = auth.uid()::text and public.is_room_member(room_id));
create policy finance_credit_cards_update_owner on public.finance_credit_cards for update to authenticated
  using (owner_user_id = auth.uid()::text and public.is_room_member(room_id))
  with check (owner_user_id = auth.uid()::text and public.is_room_member(room_id));
create policy finance_credit_cards_delete_owner on public.finance_credit_cards for delete to authenticated
  using (owner_user_id = auth.uid()::text and public.is_room_member(room_id));
create policy finance_credit_invoices_select_owner on public.finance_credit_invoices for select to authenticated
  using (owner_user_id = auth.uid()::text and exists (select 1 from public.finance_credit_cards c where c.id = card_id));
create policy finance_credit_purchases_select_owner on public.finance_credit_purchases for select to authenticated
  using (owner_user_id = auth.uid()::text and exists (select 1 from public.finance_credit_cards c where c.id = card_id));
create policy finance_credit_installments_select_owner on public.finance_credit_installments for select to authenticated
  using (exists (select 1 from public.finance_credit_purchases p where p.id = purchase_id and p.owner_user_id = auth.uid()::text));
-- Invoices/purchases/installments are read-only to clients. Only validated RPCs can create them.

create trigger finance_credit_cards_touch_updated_at before update on public.finance_credit_cards
  for each row execute function public.touch_user_profile_updated_at();
create trigger finance_credit_invoices_touch_updated_at before update on public.finance_credit_invoices
  for each row execute function public.touch_user_profile_updated_at();

create function public.validate_finance_credit_category() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.finance_categories c join public.finance_credit_cards card on card.id = new.card_id
    where c.id = new.category_id and c.type in ('expense', 'both')
      and (c.room_id is null or (c.room_id = card.room_id
        and (c.scope = 'couple' or (c.scope = 'personal' and c.owner_user_id = new.owner_user_id))))) then
    raise exception 'Invalid credit category' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_finance_credit_category() from public, anon, authenticated;
create trigger finance_credit_purchases_validate_category before insert or update on public.finance_credit_purchases
  for each row execute function public.validate_finance_credit_category();

create function public.protect_credit_finance_category() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.type, new.room_id, new.owner_user_id, new.scope) is distinct from (old.type, old.room_id, old.owner_user_id, old.scope)
    and exists (select 1 from public.finance_credit_purchases where category_id = old.id) then
    raise exception 'Cannot reclassify a used credit category' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_credit_finance_category() from public, anon, authenticated;
create trigger finance_categories_protect_credit before update on public.finance_categories
  for each row execute function public.protect_credit_finance_category();

-- One source of truth for all credit cycles; reuse Finance's existing clamp helper.
-- p_offset advances closing months, never shifts an already clamped day.
create function public.finance_credit_cycle(p_purchase_date date, p_closing_day integer, p_due_day integer, p_offset integer default 0)
returns jsonb language plpgsql immutable security definer set search_path = '' as $$
declare month_start date; closes date; due date;
begin
  if p_purchase_date is null or p_purchase_date not between date '1000-01-01' and date '9999-12-31'
    or p_closing_day is null or p_closing_day not between 1 and 31
    or p_due_day is null or p_due_day not between 1 and 31 or p_offset is null or p_offset not between 0 and 119 then
    raise exception 'Invalid credit cycle' using errcode = '23514';
  end if;
  month_start := date_trunc('month', p_purchase_date)::date;
  if p_purchase_date > public.finance_fixed_due_date(month_start, p_closing_day) then
    month_start := (month_start + interval '1 month')::date;
  end if;
  month_start := (month_start + make_interval(months => p_offset))::date;
  closes := public.finance_fixed_due_date(month_start, p_closing_day);
  due := public.finance_fixed_due_date(month_start, p_due_day);
  if due <= closes then due := public.finance_fixed_due_date((month_start + interval '1 month')::date, p_due_day); end if;
  if due > date '9999-12-31' then raise exception 'Credit cycle outside date range' using errcode = '23514'; end if;
  return jsonb_build_object('reference_year', extract(year from closes)::integer,
    'reference_month', extract(month from closes)::integer, 'closes_on', closes, 'due_on', due);
end;
$$;

-- Stage 5 can replace the commitment source with a payment/refund ledger here.
-- Do not release credit merely because an invoice status changes.
create function public.finance_credit_limit(p_card public.finance_credit_cards) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('credit_limit_cents', p_card.credit_limit_cents::text,
    'used_limit_cents', used::text, 'available_limit_cents', (p_card.credit_limit_cents - used)::text)
  from (select coalesce(sum(total_amount_cents), 0) as used from public.finance_credit_purchases where card_id = p_card.id) q;
$$;
create function public.finance_credit_purchase_result(p_purchase public.finance_credit_purchases) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('purchase', to_jsonb(p_purchase),
    'installments', coalesce((select jsonb_agg(to_jsonb(i) order by i.installment_number)
      from public.finance_credit_installments i where i.purchase_id = p_purchase.id), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(to_jsonb(v) order by v.closes_on)
      from public.finance_credit_invoices v where exists (select 1 from public.finance_credit_installments i
        where i.purchase_id = p_purchase.id and i.invoice_id = v.id)), '[]'::jsonb),
    'limit', public.finance_credit_limit(c)) from public.finance_credit_cards c where c.id = p_purchase.card_id;
$$;

create function public.list_finance_credit_cards(p_room_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not a room member' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('limit', public.finance_credit_limit(c))
    order by c.created_at, c.id), '[]'::jsonb) into result from public.finance_credit_cards c
    where c.owner_user_id = auth.uid()::text and c.room_id = p_room_id;
  return result;
end;
$$;
create function public.create_finance_credit_card(p_room_id text, p_name text, p_issuer_code text,
  p_color_hex text, p_last4 text, p_brand text, p_credit_limit_cents bigint, p_closing_day integer, p_due_day integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare card public.finance_credit_cards;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then raise exception 'Not a room member' using errcode = '42501'; end if;
  insert into public.finance_credit_cards(room_id, owner_user_id, name, issuer_code, color_hex, last4, brand, credit_limit_cents, closing_day, due_day)
    values (p_room_id, auth.uid()::text, btrim(p_name), btrim(p_issuer_code), p_color_hex, p_last4, btrim(p_brand), p_credit_limit_cents, p_closing_day, p_due_day)
    returning * into card;
  return to_jsonb(card) || jsonb_build_object('limit', public.finance_credit_limit(card));
end;
$$;

create function public.create_finance_credit_purchase(p_card_id uuid, p_title text, p_category_id uuid,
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
  -- Same-user keys serialize even across different cards. Card locks serialize available credit.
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
  -- Category trigger validates system, room-shared and own personal expense categories.
  insert into public.finance_credit_purchases(card_id, owner_user_id, title, category_id,
    total_amount_cents, purchase_date, installment_count, idempotency_key)
    values (card.id, auth.uid()::text, btrim(p_title), p_category_id, p_total_amount_cents,
      p_purchase_date, p_installment_count, btrim(p_idempotency_key)) returning * into purchase;
  base := p_total_amount_cents / p_installment_count;
  remainder := p_total_amount_cents % p_installment_count;
  for n in 1..p_installment_count loop
    cycle := public.finance_credit_cycle(p_purchase_date, card.closing_day, card.due_day, n - 1);
    insert into public.finance_credit_invoices(card_id, owner_user_id, reference_year, reference_month, closes_on, due_on)
      values (card.id, auth.uid()::text, (cycle->>'reference_year')::integer, (cycle->>'reference_month')::integer,
        (cycle->>'closes_on')::date, (cycle->>'due_on')::date)
      on conflict (card_id, reference_year, reference_month) do nothing;
    select * into invoice from public.finance_credit_invoices where card_id = card.id
      and reference_year = (cycle->>'reference_year')::integer and reference_month = (cycle->>'reference_month')::integer;
    if invoice.status <> 'open' then raise exception 'Invoice already closed' using errcode = 'PVC04'; end if;
    insert into public.finance_credit_installments(purchase_id, invoice_id, card_id, installment_number, amount_cents, competence_date)
      values (purchase.id, invoice.id, card.id, n, base + case when n <= remainder then 1 else 0 end,
        date_trunc('month', invoice.closes_on)::date);
  end loop;
  -- A single RPC transaction commits all rows; any error rolls all of them back.
  return public.finance_credit_purchase_result(purchase);
end;
$$;

revoke all on function public.finance_credit_cycle(date, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.finance_credit_limit(public.finance_credit_cards) from public, anon, authenticated;
revoke all on function public.finance_credit_purchase_result(public.finance_credit_purchases) from public, anon, authenticated;
revoke all on function public.list_finance_credit_cards(text) from public, anon, authenticated;
revoke all on function public.create_finance_credit_card(text, text, text, text, text, text, bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.create_finance_credit_purchase(uuid, text, uuid, bigint, date, integer, text) from public, anon, authenticated;
grant execute on function public.finance_credit_cycle(date, integer, integer, integer) to authenticated;
grant execute on function public.list_finance_credit_cards(text) to authenticated;
grant execute on function public.create_finance_credit_card(text, text, text, text, text, text, bigint, integer, integer) to authenticated;
grant execute on function public.create_finance_credit_purchase(uuid, text, uuid, bigint, date, integer, text) to authenticated;
commit;
