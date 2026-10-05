// In-memory PostgreSQL checks; never opens the project's Supabase or a real account.
// Optional test runtime: npm install --prefix web/node_modules/.cache/finance-fixed-db --no-save --no-package-lock --ignore-scripts @electric-sql/pglite
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('../node_modules/.cache/finance-fixed-db/node_modules/@electric-sql/pglite');
const migrationRoot = path.resolve(__dirname, '../../backend/supabase/migrations');
const self = '11111111-1111-4111-8111-111111111111';
const partner = '22222222-2222-4222-8222-222222222222';
const outsider = '33333333-3333-4333-8333-333333333333';
const db = new PGlite();
async function identity(id) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec('set role authenticated');
}
async function scalar(sql, params = []) { return (await db.query(sql, params)).rows[0].value; }
async function adminScalar(sql, params = []) { await db.exec('reset role'); return scalar(sql, params); }
const create = (scope = 'personal', day = 5, category = null) => scalar(
  'select public.create_finance_fixed_expense($1,$2,$3,$4,$5,$6,$7) as value',
  ['ROOM', scope, 'Celular', category, 3500, day, '2026-10-01']);
const list = (month = '2026-10-01', view = 'mine', room = 'ROOM') => scalar(
  'select public.list_finance_fixed_occurrences($1,$2,$3) as value', [room, month, view]);
const pay = (id, date = '2026-10-04') => scalar('select public.pay_finance_fixed_occurrence($1,$2) as value', [id, date]);
async function denied(action, code) { await assert.rejects(action, error => error.code === code); }

async function main() {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create table public.users (user_id text primary key);
    create table public.room (room_id text primary key, user_1 text, user_2 text);
    insert into public.users values ('${self}'), ('${partner}'), ('${outsider}');
    insert into public.room values ('ROOM', '${self}', '${partner}'), ('OTHER', '${outsider}', null);
    create function public.is_room_member(p_room_id text) returns boolean language sql stable security definer set search_path = '' as $$
      select exists (select 1 from public.room where room_id = p_room_id
        and (user_1 = auth.uid()::text or user_2 = auth.uid()::text));
    $$;
    create function public.touch_user_profile_updated_at() returns trigger language plpgsql as $$
      begin new.updated_at = now(); return new; end;
    $$;
  `);
  await db.exec(fs.readFileSync(path.join(migrationRoot, '202610030001_finance_foundation.sql'), 'utf8'));
  await db.exec(fs.readFileSync(path.join(migrationRoot, '202610040001_finance_fixed_expenses.sql'), 'utf8'));
  const expenseCategory = await scalar("select id as value from public.finance_categories where code = 'subscriptions'");
  const incomeCategory = await scalar("select id as value from public.finance_categories where code = 'salary'");
  const privateCategory = await scalar(`insert into public.finance_categories
    (code, name, type, room_id, owner_user_id, scope) values ('private', 'Private', 'expense', 'ROOM', $1, 'personal')
    returning id as value`, [partner]);
  await identity(self);
  const personal = await create('personal', 5, expenseCategory);
  const shared = await create('couple', 31);
  assert.equal(personal.status, 'pending');
  assert.equal(personal.owner_user_id, self);
  assert.equal(personal.amount_cents, 3500);
  assert.equal(personal.due_at, '2026-10-05');
  await denied(() => create('personal', 5, incomeCategory), '23514');
  await denied(() => create('personal', 5, privateCategory), '23514');
  await denied(() => create('couple', 5, privateCategory), '23514');
  await denied(() => create('personal', 0), '23514');
  await denied(() => create('personal', 32), '23514');
  await denied(() => db.query('insert into public.finance_fixed_expenses (room_id, owner_user_id) values ($1,$2)', ['ROOM', partner]), '42501');
  await denied(() => db.query("update public.finance_fixed_occurrences set status = 'paid' where id = $1", [personal.id]), '42501');
  assert.equal(Number(await adminScalar('select count(*) as value from public.finance_transactions')), 0, 'scheduling must not create real expenses');
  await identity(self);
  assert.equal((await list('2026-09-01')).length, 0);
  assert.equal((await list('2027-02-01')).find(r => r.fixed_expense_id === shared.fixed_expense_id).due_at, '2027-02-28');
  assert.equal((await list('2028-02-01')).find(r => r.fixed_expense_id === shared.fixed_expense_id).due_at, '2028-02-29');
  assert.equal((await list('2026-11-01')).find(r => r.fixed_expense_id === shared.fixed_expense_id).due_at, '2026-11-30');
  assert.equal((await list('9999-12-01')).find(r => r.fixed_expense_id === shared.fixed_expense_id).due_at, '9999-12-31');
  await list('2026-10-01');
  await list('2026-10-01');
  assert.equal(Number(await adminScalar('select count(*) as value from public.finance_fixed_occurrences where fixed_expense_id = $1 and month = $2', [personal.fixed_expense_id, '2026-10-01'])), 1);
  await identity(partner);
  const partnerPersonal = await create();
  const partnerShared = await create('couple');
  const coupled = await list('2026-10-01', 'couple');
  assert.deepEqual(new Set(coupled.map(r => r.id)), new Set([shared.id, partnerShared.id]));
  assert.deepEqual((await list()).map(r => r.id).sort(), [partnerPersonal.id, partnerShared.id].sort());
  assert.equal(Number(await scalar('select count(*) as value from public.finance_fixed_occurrences where id = $1', [personal.id])), 0, 'RLS must hide personal occurrences from partner');
  await denied(() => pay(shared.id), 'P0002');
  await identity(outsider);
  await denied(() => list(), '42501');
  await denied(() => create(), '42501');
  await denied(() => pay(personal.id), 'P0002');
  await identity(self);
  const nextMonth = (await list('2026-11-01')).find(r => r.fixed_expense_id === personal.fixed_expense_id);
  await denied(() => pay(nextMonth.id), '23514');
  const payment = await pay(personal.id); // early payment, day 4 for a day-5 expense
  assert.equal(payment.occurrence.status, 'paid');
  assert.equal(payment.transaction.type, 'expense');
  assert.equal(payment.transaction.occurred_at, '2026-10-04');
  assert.equal(payment.transaction.owner_user_id, self);
  assert.equal(payment.transaction.amount_cents, 3500);
  assert.equal(payment.transaction.category_id, expenseCategory);
  assert.equal(payment.transaction.scope, 'personal');
  const retried = await pay(personal.id);
  assert.equal(retried.transaction.id, payment.transaction.id, 'retry must return the existing movement');
  assert.equal(Number(await adminScalar('select count(*) as value from public.finance_transactions')), 1);
  assert.equal(Number(await adminScalar("select sum(amount_cents) as value from public.finance_transactions where type = 'expense'")), 3500);
  await identity(self);
  assert.equal((await list()).find(r => r.id === personal.id).status, 'paid');
  assert.equal((await list('2026-11-01')).find(r => r.id === nextMonth.id).status, 'pending');
  // Inject a failure AFTER inserting a movement; the whole RPC must roll back.
  await db.exec('reset role');
  await db.exec(`create function public.fail_payment_test() returns trigger language plpgsql as $$
      begin raise exception 'Injected failure'; end;
    $$;
    create trigger fail_payment_test before update on public.finance_fixed_occurrences
      for each row execute function public.fail_payment_test();`);
  await identity(self);
  await denied(() => pay(shared.id), 'P0001');
  assert.equal(Number(await adminScalar('select count(*) as value from public.finance_transactions')), 1);
  assert.equal(await adminScalar('select status as value from public.finance_fixed_occurrences where id = $1', [shared.id]), 'pending');
  await db.exec('drop trigger fail_payment_test on public.finance_fixed_occurrences; drop function public.fail_payment_test();');
  await identity(self);
  const sharedPayment = await pay(shared.id);
  assert.equal(sharedPayment.transaction.scope, 'couple');
  // Late payment belongs to the actual payment month; next recurrence stays independent.
  const late = await pay(nextMonth.id, '2026-12-04');
  assert.equal(late.transaction.occurred_at, '2026-12-04');
  await denied(() => db.query('delete from public.finance_transactions where id = $1', [payment.transaction.id]), '23503');
  // Upgrade an existing, paid database, rather than testing only a fresh install.
  await db.exec('reset role');
  await db.exec(fs.readFileSync(path.join(migrationRoot, '202610040002_finance_fixed_edit_and_delete.sql'), 'utf8'));
  await identity(self);
  const beforeEdit = Number(await scalar('select count(*) as value from public.finance_fixed_occurrences where fixed_expense_id = $1', [shared.fixed_expense_id]));
  const edit = id => scalar('select public.edit_finance_fixed_expense($1,$2,$3,$4,$5,$6) as value',
    [id, 'personal', 'Internet privado', expenseCategory, 4500, 29]);
  const definition = await edit(shared.fixed_expense_id);
  assert.equal(definition.scope, 'personal'); assert.equal(definition.amount_cents, 4500);
  const october = (await list()).find(r => r.id === shared.id);
  assert.equal(october.status, 'paid'); assert.equal(october.title, 'Celular'); assert.equal(october.amount_cents, 3500);
  assert.equal(october.scope, 'couple'); assert.equal(october.due_day, 31);
  assert.equal(october.definition.title, 'Internet privado', 'editor must receive the current definition, not the historical snapshot');
  const novemberUpdated = (await list('2026-11-01')).find(r => r.fixed_expense_id === shared.fixed_expense_id);
  assert.equal(novemberUpdated.amount_cents, 4500); assert.equal(novemberUpdated.title, 'Internet privado');
  assert.equal(novemberUpdated.due_at, '2026-11-29'); assert.equal(novemberUpdated.scope, 'personal');
  assert.equal(Number(await scalar('select count(*) as value from public.finance_fixed_occurrences where fixed_expense_id = $1', [shared.fixed_expense_id])), beforeEdit);
  assert.equal((await scalar('select to_jsonb(t) as value from public.finance_transactions t where id = $1', [sharedPayment.transaction.id])).amount_cents, 3500);
  await identity(partner);
  await denied(() => edit(shared.fixed_expense_id), 'P0002');
  const sharedHistory = (await list('2026-10-01', 'couple')).find(r => r.id === shared.id);
  assert.equal(sharedHistory.title, 'Celular');
  assert.equal(sharedHistory.definition, null, 'partner cannot see a now-private definition through paid shared history');
  assert.ok(!(await list('2026-11-01', 'couple')).some(r => r.fixed_expense_id === shared.fixed_expense_id));
  const remove = id => scalar('select public.delete_finance_transaction($1) as value', [id]);
  await denied(() => remove(sharedPayment.transaction.id), 'P0002');
  await identity(self);
  const reversed = await remove(sharedPayment.transaction.id);
  assert.equal(reversed.occurrence.status, 'pending'); assert.equal(reversed.occurrence.transaction_id, null);
  assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions where id = $1', [sharedPayment.transaction.id])), 0);
  const repaid = await pay(shared.id);
  assert.equal(repaid.transaction.amount_cents, 3500, 'reversed occurrence pays its own snapshot');
  assert.equal(repaid.transaction.scope, 'couple');
  assert.equal((await pay(shared.id)).transaction.id, repaid.transaction.id);
  const ordinary = await scalar(`insert into public.finance_transactions (room_id, type, title, amount_cents, occurred_at)
    values ('ROOM', 'income', 'Salário', 10000, '2026-10-04') returning id as value`);
  assert.equal((await remove(ordinary)).occurrence, null);
  assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions where id = $1', [ordinary])), 0);
  // Failure while reversing must preserve both the paid occurrence and the real movement.
  await db.exec('reset role');
  await db.exec(`create function public.fail_delete_test() returns trigger language plpgsql as $$
      begin raise exception 'Injected delete failure'; end;
    $$;
    create trigger fail_delete_test before delete on public.finance_transactions
      for each row execute function public.fail_delete_test();`);
  await identity(self);
  await denied(() => remove(repaid.transaction.id), 'P0001');
  assert.equal((await list()).find(r => r.id === shared.id).status, 'paid');
  assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions where id = $1', [repaid.transaction.id])), 1);
  console.log('PostgreSQL migration, RLS, recurrence, short months, atomic rollback, early payment and idempotency checks passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.close());
