-- Personal manual checklist, deliberately independent of every financial ledger.
begin;
create table public.finance_expense_checklist (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null default auth.uid()::text references public.users(user_id) on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 2 and 160),
  amount_cents bigint not null check (amount_cents between 1 and 9007199254740991),
  status text not null default 'pending' check (status in ('pending', 'done')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_expense_checklist_completion check ((status = 'done') = (completed_at is not null))
);
create index finance_expense_checklist_owner_order_idx
  on public.finance_expense_checklist(owner_user_id, status, created_at desc, id desc);
create function public.touch_finance_expense_checklist() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'pending' then new.completed_at := null;
  elsif old.status <> 'done' then new.completed_at := now();
  end if;
  return new;
end; $$;
revoke all on function public.touch_finance_expense_checklist() from public, anon, authenticated;
create trigger finance_expense_checklist_touch before update on public.finance_expense_checklist
  for each row execute function public.touch_finance_expense_checklist();
alter table public.finance_expense_checklist enable row level security;
create policy finance_expense_checklist_owner on public.finance_expense_checklist
  for all to authenticated using (owner_user_id = (select auth.uid())::text)
  with check (owner_user_id = (select auth.uid())::text);
revoke all on public.finance_expense_checklist from public, anon, authenticated;
grant select, delete on public.finance_expense_checklist to authenticated;
grant insert(id, title, amount_cents), update(title, amount_cents, status)
  on public.finance_expense_checklist to authenticated;
commit;
