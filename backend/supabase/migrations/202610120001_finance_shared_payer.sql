-- Shared realized expenses: creator/permissions and payer are separate.
-- No historical UPDATE, policy change, or write to any private credit ledger.
begin;
alter table public.finance_transactions
  add column payer_user_id text references public.users(user_id) on delete restrict,
  add column payment_method text,
  add constraint finance_shared_payer_shape check (
    (payer_user_id is null and payment_method is null)
    or (payer_user_id is not null and payment_method is not null
      and payment_method in ('cash', 'credit_card')
      and type = 'expense' and scope = 'couple' and source = 'manual')
  );
create index finance_transactions_payer_month_idx
  on public.finance_transactions(room_id, payer_user_id, occurred_at desc, id desc)
  where payer_user_id is not null;
-- Extend only the existing writable column allowlist, under the same RLS.
grant insert(payer_user_id,payment_method), update(payer_user_id,payment_method)
  on public.finance_transactions to authenticated;

create function public.validate_finance_shared_payer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.payer_user_id is not null and not exists (
    select 1 from public.room r where r.room_id = new.room_id
      and new.payer_user_id in (r.user_1, r.user_2)
  ) then raise exception 'Payer must belong to the room' using errcode = '23514'; end if;
  return new;
end; $$;
revoke all on function public.validate_finance_shared_payer() from public, anon, authenticated;
create trigger finance_transactions_validate_payer
  before insert or update of payer_user_id, room_id on public.finance_transactions
  for each row execute function public.validate_finance_shared_payer();

-- NULL is deliberately retained for legacy transactions. The fallback reproduces
-- their former accounting attribution, without asserting or persisting a payer.
create function public.finance_cash_owner(t public.finance_transactions) returns text
language sql immutable set search_path = '' as $$
  select case when t.type = 'expense' then coalesce(t.payer_user_id, t.owner_user_id) else t.owner_user_id end;
$$;
create function public.finance_cash_balance(p_room text, p_user text, p_month date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(case when t.type = 'income' then t.amount_cents else -t.amount_cents end), 0)
  from public.finance_transactions t where t.room_id = p_room
    and public.finance_cash_owner(t) = p_user
    and t.payment_method is distinct from 'credit_card'
    and t.occurred_at >= p_month and t.occurred_at < p_month + interval '1 month';
$$;
revoke all on function public.finance_cash_owner(public.finance_transactions),
  public.finance_cash_balance(text,text,date) from public, anon, authenticated;

-- Same account-row mutex used by savings and invoice payment. Updates lock both
-- old and new origins in deterministic order; payment audit remains immutable.
create or replace function public.finance_lock_cash_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare before_row public.finance_transactions; after_row public.finance_transactions; account_key record;
begin
  if tg_op <> 'INSERT' then
    if old.source = 'credit_invoice_payment' then raise exception 'Payment audit is immutable' using errcode = '42501'; end if;
    before_row := old;
  end if;
  if tg_op <> 'DELETE' then after_row := new; end if;
  for account_key in
    select distinct room_id, user_id from (values
      (before_row.room_id, public.finance_cash_owner(before_row)),
      (after_row.room_id, public.finance_cash_owner(after_row))
    ) as origins(room_id,user_id) where room_id is not null and user_id is not null
    order by room_id, user_id
  loop
    insert into public.finance_savings_accounts(room_id,owner_user_id)
      values(account_key.room_id,account_key.user_id) on conflict(room_id,owner_user_id) do nothing;
    perform 1 from public.finance_savings_accounts where room_id = account_key.room_id
      and owner_user_id = account_key.user_id for update;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;

create or replace function public.finance_credit_available_cash(p_room text) returns numeric
language sql stable set search_path = '' as $$
  select public.finance_cash_balance(p_room, auth.uid()::text, date_trunc('month',public.finance_credit_today())::date)
    - coalesce((select balance_cents from public.finance_savings_accounts
      where room_id = p_room and owner_user_id = auth.uid()::text),0);
$$;

-- Reporting stays under the existing transaction SELECT policy. Payer never
-- confers UPDATE/DELETE ownership and never exposes private card information.
create function public.list_finance_transactions(p_room_id text, p_view text, p_from date, p_to date,
  p_limit integer default 200, p_offset integer default 0) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare rows jsonb;
begin
  if auth.uid() is null then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_view is null or p_view not in ('mine','couple') or p_from is null or p_to is null
    or p_to <= p_from or p_to - p_from > 366 or p_limit is null or p_limit not between 1 and 200
    or p_offset is null or p_offset < 0 then raise exception 'Invalid page' using errcode = '23514'; end if;
  select coalesce(jsonb_agg(to_jsonb(t) order by occurred_at desc,id desc),'[]'::jsonb) into rows from (
    select * from public.finance_transactions t where t.room_id = p_room_id
      and t.occurred_at >= p_from and t.occurred_at < p_to
      and ((p_view = 'couple' and t.scope = 'couple') or (p_view = 'mine'
        and (case when t.type = 'expense' then coalesce(t.payer_user_id,t.owner_user_id) else t.owner_user_id end) = auth.uid()::text))
    order by occurred_at desc,id desc limit p_limit + 1 offset p_offset
  ) t;
  return jsonb_build_object('transactions',case when jsonb_array_length(rows)>p_limit then rows-p_limit else rows end,
    'next_offset',case when jsonb_array_length(rows)>p_limit then p_offset+p_limit else null end);
end; $$;
revoke all on function public.list_finance_transactions(text,text,date,date,integer,integer) from public, anon;
grant execute on function public.list_finance_transactions(text,text,date,date,integer,integer) to authenticated;

-- The savings function follows below with only the source-attribution predicates
-- changed. Its validation, idempotency, account mutex and ledger remain intact.
create or replace function public.move_finance_savings(
  p_room_id text, p_month date, p_type text, p_amount_cents bigint, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account public.finance_savings_accounts;
  movement public.finance_savings_movements;
  financial_balance numeric;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then
    raise exception 'Not a room member' using errcode = '42501';
  end if;
  if p_month is null or p_month not between date '1000-01-01' and date '9999-12-01'
    or extract(day from p_month) <> 1 or p_type is null or p_type not in ('deposit', 'withdrawal')
    or p_amount_cents is null or p_amount_cents <= 0 or p_amount_cents > 9007199254740991 or p_request_id is null then
    raise exception 'Invalid savings transfer' using errcode = '23514';
  end if;
  insert into public.finance_savings_accounts (room_id) values (p_room_id)
    on conflict (room_id, owner_user_id) do nothing;
  -- Serializes all transfers for this account, including concurrent devices.
  select * into account from public.finance_savings_accounts
    where room_id = p_room_id and owner_user_id = auth.uid()::text for update;
  select * into movement from public.finance_savings_movements
    where savings_account_id = account.id and request_id = p_request_id;
  if found then
    if movement.type <> p_type or movement.amount_cents <> p_amount_cents or movement.balance_month <> p_month then
      raise exception 'Idempotency key reused with different input' using errcode = 'PVS03';
    end if;
    return jsonb_build_object('snapshot', public.get_finance_savings(p_room_id), 'movement', to_jsonb(movement));
  end if;
  if p_type = 'deposit' then
    if exists (select 1 from public.finance_transactions t where t.room_id = p_room_id
      and public.finance_cash_owner(t) = auth.uid()::text and t.payment_method is distinct from 'credit_card' and t.occurred_at >= p_month
      and t.occurred_at < p_month + interval '1 month' and t.currency <> 'BRL') then
      raise exception 'Unsupported currency' using errcode = 'PVS04';
    end if;
    -- Cash attribution follows the payer; NULL retains the legacy origin.
    select coalesce(sum(case when t.type = 'income' then t.amount_cents else -t.amount_cents end), 0)
      into financial_balance from public.finance_transactions t
      where t.room_id = p_room_id and public.finance_cash_owner(t) = auth.uid()::text and t.payment_method is distinct from 'credit_card'
        and t.occurred_at >= p_month and t.occurred_at < p_month + interval '1 month';
    if p_amount_cents > financial_balance - account.balance_cents then
      raise exception 'Insufficient available balance' using errcode = 'PVS01';
    end if;
  elsif p_amount_cents > account.balance_cents then
    raise exception 'Insufficient savings balance' using errcode = 'PVS02';
  end if;
  insert into public.finance_savings_movements(savings_account_id, room_id, type, amount_cents, request_id, balance_month)
    values (account.id, p_room_id, p_type, p_amount_cents, p_request_id, p_month) returning * into movement;
  update public.finance_savings_accounts set balance_cents = balance_cents
      + case when p_type = 'deposit' then p_amount_cents else -p_amount_cents end,
      version = version + 1, updated_at = now() where id = account.id;
  -- Ledger and cached balance commit together; any error rolls both back.
  return jsonb_build_object('snapshot', public.get_finance_savings(p_room_id), 'movement', to_jsonb(movement));
end;
$$;

commit;
