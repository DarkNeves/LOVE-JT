-- Love JT Finance, Stage 1. Uses Supabase Auth, public.users/public.room and
-- the existing is_room_member helper. No UI, recurrence engine or Realtime.
begin;

create table public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  type text not null,
  -- NULL ownership denotes the system catalog. Scoped categories are reserved
  -- for a later feature; authenticated clients cannot write this table yet.
  room_id text references public.room(room_id) on delete cascade,
  owner_user_id text references public.users(user_id) on delete restrict,
  scope text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_categories_code_check check (code ~ '^[a-z0-9][a-z0-9_-]{0,49}$'),
  constraint finance_categories_name_check check (char_length(btrim(name)) between 1 and 80),
  constraint finance_categories_type_check check (type in ('income', 'expense', 'both')),
  constraint finance_categories_sort_order_check check (sort_order >= 0),
  constraint finance_categories_ownership_check check (
    (room_id is null and owner_user_id is null and scope is null)
    or (room_id is not null and owner_user_id is not null
        and scope is not null and scope in ('personal', 'couple'))
  )
);

create unique index finance_categories_system_code_idx
  on public.finance_categories (code) where room_id is null;
create unique index finance_categories_owner_code_idx
  on public.finance_categories (room_id, owner_user_id, code) where room_id is not null;
create index finance_categories_owner_idx
  on public.finance_categories (owner_user_id) where owner_user_id is not null;

insert into public.finance_categories (code, name, type, sort_order) values
  ('housing', 'Moradia', 'expense', 10),
  ('food', 'Alimentação', 'expense', 20),
  ('transport', 'Transporte', 'expense', 30),
  ('health', 'Saúde', 'expense', 40),
  ('leisure', 'Lazer', 'expense', 50),
  ('shopping', 'Compras', 'expense', 60),
  ('subscriptions', 'Assinaturas', 'expense', 70),
  ('education', 'Educação', 'expense', 80),
  ('pets', 'Pets', 'expense', 90),
  ('gifts', 'Presentes', 'expense', 100),
  ('travel', 'Viagem', 'expense', 110),
  ('salary', 'Salário', 'income', 120),
  ('extra_income', 'Renda extra', 'income', 130),
  ('sale', 'Venda', 'income', 140),
  ('refund', 'Reembolso', 'income', 150),
  ('gift_income', 'Presente', 'income', 160),
  ('other', 'Outros', 'both', 170);

create table public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.room(room_id) on delete cascade,
  owner_user_id text not null default auth.uid()::text
    references public.users(user_id) on delete restrict,
  type text not null,
  scope text not null default 'personal',
  title text not null,
  -- Deferred NO ACTION preserves referenced categories and lets a room's
  -- cascades remove scoped categories and transactions in either trigger order.
  category_id uuid references public.finance_categories(id)
    on delete no action deferrable initially deferred,
  -- Keep each JSON number exact in JavaScript as well as in PostgreSQL.
  amount_cents bigint not null,
  currency text not null default 'BRL',
  -- Financial calendar day, never the registration timestamp or a UTC instant.
  occurred_at date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_transactions_type_check check (type in ('income', 'expense')),
  constraint finance_transactions_scope_check check (scope in ('personal', 'couple')),
  constraint finance_transactions_title_check check (char_length(btrim(title)) between 1 and 160),
  constraint finance_transactions_amount_cents_check
    check (amount_cents > 0 and amount_cents <= 9007199254740991),
  constraint finance_transactions_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint finance_transactions_occurred_at_check
    check (occurred_at between date '1000-01-01' and date '9999-12-31'),
  constraint finance_transactions_notes_check check (notes is null or char_length(notes) <= 2000)
);

-- Meu includes every owned row, including couple rows. Nós is a partial index.
-- Monthly intervals precede future type/category filters.
create index finance_transactions_owner_date_idx
  on public.finance_transactions (owner_user_id, room_id, occurred_at desc, id desc);
create index finance_transactions_couple_date_idx
  on public.finance_transactions (room_id, occurred_at desc, id desc) where scope = 'couple';
-- Also supports room deletion's FK check without relying on a partial index.
create index finance_transactions_room_date_idx
  on public.finance_transactions (room_id, occurred_at desc, id desc);
create index finance_transactions_category_idx
  on public.finance_transactions (category_id) where category_id is not null;

alter table public.finance_categories enable row level security;
alter table public.finance_transactions enable row level security;

-- Remove Supabase's default table grants, including TRUNCATE (not subject to
-- RLS). Use column grants so identity and audit defaults are database-owned.
revoke all on table public.finance_categories from public, anon, authenticated;
revoke all on table public.finance_transactions from public, anon, authenticated;
grant select on table public.finance_categories to authenticated;
grant select, delete on table public.finance_transactions to authenticated;
grant insert (room_id, type, scope, title, category_id, amount_cents, currency, occurred_at, notes)
  on table public.finance_transactions to authenticated;
grant update (type, scope, title, category_id, amount_cents, currency, occurred_at, notes)
  on table public.finance_transactions to authenticated;
grant select, insert, update, delete on table public.finance_categories to service_role;
grant select, insert, update, delete on table public.finance_transactions to service_role;

create policy finance_categories_select_visible
  on public.finance_categories for select to authenticated
  using (
    room_id is null
    or (scope = 'personal' and owner_user_id = auth.uid()::text)
    or (scope = 'couple' and public.is_room_member(room_id))
  );

create policy finance_transactions_select_visible
  on public.finance_transactions for select to authenticated
  using (
    (scope = 'personal' and owner_user_id = auth.uid()::text)
    or (scope = 'couple' and public.is_room_member(room_id))
  );

create policy finance_transactions_insert_owner
  on public.finance_transactions for insert to authenticated
  with check (owner_user_id = auth.uid()::text and public.is_room_member(room_id));

create policy finance_transactions_update_owner
  on public.finance_transactions for update to authenticated
  using (owner_user_id = auth.uid()::text)
  with check (
    owner_user_id = auth.uid()::text
    and (scope = 'personal' or public.is_room_member(room_id))
  );

create policy finance_transactions_delete_owner
  on public.finance_transactions for delete to authenticated
  using (owner_user_id = auth.uid()::text);

-- FK alone cannot validate a category's type or ownership. Run as the caller,
-- under category RLS, and prevent personal categories on shared transactions.
create or replace function public.validate_finance_transaction_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.finance_categories as category
    where category.id = new.category_id
      and category.type in (new.type, 'both')
      and (
        category.room_id is null
        or (category.room_id = new.room_id and (
          category.scope = 'couple'
          or (category.scope = 'personal' and new.scope = 'personal'
              and category.owner_user_id = new.owner_user_id)
        ))
      )
  ) then
    raise exception 'Invalid finance category' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_finance_transaction_category() from public, anon, authenticated;
create trigger finance_transactions_validate_category
  before insert or update of category_id, type, scope, room_id, owner_user_id on public.finance_transactions
  for each row execute function public.validate_finance_transaction_category();

-- Administrative catalog maintenance must not invalidate existing assignments.
-- Names/order can change; a used category's classification stays stable.
create or replace function public.protect_used_finance_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.type, new.room_id, new.owner_user_id, new.scope)
      is distinct from (old.type, old.room_id, old.owner_user_id, old.scope)
    and exists (select 1 from public.finance_transactions where category_id = old.id) then
    raise exception 'Cannot reclassify a used finance category' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_used_finance_category() from public, anon, authenticated;
create trigger finance_categories_protect_used
  before update of type, room_id, owner_user_id, scope on public.finance_categories
  for each row execute function public.protect_used_finance_category();

-- Despite its profile-specific name, this existing helper only sets NEW.updated_at.
-- Reuse it unchanged rather than introducing another timestamp function.
create trigger finance_transactions_touch_updated_at
  before update on public.finance_transactions
  for each row execute function public.touch_user_profile_updated_at();
create trigger finance_categories_touch_updated_at
  before update on public.finance_categories
  for each row execute function public.touch_user_profile_updated_at();

commit;
