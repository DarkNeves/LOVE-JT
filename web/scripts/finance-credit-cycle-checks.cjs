const assert = require('node:assert/strict');
const { setup, denied, self } = require('./finance-credit-check-helpers.cjs');
async function main() {
  const { db, scalar, identity } = await setup();
  try {
    await identity(self);
    const cycle = (date, closing, due, offset = 0) => scalar('select public.finance_credit_cycle($1,$2,$3,$4) as value', [date, closing, due, offset]);
    for (const date of ['2026-10-07', '2026-10-08']) {
      assert.deepEqual(await cycle(date, 8, 15), { reference_year: 2026, reference_month: 10, closes_on: '2026-10-08', due_on: '2026-10-15' });
    }
    assert.equal((await cycle('2026-10-09', 8, 15)).closes_on, '2026-11-08');
    assert.equal((await cycle('2026-10-25', 25, 5)).due_on, '2026-11-05');
    assert.deepEqual(await cycle('2026-12-26', 25, 5), { reference_year: 2027, reference_month: 1, closes_on: '2027-01-25', due_on: '2027-02-05' });
    for (const day of [29, 30, 31]) {
      assert.equal((await cycle('2026-02-28', day, day)).closes_on, '2026-02-28');
      assert.equal((await cycle('2028-02-29', day, day)).closes_on, '2028-02-29');
      assert.equal((await cycle('2026-01-31', 31, day)).due_on, '2026-02-28');
    }
    assert.equal((await cycle('2026-04-30', 31, 31)).due_on, '2026-05-31', 'Equal clamped date advances to next month');
    assert.equal((await cycle('2026-01-31', 31, 5, 1)).closes_on, '2026-02-28');
    assert.equal((await cycle('2026-01-31', 31, 5, 2)).closes_on, '2026-03-31', 'Clamp does not drift future months');
    const feb = await cycle('2026-02-28', 28, 29), mar = await cycle('2026-03-28', 28, 29);
    assert.equal(feb.due_on, mar.due_on); assert.notEqual(feb.reference_month, mar.reference_month);
    for (const args of [['2026-10-08', 0, 15], ['2026-10-08', 8, 32], ['2026-10-08', 8, 15, -1], ['9999-12-31', 31, 5]]) {
      await denied(() => cycle(...args), '23514');
    }
    // Calendar invariant across all configured days, leap/short months and future cycles.
    const invariants = await scalar(`select bool_and((c->>'due_on')::date > (c->>'closes_on')::date
      and (c->>'closes_on')::date >= d::date
      and extract(month from (c->>'closes_on')::date) = (c->>'reference_month')::int) as value
      from generate_series(date '2026-01-01', date '2028-12-01', interval '1 month') d
      cross join generate_series(1,31) closing cross join generate_series(1,31) due
      cross join lateral (select public.finance_credit_cycle(d::date,closing,due,2) c) q`);
    assert.equal(invariants, true);
    console.log('PASS: credit cycles, closing-day inclusion, strictly later due date, year/month rollover, leap February, 29–31 clamp and stable references');
  } finally { await db.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
