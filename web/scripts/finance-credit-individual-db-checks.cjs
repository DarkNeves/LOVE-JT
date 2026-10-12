// Authenticated current-invoice reporting, real PostgreSQL/RLS, no production data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setup, self, partner, load } = require('./finance-credit-check-helpers.cjs');
const { creditReadFixture } = require('./finance-credit-read-fixture.cjs');
async function main() {
 const { db, scalar, identity, card, purchase } = await setup();
 try {
  for (const name of ['202610080003_finance_credit_recurring.sql','202610080004_finance_credit_payments_refunds.sql','202610090001_finance_credit_summary_current_future.sql'])
   await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',name),'utf8'));
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-08'; $$;");
  await identity(self);
  const a=await card(2000000,31,5), b=await card(2000000,31,5);
  const pa=await purchase(a.id,15345,1,'a','2026-10-04'), pb=await purchase(b.id,4208,1,'b','2026-10-04');
  await purchase(a.id,50000,1,'future','2026-11-04');
  const calls=[];
  const client={...creditReadFixture(db,calls),async rpc(name,args) {
   assert.ok(['list_finance_credit_cards','get_finance_credit_summary'].includes(name));
   return {data:await scalar(`select public.${name}($1) value`,[args.p_room_id]),error:null};
  }};
  const model=load('models/financeCreditModel.ts',{'../../utils/supabase':{default:client}});
  const rows=await model.listCards('ROOM');
  assert.equal(rows.find(c=>c.id===a.id).current_invoice_cents,'15345');
  assert.equal(rows.find(c=>c.id===b.id).current_invoice_cents,'4208');
  assert.equal(calls.length,1,'One batch read for both cards; no details per card');
  assert.equal(calls[0].end-calls[0].start+1,200);
  await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values ('ROOM','income','Salário',100000,'2026-10-04')");
  await scalar('select public.pay_finance_credit_invoice($1,$2) value',[pa.invoices[0].id,'pay-a']);
  assert.equal((await model.listCards('ROOM')).find(c=>c.id===a.id).current_invoice_cents,'0');
  await scalar('select public.refund_finance_credit_purchase($1,$2) value',[pb.purchase.id,'refund-b']);
  assert.equal((await model.listCards('ROOM')).find(c=>c.id===b.id).current_invoice_cents,'0');
  // Current-cycle selection must match the applied SQL, including closing-day and short-month clamps.
  for(const [date,closing,due] of [['2026-10-08',8,15],['2026-10-09',8,15],['2026-12-26',25,5],['2026-02-28',31,31],['2028-02-29',31,5]]) {
   await db.exec('reset role');
   await db.exec(`create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '${date}'; $$;`);
   await identity(self);
   const c=await card(2000000,closing,due);
   await purchase(c.id,10001,3,`cycle:${date}`,date);
   const listed=(await model.listCards('ROOM')).find(row=>row.id===c.id);
   const details=await scalar('select public.get_finance_credit_card_details($1,$2) value',[c.id,date]);
   assert.equal(listed.current_invoice_cents,details.current_invoice_cents,`${date}/${closing}/${due}`);
  }
  await identity(partner);
  assert.equal((await model.listCards('ROOM')).length,0,'Partner cannot read the owner\'s card values');
  console.log('PASS: per-card current invoices 153.45/42.08, bounded batch/no N+1, excludes future, payment/refund ledger, SQL cycle equivalence/rollover/leap month and owner-only RLS.');
 } finally { await db.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
