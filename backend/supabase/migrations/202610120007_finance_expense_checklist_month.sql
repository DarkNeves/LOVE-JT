-- Add civil-month history without changing migration 006 or any financial ledger.
begin;
alter table public.finance_expense_checklist add column competence_month date;
-- Creation is a timestamp; use the app's Brazilian civil timezone explicitly.
-- Disable only this table's audit trigger during the backfill, preserving updated_at/completed_at.
alter table public.finance_expense_checklist disable trigger finance_expense_checklist_touch;
update public.finance_expense_checklist
  set competence_month = date_trunc('month', created_at at time zone 'America/Manaus')::date;
alter table public.finance_expense_checklist enable trigger finance_expense_checklist_touch;
alter table public.finance_expense_checklist
  alter column competence_month set not null,
  alter column competence_month set default date_trunc('month', now() at time zone 'America/Manaus')::date,
  add constraint finance_expense_checklist_month_shape check (
    extract(day from competence_month) = 1
    and competence_month between date '1000-01-01' and date '9999-12-01'
  );
drop index public.finance_expense_checklist_owner_order_idx;
create index finance_expense_checklist_owner_month_order_idx
  on public.finance_expense_checklist(owner_user_id, competence_month, created_at desc, id desc);
grant insert(competence_month) on public.finance_expense_checklist to authenticated;
-- Month is immutable even for alternate clients; edits cannot move history.
create function public.prevent_finance_checklist_month_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.competence_month is distinct from old.competence_month then
    raise exception 'Checklist competence is immutable' using errcode = '23514';
  end if;
  return new;
end; $$;
revoke all on function public.prevent_finance_checklist_month_change() from public, anon, authenticated;
create trigger finance_expense_checklist_month_immutable before update on public.finance_expense_checklist
  for each row execute function public.prevent_finance_checklist_month_change();
commit;
