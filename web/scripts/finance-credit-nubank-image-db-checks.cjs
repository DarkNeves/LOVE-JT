// Exact values/dates visible in the user's screenshot, using an isolated account.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setup,self}=require('./finance-credit-check-helpers.cjs');
async function main(){
 const {db,scalar,identity,card,purchase,category}=await setup();
 try{
  for(const name of ['202610080003_finance_credit_recurring.sql','202610080004_finance_credit_payments_refunds.sql','202610090001_finance_credit_summary_current_future.sql','202610120001_finance_shared_payer.sql','202610120002_finance_credit_integrations.sql','202610120003_finance_credit_fixed_confirmation.sql','202610120004_finance_credit_schedule_existing_recurring.sql','202610120005_finance_nubank_purchase_month.sql'])await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',name),'utf8'));
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-12'; $$;");await identity(self);
  const nubank=await card(120000,2,9),saved=[];
  await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[nubank.id,'Nubank','nubank','#820AD1','1234',null,120000,2,9]);
  const refunded=await purchase(nubank.id,15345,1,'image-refunded','2026-10-09',category,'Fatura atual');await scalar('select public.refund_finance_credit_purchase($1,$2) value',[refunded.purchase.id,'image-refund']);
  for(const [title,cents,date] of [['Meta - MilkShake',4800,'2026-10-11'],['Academia - Total Pass',8990,'2026-10-12'],['You Tube Premium',1690,'2026-10-11'],['Supermercado',1532,'2026-10-09'],['Supermercado',888,'2026-10-08']])saved.push(await purchase(nubank.id,cents,1,'image-'+saved.length,date,category,title));
  const cards=await scalar("select public.list_finance_credit_cards('ROOM') value");assert.equal(cards[0].limit.used_limit_cents,'17900');assert.equal(cards[0].limit.available_limit_cents,'102100');
  for(const result of saved){assert.equal(result.installments[0].competence_date,'2026-11-01');assert.equal(result.invoices[0].closes_on,'2026-11-02');assert.equal(result.invoices[0].due_on,'2026-11-09');}
  const read=month=>scalar('select public.list_finance_credit_analytics($1,$2,$3,$4,$5,$6) value',['ROOM',month==='10'?'2026-10-01':'2026-11-01',month==='10'?'2026-11-01':'2026-12-01',null,200,0]);
  assert.equal((await read('10')).installments.reduce((sum,r)=>sum+BigInt(r.amount_cents),0n),17900n);assert.equal((await read('11')).installments.length,0);
  const common=await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[nubank.id,'Recorrência comum',category,100,'2026-10-12',12,'image-ordinary']);
  assert.equal((await scalar("select public.list_finance_integrated_scheduled('ROOM','2026-10-01','mine') value")).some(t=>t.credit_recurring_rule_id===common.rule.id),false,'An ordinary automatic recurrence is not yet an integrated fixed schedule');
  console.log('PASS: screenshot Nubank R$179 reported in October, refunded153.45 net zero, invoice closing Nov02/due Nov09 preserved, not duplicated in November; ordinary recurrence still requires an explicit fixed-schedule link.');
 }finally{await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
