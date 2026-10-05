// In-memory PostgreSQL only; never connects to Supabase or a real account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { PGlite } = require('../node_modules/.cache/finance-fixed-db/node_modules/@electric-sql/pglite');
const db = new PGlite();
const self = '11111111-1111-4111-8111-111111111111', partner = '22222222-2222-4222-8222-222222222222';
const outsider = '33333333-3333-4333-8333-333333333333';
async function identity(id) {
  await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec('set role authenticated');
}
async function scalar(sql, params = []) { return (await db.query(sql, params)).rows[0].value; }
const get = (room = 'ROOM') => scalar('select public.get_finance_savings($1) as value', [room]);
const move = (type, cents, key = randomUUID(), month = '2026-10-01') => scalar(
  'select public.move_finance_savings($1,$2,$3,$4,$5) as value', ['ROOM', month, type, cents, key]);
const denied = (fn, code) => assert.rejects(fn, error => error.code === code);
async function main() {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid; $$;
    create table public.users(user_id text primary key);
    create table public.room(room_id text primary key, user_1 text, user_2 text);
    insert into public.users values ('${self}'), ('${partner}'), ('${outsider}');
    insert into public.room values ('ROOM','${self}','${partner}'), ('OTHER','${outsider}',null);
    create function public.is_room_member(p_room_id text) returns boolean language sql stable security definer set search_path = '' as $$
      select exists(select 1 from public.room where room_id = p_room_id and (user_1 = auth.uid()::text or user_2 = auth.uid()::text)); $$;
    create function public.touch_user_profile_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;`);
  const migrations = path.resolve(__dirname, '../../backend/supabase/migrations');
  for (const name of ['202610030001_finance_foundation.sql', '202610040001_finance_fixed_expenses.sql',
    '202610040002_finance_fixed_edit_and_delete.sql', '202610050001_finance_savings.sql']) {
    await db.exec(fs.readFileSync(path.join(migrations, name), 'utf8'));
  }
  await identity(self);
  for (const [type, scope, cents, date] of [['income','personal',80000,'2026-10-01'], ['income','couple',40000,'2026-10-01'],
    ['expense','personal',20000,'2026-10-02'], ['income','personal',999999,'2026-09-01'], ['income','personal',30000,'2026-11-01']]) {
    await db.query('insert into public.finance_transactions(room_id,type,scope,title,amount_cents,occurred_at) values ($1,$2,$3,$4,$5,$6)',
      ['ROOM',type,scope,'Teste',cents,date]);
  }
  await identity(partner);
  await db.exec("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,occurred_at) values ('ROOM','income','couple','Parceiro',999999,'2026-10-01')");
  await identity(self);
  assert.equal((await get()).balance_cents, '0');
  const transactionCount = await scalar('select count(*) as value from public.finance_transactions');
  const key = randomUUID();
  const saved = await move('deposit', 20000, key);
  assert.equal(saved.snapshot.balance_cents, '20000');
  assert.equal(saved.snapshot.account.name, 'Caixinha');
  assert.equal(saved.snapshot.account.owner_user_id, self);
  assert.equal(saved.snapshot.history[0].id, saved.movement.id);
  const retried = await move('deposit', 20000, key);
  assert.equal(retried.movement.id, saved.movement.id); assert.equal(retried.snapshot.version, '1');
  await denied(() => move('withdrawal', 20000, key), 'PVS03');
  await denied(() => move('deposit', 20001, key), 'PVS03');
  await denied(() => move('deposit', 20000, key, '2026-11-01'), 'PVS03');
  assert.equal((await move('withdrawal', 5000)).snapshot.balance_cents, '15000');
  assert.equal((await move('deposit', 101)).snapshot.balance_cents, '15101');
  assert.equal((await move('withdrawal', 1)).snapshot.balance_cents, '15100');
  await denied(() => move('deposit', 84901), 'PVS01');
  assert.equal((await move('deposit', 84900)).snapshot.balance_cents, '100000', 'Meu includes owned couple rows, but not partner or other months');
  await denied(() => move('deposit', 1), 'PVS01');
  await denied(() => move('withdrawal', 100001), 'PVS02');
  assert.equal((await move('withdrawal', 100000)).snapshot.balance_cents, '0');
  await denied(() => move('withdrawal', 1), 'PVS02');
  await denied(() => move('deposit', 30001, randomUUID(), '2026-11-01'), 'PVS01');
  for (const cents of [0, -1, '9007199254740992', null]) await denied(() => move('deposit', cents), '23514');
  await denied(() => move('income', 1), '23514');
  await denied(() => move('deposit', 1, randomUUID(), '2026-10-05'), '23514');
  await denied(() => move('deposit', 1, null), '23514');

  // Account lock serializes independent operations; retries share a ledger row.
  const concurrent = await Promise.allSettled([move('deposit', 60000), move('deposit', 60000)]);
  assert.equal(concurrent.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(concurrent.find(r => r.status === 'rejected').reason.code, 'PVS01');
  const withdrawals = await Promise.allSettled([move('withdrawal', 40000), move('withdrawal', 40000)]);
  assert.equal(withdrawals.filter(r => r.status === 'fulfilled').length, 1);
  const repeatedKey = randomUUID();
  const repeated = await Promise.all([move('withdrawal', 5000, repeatedKey), move('withdrawal', 5000, repeatedKey)]);
  assert.equal(repeated[0].movement.id, repeated[1].movement.id); assert.equal((await get()).balance_cents, '15000');
  assert.equal(await scalar('select count(*) as value from public.finance_transactions'), transactionCount, 'Transfers never create income or expenses');
  assert.equal(Number(await scalar('select count(*) as value from public.finance_savings_accounts')), 1);
  const ownAccount = (await get()).account.id;
  await denied(() => db.query('update public.finance_savings_accounts set balance_cents = 0 where id = $1', [ownAccount]), '42501');
  await denied(() => db.query('delete from public.finance_savings_movements where savings_account_id = $1', [ownAccount]), '42501');
  await denied(() => db.query('insert into public.finance_savings_accounts(room_id,owner_user_id) values ($1,$2)', ['ROOM',partner]), '42501');

  await identity(partner);
  assert.equal(await scalar('select count(*) as value from public.finance_savings_accounts where id = $1', [ownAccount]), 0);
  assert.equal(await scalar('select count(*) as value from public.finance_savings_movements where owner_user_id = $1', [self]), 0);
  assert.equal((await get()).account, null);
  const partnerSaved = await move('deposit', 10000, key);
  assert.notEqual(partnerSaved.snapshot.account.id, ownAccount); assert.equal(partnerSaved.movement.owner_user_id, partner);
  await identity(outsider); await denied(() => get(), '42501'); await denied(() => move('deposit', 1), '42501');
  await identity(''); await denied(() => get(), '42501'); await denied(() => move('deposit', 1), '42501');

  await identity(self);
  const beforeFailure = await get();
  await db.exec('reset role');
  await db.exec(`create function public.fail_savings_test() returns trigger language plpgsql as $$ begin raise exception 'Injected failure'; end; $$;
    create trigger fail_savings_test before update on public.finance_savings_accounts for each row execute function public.fail_savings_test();`);
  await identity(self); await denied(() => move('deposit', 1), 'P0001');
  const afterFailure = await get();
  assert.equal(afterFailure.balance_cents, beforeFailure.balance_cents); assert.equal(afterFailure.version, beforeFailure.version);
  assert.equal(afterFailure.history.length, beforeFailure.history.length, 'A balance failure rolls back the ledger too');
  await db.exec('reset role'); await db.exec('drop trigger fail_savings_test on public.finance_savings_accounts; drop function public.fail_savings_test();');
  await identity(self);
  for (let i = 0; i < 22; i++) await move('deposit', 1);
  assert.equal((await get()).history.length, 20, 'Recent history is bounded without deleting old movements');
  assert.equal(String(await scalar("select sum(case when type = 'deposit' then amount_cents else -amount_cents end) as value from public.finance_savings_movements")), (await get()).balance_cents);
  assert.ok(Number(await scalar('select count(*) as value from public.finance_savings_movements')) > 20);
  const carried = BigInt((await get()).balance_cents);
  for (let i = 0; i < 2; i++) await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values ('ROOM','income','Grande valor',$1,'2026-12-01')", [Number.MAX_SAFE_INTEGER]);
  await move('deposit', Number.MAX_SAFE_INTEGER, randomUUID(), '2026-12-01');
  const exact = await move('deposit', Number(BigInt(Number.MAX_SAFE_INTEGER) - carried), randomUUID(), '2026-12-01');
  assert.equal(exact.snapshot.balance_cents, String(2n * BigInt(Number.MAX_SAFE_INTEGER)), 'Aggregate balance stays exact beyond JSON safe integers');
  console.log('PASS: savings migration, private RLS, exact cents, Meu/month semantics, limits, atomic rollback, concurrent transfers, idempotency and preserved history');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.close());
