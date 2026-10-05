-- Personal savings: internal transfers, never finance_transactions.
begin;

create table public.finance_savings_accounts (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete cascade,
  owner_user_id text not null default auth.uid()::text references public.users(user_id) on delete restrict,
  name text not null default 'Caixinha' check (char_length(btrim(name)) between 1 and 80),
  balance_cents bigint not null default 0 check (balance_cents >= 0),
  version bigint not null default 0 check (version >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, owner_user_id),
  unique (id, room_id, owner_user_id)
);

create table public.finance_savings_movements (
  id uuid primary key default gen_random_uuid(),
  savings_account_id uuid not null,
  room_id text not null,
  owner_user_id text not null default auth.uid()::text,
  type text not null check (type in ('deposit', 'withdrawal')),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 9007199254740991),
  request_id uuid not null,
  -- Matches the existing Meu/month calculation used to authorize this transfer.
  balance_month date not null check (balance_month between date '1000-01-01' and date '9999-12-01' and extract(day from balance_month) = 1),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (savings_account_id, room_id, owner_user_id)
    references public.finance_savings_accounts(id, room_id, owner_user_id) on delete cascade,
  unique (savings_account_id, request_id)
);
create index finance_savings_history_idx on public.finance_savings_movements(savings_account_id, created_at desc, id desc);
create index finance_savings_movements_owner_idx on public.finance_savings_movements(owner_user_id, room_id);

alter table public.finance_savings_accounts enable row level security;
alter table public.finance_savings_movements enable row level security;
create policy finance_savings_accounts_owner on public.finance_savings_accounts for all to authenticated
  using (owner_user_id = auth.uid()::text and public.is_room_member(room_id))
  with check (owner_user_id = auth.uid()::text and public.is_room_member(room_id));
create policy finance_savings_movements_owner on public.finance_savings_movements for all to authenticated
  using (owner_user_id = auth.uid()::text and public.is_room_member(room_id))
  with check (owner_user_id = auth.uid()::text and public.is_room_member(room_id));
-- Direct writes would bypass the balance lock and ledger. Authenticated writes
-- run only through the owner-checked atomic RPC; audit rows cannot be rewritten.
revoke all on public.finance_savings_accounts, public.finance_savings_movements from public, anon, authenticated;
grant select on public.finance_savings_accounts, public.finance_savings_movements to authenticated;
grant select, insert, update, delete on public.finance_savings_accounts, public.finance_savings_movements to service_role;

create function public.get_finance_savings(p_room_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then
    raise exception 'Not a room member' using errcode = '42501';
  end if;
  -- One statement keeps balance, version and recent ledger in the same snapshot.
  select jsonb_build_object(
    'account', jsonb_build_object('id', a.id, 'room_id', a.room_id, 'owner_user_id', a.owner_user_id,
      'name', a.name, 'created_at', a.created_at, 'updated_at', a.updated_at),
    'balance_cents', a.balance_cents::text, 'version', a.version::text,
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc, h.id desc) from (
      select m.* from public.finance_savings_movements m where m.savings_account_id = a.id
        and m.owner_user_id = auth.uid()::text and m.room_id = p_room_id
      order by m.created_at desc, m.id desc limit 20
    ) h), '[]'::jsonb)
  ) into result from public.finance_savings_accounts a
    where a.room_id = p_room_id and a.owner_user_id = auth.uid()::text;
  return coalesce(result, jsonb_build_object('account', null, 'balance_cents', '0', 'version', '0', 'history', '[]'::jsonb));
end;
$$;

create function public.move_finance_savings(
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
      and t.owner_user_id = auth.uid()::text and t.occurred_at >= p_month
      and t.occurred_at < p_month + interval '1 month' and t.currency <> 'BRL') then
      raise exception 'Unsupported currency' using errcode = 'PVS04';
    end if;
    -- Exactly Meu: owned personal AND owned couple rows, in the selected month.
    select coalesce(sum(case when t.type = 'income' then t.amount_cents else -t.amount_cents end), 0)
      into financial_balance from public.finance_transactions t
      where t.room_id = p_room_id and t.owner_user_id = auth.uid()::text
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
revoke all on function public.get_finance_savings(text) from public, anon, authenticated;
revoke all on function public.move_finance_savings(text, date, text, bigint, uuid) from public, anon, authenticated;
grant execute on function public.get_finance_savings(text) to authenticated;
grant execute on function public.move_finance_savings(text, date, text, bigint, uuid) to authenticated;
commit;
