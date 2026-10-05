-- Preserve paid history while editing definitions; explicit deletion reverses a payment atomically.
begin;

alter table public.finance_fixed_occurrences
  add column room_id text,
  add column owner_user_id text,
  add column scope text,
  add column title text,
  add column category_id uuid references public.finance_categories(id) on delete no action deferrable initially deferred,
  add column amount_cents bigint,
  add column currency text,
  add column due_day integer;
update public.finance_fixed_occurrences o set room_id = e.room_id, owner_user_id = e.owner_user_id,
  scope = e.scope, title = e.title, category_id = e.category_id, amount_cents = e.amount_cents,
  currency = e.currency, due_day = e.due_day from public.finance_fixed_expenses e where e.id = o.fixed_expense_id;
update public.finance_fixed_occurrences o set room_id = t.room_id, owner_user_id = t.owner_user_id,
  scope = t.scope, title = t.title, category_id = t.category_id, amount_cents = t.amount_cents, currency = t.currency
  from public.finance_transactions t where o.transaction_id = t.id and o.status = 'paid';
-- Drain deferred FK checks from the backfill before the next ALTER TABLE.
set constraints all immediate;
alter table public.finance_fixed_occurrences
  alter column room_id set not null, alter column owner_user_id set not null,
  alter column scope set not null, alter column title set not null,
  alter column amount_cents set not null, alter column currency set not null, alter column due_day set not null,
  add check (scope in ('personal', 'couple')),
  add check (char_length(btrim(title)) between 1 and 160),
  add check (amount_cents > 0 and amount_cents <= 9007199254740991),
  add check (currency = 'BRL'), add check (due_day between 1 and 31);
create index finance_fixed_occurrences_category_idx on public.finance_fixed_occurrences(category_id) where category_id is not null;

-- The snapshot scope, not today's definition scope, controls visibility of paid history.
drop policy finance_fixed_occurrences_visible on public.finance_fixed_occurrences;
create policy finance_fixed_occurrences_visible on public.finance_fixed_occurrences for select to authenticated
  using (public.is_room_member(room_id) and (owner_user_id = auth.uid()::text or scope = 'couple'));

create function public.snapshot_finance_fixed_occurrence() returns trigger
language plpgsql set search_path = '' as $$
declare expense public.finance_fixed_expenses;
begin
  -- Serialize new occurrences with definition edits, including lazy future-month generation.
  select * into expense from public.finance_fixed_expenses where id = new.fixed_expense_id for share;
  if not found then raise exception 'Fixed expense not found' using errcode = '23503'; end if;
  new.room_id := expense.room_id; new.owner_user_id := expense.owner_user_id;
  new.scope := expense.scope; new.title := expense.title; new.category_id := expense.category_id;
  new.amount_cents := expense.amount_cents; new.currency := expense.currency; new.due_day := expense.due_day;
  new.due_at := public.finance_fixed_due_date(new.month, expense.due_day);
  return new;
end;
$$;
revoke all on function public.snapshot_finance_fixed_occurrence() from public, anon, authenticated;
create trigger finance_fixed_occurrences_snapshot before insert on public.finance_fixed_occurrences
  for each row execute function public.snapshot_finance_fixed_occurrence();

create or replace function public.finance_fixed_occurrence_json(p_occurrence public.finance_fixed_occurrences, p_expense public.finance_fixed_expenses)
returns jsonb language sql stable set search_path = '' as $$
  -- Editing opens the current definition; the card itself always shows its own snapshot.
  select to_jsonb(p_occurrence) || jsonb_build_object('definition',
    case when p_expense.owner_user_id = auth.uid()::text then to_jsonb(p_expense) else null end);
$$;

create or replace function public.protect_fixed_finance_category() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.type, new.room_id, new.owner_user_id, new.scope)
    is distinct from (old.type, old.room_id, old.owner_user_id, old.scope)
    and (exists (select 1 from public.finance_fixed_expenses where category_id = old.id)
      or exists (select 1 from public.finance_fixed_occurrences where category_id = old.id)) then
    raise exception 'Cannot reclassify a scheduled category' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.list_finance_fixed_occurrences(p_room_id text, p_month date, p_view text)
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
  insert into public.finance_fixed_occurrences (fixed_expense_id, month, due_at)
    select e.id, p_month, public.finance_fixed_due_date(p_month, e.due_day)
    from public.finance_fixed_expenses e where e.room_id = p_room_id and e.start_month <= p_month
      and ((p_view = 'mine' and e.owner_user_id = auth.uid()::text) or (p_view = 'couple' and e.scope = 'couple'))
    on conflict (fixed_expense_id, month) do nothing;
  select coalesce(jsonb_agg(public.finance_fixed_occurrence_json(o, e) order by o.due_at, o.id), '[]'::jsonb)
    into result from public.finance_fixed_occurrences o join public.finance_fixed_expenses e on e.id = o.fixed_expense_id
    where o.month = p_month and o.room_id = p_room_id
      and ((p_view = 'mine' and o.owner_user_id = auth.uid()::text) or (p_view = 'couple' and o.scope = 'couple'));
  return result;
end;
$$;

create function public.edit_finance_fixed_expense(
  p_fixed_expense_id uuid, p_scope text, p_title text, p_category_id uuid, p_amount_cents bigint, p_due_day integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare expense public.finance_fixed_expenses;
begin
  select * into expense from public.finance_fixed_expenses where id = p_fixed_expense_id
    and owner_user_id = auth.uid()::text and public.is_room_member(room_id) for update;
  if not found then raise exception 'Fixed expense not found' using errcode = 'P0002'; end if;
  update public.finance_fixed_expenses set scope = p_scope, title = btrim(p_title), category_id = p_category_id,
    amount_cents = p_amount_cents, due_day = p_due_day where id = expense.id returning * into expense;
  -- No new rows or real movements; paid snapshots and their transactions stay untouched.
  update public.finance_fixed_occurrences set scope = expense.scope, title = expense.title,
    category_id = expense.category_id, amount_cents = expense.amount_cents, due_day = expense.due_day,
    due_at = public.finance_fixed_due_date(month, expense.due_day)
    where fixed_expense_id = expense.id and status = 'pending';
  return to_jsonb(expense);
end;
$$;

create or replace function public.pay_finance_fixed_occurrence(p_occurrence_id uuid, p_paid_on date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  occurrence public.finance_fixed_occurrences;
  expense public.finance_fixed_expenses;
  movement public.finance_transactions;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into occurrence from public.finance_fixed_occurrences where id = p_occurrence_id
    and owner_user_id = auth.uid()::text and public.is_room_member(room_id) for update;
  if not found then raise exception 'Occurrence not found' using errcode = 'P0002'; end if;
  select * into expense from public.finance_fixed_expenses where id = occurrence.fixed_expense_id;
  if occurrence.status = 'paid' then
    select * into movement from public.finance_transactions where id = occurrence.transaction_id;
    return jsonb_build_object('occurrence', public.finance_fixed_occurrence_json(occurrence, expense), 'transaction', to_jsonb(movement));
  end if;
  if p_paid_on is null or p_paid_on not between date '1000-01-01' and date '9999-12-31'
    or date_trunc('month', p_paid_on)::date < occurrence.month then
    raise exception 'Invalid payment month' using errcode = '23514';
  end if;
  insert into public.finance_transactions (room_id, type, scope, title, category_id, amount_cents, currency, occurred_at)
    values (occurrence.room_id, 'expense', occurrence.scope, occurrence.title, occurrence.category_id,
      occurrence.amount_cents, occurrence.currency, p_paid_on) returning * into movement;
  update public.finance_fixed_occurrences set status = 'paid', transaction_id = movement.id, paid_at = now()
    where id = occurrence.id returning * into occurrence;
  return jsonb_build_object('occurrence', public.finance_fixed_occurrence_json(occurrence, expense), 'transaction', to_jsonb(movement));
end;
$$;

create function public.delete_finance_transaction(p_transaction_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  occurrence public.finance_fixed_occurrences;
  expense public.finance_fixed_expenses;
  movement public.finance_transactions;
  reversed jsonb := null;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  -- Match payment's lock order: occurrence, then transaction. Only the owner can lock/delete.
  select o.* into occurrence from public.finance_fixed_occurrences o
    where o.transaction_id = p_transaction_id and o.owner_user_id = auth.uid()::text for update;
  select * into movement from public.finance_transactions where id = p_transaction_id
    and owner_user_id = auth.uid()::text for update;
  if not found then raise exception 'Transaction not found' using errcode = 'P0002'; end if;
  if occurrence.id is not null then
    update public.finance_fixed_occurrences set status = 'pending', transaction_id = null, paid_at = null
      where id = occurrence.id returning * into occurrence;
    select * into expense from public.finance_fixed_expenses where id = occurrence.fixed_expense_id;
    reversed := public.finance_fixed_occurrence_json(occurrence, expense);
  end if;
  delete from public.finance_transactions where id = movement.id;
  return jsonb_build_object('occurrence', reversed);
end;
$$;

revoke all on function public.edit_finance_fixed_expense(uuid, text, text, uuid, bigint, integer) from public, anon, authenticated;
revoke all on function public.delete_finance_transaction(uuid) from public, anon, authenticated;
grant execute on function public.edit_finance_fixed_expense(uuid, text, text, uuid, bigint, integer) to authenticated;
grant execute on function public.delete_finance_transaction(uuid) to authenticated;
commit;
