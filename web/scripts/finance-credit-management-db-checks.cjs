const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setup, denied, self, partner, outsider } = require('./finance-credit-check-helpers.cjs');
async function main() {
  const { db, scalar, identity, card, purchase } = await setup(false);
  try {
    await identity(self);
    const originalCard = await card();
    const historical = await purchase(originalCard.id, 10001, 3, 'historical', '2026-10-07');
    const frozen = structuredClone(historical);
    await db.exec('reset role');
    await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations/202610080002_finance_credit_card_management.sql'),'utf8'));
    await identity(self);
    const edit = (id, closing = 25, due = 5, limit = 200000) => scalar(
      'select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) as value', [id,'Atualizado','picpay','#FFFFFF','5678','Visa',limit,closing,due]);
    const details = (id,date='2026-10-20') => scalar('select public.get_finance_credit_card_details($1,$2) as value',[id,date]);
    const summary = () => scalar("select public.get_finance_credit_summary('ROOM') as value");
    const historicRows = async () => ({
      purchases:(await db.query('select * from public.finance_credit_purchases where id=$1',[historical.purchase.id])).rows,
      invoices:(await db.query('select * from public.finance_credit_invoices where id=any($1) order by closes_on',[historical.invoices.map(i=>i.id)])).rows,
      installments:(await db.query('select * from public.finance_credit_installments where purchase_id=$1 order by installment_number',[historical.purchase.id])).rows,
    });
    const beforeEdit = await historicRows();
    const edited = await edit(originalCard.id);
    assert.equal(edited.name,'Atualizado'); assert.equal(edited.last4,'5678'); assert.equal(edited.has_history,true);
    const next = await purchase(originalCard.id,300,3,'after-edit','2026-10-20');
    assert.equal(next.invoices[0].closes_on,'2026-10-25'); assert.equal(next.invoices[0].due_on,'2026-11-05');
    assert.notEqual(next.invoices[0].id,historical.invoices[0].id);
    assert.deepEqual(next.invoices.map(i=>i.reference_month),[10,11,12]);
    assert.deepEqual(await historicRows(),beforeEdit,'Pre-migration invoices, purchases and future installments remain unchanged');
    const retry = await purchase(originalCard.id,10001,3,'historical','2026-10-07');
    assert.deepEqual(retry.purchase,frozen.purchase); assert.deepEqual(retry.invoices,frozen.invoices); assert.deepEqual(retry.installments,frozen.installments);
    await edit(originalCard.id,25,15);
    const changedDue = await purchase(originalCard.id,100,1,'changed-due','2026-10-20');
    assert.equal(changedDue.invoices[0].closes_on,'2026-10-25'); assert.equal(changedDue.invoices[0].due_on,'2026-11-15');
    assert.notEqual(changedDue.invoices[0].id,next.invoices[0].id,'Due date is part of the actual cycle identity');
    assert.equal((await details(originalCard.id)).current_invoice_cents,'100');
    assert.equal((await details(originalCard.id)).card.limit.used_limit_cents,'10401');
    assert.equal((await summary()).total_outstanding_cents,'10401');
    const repeated = await purchase(originalCard.id,99,1,'same-cycle','2026-10-21');
    assert.equal(repeated.invoices[0].id,changedDue.invoices[0].id,'Same dates reuse the exact cycle');
    await denied(()=>edit(originalCard.id,25,15,1),'PVC05');
    assert.deepEqual(await historicRows(),beforeEdit);
    // Configured day changes, short months and year rollover with pre-existing future installments.
    for (const [from,to,date,closingDate] of [[31,15,'2026-10-12','2026-10-15'],[15,31,'2026-10-20','2026-10-31'],
      [31,15,'2026-02-12','2026-02-15'],[15,31,'2026-02-20','2026-02-28'],[15,31,'2028-02-20','2028-02-29'],
      [8,25,'2026-12-20','2026-12-25']]) {
      const c = await card(200000,from,5);
      const old = await purchase(c.id,300,3,`before-${c.id}`,date.slice(0,8)+'01');
      await edit(c.id,to,10);
      const fresh = await purchase(c.id,300,3,`after-${c.id}`,date);
      assert.equal(fresh.invoices[0].closes_on,closingDate);
      const oldAgain = await purchase(c.id,300,3,`before-${c.id}`,date.slice(0,8)+'01');
      assert.deepEqual(oldAgain.purchase,old.purchase); assert.deepEqual(oldAgain.invoices,old.invoices); assert.deepEqual(oldAgain.installments,old.installments);
      assert.ok(fresh.invoices.every(i=>i.due_on>i.closes_on));
    }
    const restore = await edit(originalCard.id,8,15);
    assert.equal(restore.closing_day,8);
    const sameHistoricalDates = await purchase(originalCard.id,1,1,'restore','2026-10-07');
    assert.equal(sameHistoricalDates.invoices[0].id,historical.invoices[0].id,'Returning to the identical real cycle safely reuses it');
    assert.deepEqual(await historicRows(),beforeEdit);
    await denied(()=>scalar('select public.delete_finance_credit_card($1) as value',[originalCard.id]),'PVC06');
    const debtBeforeArchive = (await summary()).total_outstanding_cents;
    const countBeforeArchive = (await summary()).active_count;
    const archived = await scalar('select public.archive_finance_credit_card($1) as value',[originalCard.id]);
    assert.equal(archived.is_active,false);
    assert.equal((await summary()).total_outstanding_cents,debtBeforeArchive,'Archiving preserves unpaid debt in summary');
    assert.equal((await summary()).active_count,countBeforeArchive-1);
    await denied(()=>purchase(originalCard.id,1,1,'archived'),'PVC03');
    const disposable = await card(); assert.equal(disposable.has_history,false);
    await scalar('select public.delete_finance_credit_card($1) as value',[disposable.id]);
    await denied(()=>details(disposable.id),'P0002');
    await identity(partner);
    await denied(()=>edit(originalCard.id),'P0002'); await denied(()=>details(originalCard.id),'P0002');
    await denied(()=>scalar('select public.archive_finance_credit_card($1) as value',[originalCard.id]),'P0002');
    await denied(()=>scalar('select public.delete_finance_credit_card($1) as value',[originalCard.id]),'P0002');
    assert.equal((await summary()).active_count,0); assert.equal((await summary()).total_outstanding_cents,'0');
    await identity(outsider); await denied(()=>summary(),'42501');
    await identity(''); await denied(()=>details(originalCard.id),'42501'); await denied(()=>edit(originalCard.id),'42501');
    console.log('PASS: complementary migration preserves preexisting history; 08→25, due changes, 31↔15, February/leap years, year rollover, future installments, real cycle reuse, private editing/archive/delete and summary/detail totals');
  } finally { await db.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
