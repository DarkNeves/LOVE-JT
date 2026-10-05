-- Monthly schedules are separate from real movements. No historical migration/RLS changes.
begin;

create table public.finance_fixed_expenses (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete cascade,
  owner_user_id text not null default auth.uid()::text references public.users(user_id) on delete restrict,
  scope text not null default 'personal' check (scope in ('personal', 'couple')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  category_id uuid references public.finance_categories(id) on delete no action deferrable initially deferred,
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 9007199254740991),
  currency text not null default 'BRL' check (currency = 'BRL'),
  due_day integer not null check (due_day between 1 and 31),
  start_month date not null check (start_month between date '1000-01-01' and date '9999-12-01' and extract(day from start_month) = 1),
  created_at timestamptz not null default now()
);

create table public.finance_fixed_occurrences (
  id uuid primary key default gen_random_uuid(),
  fixed_expense_id uuid not null references public.finance_fixed_expenses(id) on delete cascade,
  month date not null check (month between date '1000-01-01' and date '9999-12-01' and extract(day from month) = 1),
  due_at date not null,
  status text not null default 'pending' check (status in ('pending', 'paid')),
  -- A linked movement cannot be removed and recreated to pay an occurrence twice.
  transaction_id uuid unique references public.finance_transactions(id) on delete no action deferrable initially deferred,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (fixed_expense_id, month),
  check (date_trunc('month', due_at)::date = month),
  check ((status = 'pending' and transaction_id is null and paid_at is null)
      or (status = 'paid' and transaction_id is not null and paid_at is not null))
);

create index finance_fixed_expenses_room_start_idx on public.finance_fixed_expenses(room_id, start_month);
create index finance_fixed_expenses_owner_idx on public.finance_fixed_expenses(owner_user_id, room_id);
create index finance_fixed_expenses_category_idx on public.finance_fixed_expenses(category_id) where category_id is not null;
create index finance_fixed_occurrences_month_idx on public.finance_fixed_occurrences(month, due_at);

alter table public.finance_fixed_expenses enable row level security;
alter table public.finance_fixed_occurrences enable row level security;
revoke all on public.finance_fixed_expenses, public.finance_fixed_occurrences from public, anon, authenticated;
grant select on public.finance_fixed_expenses, public.finance_fixed_occurrences to authenticated;
grant select, insert, update, delete on public.finance_fixed_expenses, public.finance_fixed_occurrences to service_role;

create policy finance_fixed_expenses_visible on public.finance_fixed_expenses for select to authenticated
  using (public.is_room_member(room_id) and (owner_user_id = auth.uid()::text or scope = 'couple'));
create policy finance_fixed_occurrences_visible on public.finance_fixed_occurrences for select to authenticated
  using (exists (select 1 from public.finance_fixed_expenses e where e.id = fixed_expense_id));

-- Shared definitions cannot reference a partner's private category. Same rule as real movements.
create function public.validate_finance_fixed_category() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.finance_categories c where c.id = new.category_id and c.type in ('expense', 'both')
      and (c.room_id is null or (c.room_id = new.room_id and (c.scope = 'couple'
        or (c.scope = 'personal' and new.scope = 'personal' and c.owner_user_id = new.owner_user_id))))
  ) then
    raise exception 'Invalid fixed expense category' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_finance_fixed_category() from public, anon, authenticated;
create trigger finance_fixed_expenses_validate_category before insert or update on public.finance_fixed_expenses
  for each row execute function public.validate_finance_fixed_category();

create function public.protect_fixed_finance_category() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.type, new.room_id, new.owner_user_id, new.scope)
    is distinct from (old.type, old.room_id, old.owner_user_id, old.scope)
    and exists (select 1 from public.finance_fixed_expenses where category_id = old.id) then
    raise exception 'Cannot reclassify a scheduled category' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_fixed_finance_category() from public, anon, authenticated;
create trigger finance_categories_protect_fixed before update on public.finance_categories
  for each row execute function public.protect_fixed_finance_category();

-- Clamp days 29-31 to the last day of shorter months; never spill into the next month.
create function public.finance_fixed_due_date(p_month date, p_day integer) returns date
language sql immutable set search_path = '' as $$
  select p_month + (least(p_day, extract(day from (p_month + interval '1 month - 1 day'))::integer) - 1);
$$;
create function public.finance_fixed_occurrence_json(p_occurrence public.finance_fixed_occurrences, p_expense public.finance_fixed_expenses)
returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(p_occurrence) || jsonb_build_object(
    'room_id', p_expense.room_id, 'owner_user_id', p_expense.owner_user_id, 'scope', p_expense.scope,
    'title', p_expense.title, 'category_id', p_expense.category_id, 'amount_cents', p_expense.amount_cents,
    'currency', p_expense.currency, 'due_day', p_expense.due_day);
$$;
revoke all on function public.finance_fixed_due_date(date, integer) from public, anon, authenticated;
revoke all on function public.finance_fixed_occurrence_json(public.finance_fixed_occurrences, public.finance_fixed_expenses) from public, anon, authenticated;

create function public.create_finance_fixed_expense(
  p_room_id text, p_scope text, p_title text, p_category_id uuid, p_amount_cents bigint, p_due_day integer, p_start_month date
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  expense public.finance_fixed_expenses;
  occurrence public.finance_fixed_occurrences;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then
    raise exception 'Not a room member' using errcode = '42501';
  end if;
  insert into public.finance_fixed_expenses (room_id, scope, title, category_id, amount_cents, due_day, start_month)
    values (p_room_id, p_scope, btrim(p_title), p_category_id, p_amount_cents, p_due_day, p_start_month)
    returning * into expense;
  insert into public.finance_fixed_occurrences (fixed_expense_id, month, due_at)
    values (expense.id, expense.start_month, public.finance_fixed_due_date(expense.start_month, expense.due_day))
    returning * into occurrence;
  return public.finance_fixed_occurrence_json(occurrence, expense);
end;
$$;

create function public.list_finance_fixed_occurrences(p_room_id text, p_month date, p_view text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id) then
    raise exception 'Not a room member' using errcode = '42501';
  end if;
  if p_month is null or p_month not between date '1000-01-01' and date '9999-12-01'
    or extract(day from p_month) <> 1 or p_view is null or p_view not in ('mine', 'couple') then
    raise exception 'Invalid scheduled month' using errcode = '23514';
  end if;
  -- Generate ONLY the requested civil month and only definitions visible in that view.
  insert into public.finance_fixed_occurrences (fixed_expense_id, month, due_at)
    select e.id, p_month, public.finance_fixed_due_date(p_month, e.due_day)
    from public.finance_fixed_expenses e where e.room_id = p_room_id and e.start_month <= p_month
      and ((p_view = 'mine' and e.owner_user_id = auth.uid()::text) or (p_view = 'couple' and e.scope = 'couple'))
    on conflict (fixed_expense_id, month) do nothing;
  select coalesce(jsonb_agg(public.finance_fixed_occurrence_json(o, e) order by o.due_at, o.id), '[]'::jsonb)
    into result from public.finance_fixed_occurrences o join public.finance_fixed_expenses e on e.id = o.fixed_expense_id
    where o.month = p_month and e.room_id = p_room_id
      and ((p_view = 'mine' and e.owner_user_id = auth.uid()::text) or (p_view = 'couple' and e.scope = 'couple'));
  return result;
end;
$$;

create function public.pay_finance_fixed_occurrence(p_occurrence_id uuid, p_paid_on date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  occurrence public.finance_fixed_occurrences;
  expense public.finance_fixed_expenses;
  movement public.finance_transactions;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  -- The creator retains ownership and write access, just like existing movements.
  -- A row lock serializes concurrent confirmations (including retries from another device).
  select o.* into occurrence from public.finance_fixed_occurrences o
    join public.finance_fixed_expenses e on e.id = o.fixed_expense_id
    where o.id = p_occurrence_id and e.owner_user_id = auth.uid()::text and public.is_room_member(e.room_id)
    for update of o;
  if not found then raise exception 'Occurrence not found' using errcode = 'P0002'; end if;
  select * into expense from public.finance_fixed_expenses where id = occurrence.fixed_expense_id;
  if occurrence.status = 'paid' then
    select * into movement from public.finance_transactions where id = occurrence.transaction_id;
    return jsonb_build_object('occurrence', public.finance_fixed_occurrence_json(occurrence, expense), 'transaction', to_jsonb(movement));
  end if;
  if p_paid_on is null or p_paid_on not between date '1000-01-01' and date '9999-12-31'
    or date_trunc('month', p_paid_on)::date < occurrence.month then
    raise exception 'Payment must be in the current or a later occurrence month' using errcode = '23514';
  end if;
  -- Owner is derived from auth.uid(), never a client-provided owner or payer.
  insert into public.finance_transactions (room_id, type, scope, title, category_id, amount_cents, currency, occurred_at)
    values (expense.room_id, 'expense', expense.scope, expense.title, expense.category_id, expense.amount_cents, expense.currency, p_paid_on)
    returning * into movement;
  update public.finance_fixed_occurrences set status = 'paid', transaction_id = movement.id, paid_at = now()
    where id = occurrence.id returning * into occurrence;
  return jsonb_build_object('occurrence', public.finance_fixed_occurrence_json(occurrence, expense), 'transaction', to_jsonb(movement));
end;
$$;

revoke all on function public.create_finance_fixed_expense(text, text, text, uuid, bigint, integer, date) from public, anon, authenticated;
revoke all on function public.list_finance_fixed_occurrences(text, date, text) from public, anon, authenticated;
revoke all on function public.pay_finance_fixed_occurrence(uuid, date) from public, anon, authenticated;
grant execute on function public.create_finance_fixed_expense(text, text, text, uuid, bigint, integer, date) to authenticated;
grant execute on function public.list_finance_fixed_occurrences(text, date, text) to authenticated;
grant execute on function public.pay_finance_fixed_occurrence(uuid, date) to authenticated;

commit;
