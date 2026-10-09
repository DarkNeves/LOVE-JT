// Offline PostgreSQL checks. Never uses credentials, network or Supabase.
// From repository root, prepare the ignored test runtime once:
// npm install --prefix web/node_modules/.cache/finance-credit-db --no-save --package-lock=false @electric-sql/pglite@0.5.8
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { PGlite } = require('../node_modules/.cache/finance-credit-db/node_modules/@electric-sql/pglite');
const self = '11111111-1111-4111-8111-111111111111';
const partner = '22222222-2222-4222-8222-222222222222';
const outsider = '33333333-3333-4333-8333-333333333333';
const migration = '202610080001_finance_credit_foundation.sql';
async function setup(management = true) {
  const db = new PGlite();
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
  for (const name of ['202610030001_finance_foundation.sql', '202610040001_finance_fixed_expenses.sql',
    '202610040002_finance_fixed_edit_and_delete.sql', '202610050001_finance_savings.sql', migration]) {
    await db.exec(fs.readFileSync(path.resolve(__dirname, '../../backend/supabase/migrations', name), 'utf8'));
  }
  if (management) await db.exec(fs.readFileSync(path.resolve(__dirname, '../../backend/supabase/migrations/202610080002_finance_credit_card_management.sql'), 'utf8'));
  const scalar = async (sql, params = []) => (await db.query(sql, params)).rows[0].value;
  async function identity(id) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec('set role authenticated');
  }
  const category = await scalar("select id as value from public.finance_categories where code = 'shopping'");
  const card = (limit = 200000, closing = 8, due = 15, room = 'ROOM') => scalar(
    'select public.create_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) as value',
    [room, 'Pessoal', 'test', '#aabbcc', '1234', null, limit, closing, due]);
  const purchase = (cardId, cents = 10001, count = 3, key = 'request', date = '2026-10-08', cat = category, title = 'Compra') => scalar(
    'select public.create_finance_credit_purchase($1,$2,$3,$4,$5,$6,$7) as value', [cardId, title, cat, cents, date, count, key]);
  return { db, scalar, identity, card, purchase, category };
}
const denied = (fn, code) => assert.rejects(fn, error => {
  assert.equal(error.code, code, error.message); return true;
});
function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../../backend/src', file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Date, Error, BigInt, require(name) {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`); return dependencies[name];
  } }, { filename: file });
  return exports;
}
module.exports = { setup, denied, load, self, partner, outsider, migration };
