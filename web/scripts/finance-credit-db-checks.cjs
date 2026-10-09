const assert = require('node:assert/strict');
const { setup, denied, self, partner, outsider } = require('./finance-credit-check-helpers.cjs');
async function main() {
  const { db, scalar, identity, card, purchase, category } = await setup();
  try {
    const tables = ['cards', 'invoices', 'purchases', 'installments'].map(s => `finance_credit_${s}`);
    const rls = await db.query("select relname, relrowsecurity from pg_class where relname = any($1)", [tables]);
    assert.equal(rls.rows.length, 4); assert.ok(rls.rows.every(r => r.relrowsecurity));
    const indexes = await db.query("select indexdef from pg_indexes where tablename = any($1)", [tables]);
    for (const fields of ['owner_user_id, room_id, is_active', 'room_id', 'owner_user_id, status, due_on',
      'card_id, closes_on, due_on', 'card_id, reference_year, reference_month', 'owner_user_id, idempotency_key', 'card_id, purchase_date',
      'category_id', 'purchase_id, installment_number', 'invoice_id', 'competence_date']) {
      assert.ok(indexes.rows.some(r => r.indexdef.includes(`(${fields}`)), `Missing index: ${fields}`);
    }
    await identity(self);
    const own = await card(), result = await purchase(own.id);
    assert.equal(own.owner_user_id, self);
    for (const table of tables) assert.ok(Number(await scalar(`select count(*) as value from public.${table}`)) > 0);
    await denied(() => db.query('insert into public.finance_credit_cards(room_id,owner_user_id,name,issuer_code,credit_limit_cents,closing_day,due_day) values ($1,$2,$3,$4,1,1,1)', ['ROOM',partner,'spoof','test']), '42501');
    await denied(() => card(1, 1, 1, 'OTHER'), '42501');
    await denied(() => card(1, 1, 1, 'missing'), '42501');
    for (const args of [[0], [-1], [1, 0], [1, 32], [1, 8, 0]]) await denied(() => card(...args), '23514');
    for (const [field, value] of [['last4','123'], ['last4','abcd'], ['color_hex','red'], ['name',''], ['issuer_code','']]) {
      await denied(() => db.query(`insert into public.finance_credit_cards(room_id,name,issuer_code,credit_limit_cents,closing_day,due_day,${['name','issuer_code'].includes(field) ? 'brand' : field})
        values ('ROOM',$1,$2,1,1,1,$3)`, [field === 'name' ? value : 'Test', field === 'issuer_code' ? value : 'test', ['name','issuer_code'].includes(field) ? null : value]), '23514');
    }
    await denied(() => db.query('delete from public.finance_credit_cards where id=$1', [own.id]), '23001');
    await db.query('update public.finance_credit_cards set is_active=false where id=$1', [own.id]);
    await denied(() => purchase(own.id, 1, 1, 'archived'), 'PVC03');
    assert.equal((await purchase(own.id)).purchase.id, result.purchase.id, 'Archive still permits exact retries');
    await denied(() => db.query('update public.finance_credit_cards set credit_limit_cents=1 where id=$1', [own.id]), '42501');
    for (const table of tables.slice(1)) {
      await denied(() => db.exec(`delete from public.${table}`), '42501');
      await denied(() => db.exec(`update public.${table} set id=gen_random_uuid()`), '42501');
      await denied(() => db.exec(`insert into public.${table} default values`), '42501');
    }
    await identity(partner);
    for (const table of tables) assert.equal(Number(await scalar(`select count(*) as value from public.${table}`)), 0, `Partner cannot read ${table}`);
    assert.deepEqual(await scalar("select public.list_finance_credit_cards('ROOM') as value"), []);
    await denied(() => purchase(own.id, 1, 1, 'steal'), 'P0002');
    assert.equal((await db.query('update public.finance_credit_cards set is_active=true where id=$1 returning id', [own.id])).rows.length, 0);
    assert.equal((await db.query('delete from public.finance_credit_cards where id=$1 returning id', [own.id])).rows.length, 0);
    const theirs = await card(); await purchase(theirs.id); // Same key belongs independently to each user.
    await identity(outsider); await denied(() => purchase(own.id), 'P0002'); await denied(() => card(), '42501');
    await identity(''); await denied(() => purchase(own.id), '42501'); await denied(() => card(), '42501');
    await db.exec('reset role');
    // Composite FKs enforce owner and cross-card invoice/purchase consistency even for privileged writes.
    await denied(() => db.query("insert into public.finance_credit_invoices(card_id,owner_user_id,reference_year,reference_month,closes_on,due_on) values ($1,$2,2027,1,'2027-01-08','2027-01-15')", [own.id,partner]), '23503');
    await denied(() => db.query("insert into public.finance_credit_purchases(card_id,owner_user_id,title,category_id,total_amount_cents,purchase_date,installment_count,idempotency_key) values ($1,$2,'Test',$3,1,'2026-10-08',1,'spoof')", [own.id,partner,category]), '23503');
    await denied(() => db.query("insert into public.finance_credit_invoices(card_id,owner_user_id,reference_year,reference_month,closes_on,due_on) values ($1,$2,2026,10,'2026-10-08','2026-10-15')", [own.id,self]), '23505');
    await denied(() => db.query("insert into public.finance_credit_installments(purchase_id,invoice_id,card_id,installment_number,amount_cents,competence_date) values ($1,$2,$3,99,1,'2026-10-01')", [result.purchase.id,result.invoices[0].id,theirs.id]), '23503');
    await denied(() => db.query('update public.finance_credit_invoices set reference_month=0 where id=$1', [result.invoices[0].id]), '23514');
    await denied(() => db.query("update public.finance_credit_invoices set status='overdue' where id=$1", [result.invoices[0].id]), '23514');
    await denied(() => db.query('update public.finance_credit_invoices set due_on=closes_on where id=$1', [result.invoices[0].id]), '23514');
    await denied(() => db.query('update public.finance_credit_installments set amount_cents=0 where id=$1', [result.installments[0].id]), '23514');
    await denied(() => db.query('update public.finance_credit_installments set installment_number=0 where id=$1', [result.installments[0].id]), '23514');
    await denied(() => db.query('update public.finance_credit_installments set installment_number=1 where id=$1', [result.installments[1].id]), '23505');
    // A card without history can be removed by its owner.
    await identity(self); const unused = await card();
    assert.equal((await db.query('delete from public.finance_credit_cards where id=$1 returning id', [unused.id])).rows.length,1);
    await db.exec('reset role');
    await denied(() => db.query('update public.finance_categories set type=$1 where id=$2', ['income',category]), '23514');
    await db.exec('set role anon');
    await denied(() => db.exec('select * from public.finance_credit_cards'), '42501');
    await denied(() => scalar("select public.list_finance_credit_cards('ROOM') as value"), '42501');
    console.log('PASS: migration executes, four tables, constraints, indexes, private RLS, owner FKs, archival, protected history and RPC-only debt writes');
  } finally { await db.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
