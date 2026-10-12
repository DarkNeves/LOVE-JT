const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setup,self,partner,denied,load}=require('./finance-credit-check-helpers.cjs');
const {creditReadFixture}=require('./finance-credit-read-fixture.cjs');
async function main(){
 const {db,scalar,identity,card,purchase,category}=await setup();
 try{
  for(const name of ['202610080003_finance_credit_recurring.sql','202610080004_finance_credit_payments_refunds.sql','202610090001_finance_credit_summary_current_future.sql','202610120001_finance_shared_payer.sql','202610120002_finance_credit_integrations.sql','202610120003_finance_credit_fixed_confirmation.sql'])await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',name),'utf8'));
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-12'; $$;");await identity(self);
  const own=await card(100000,8,15),current=await purchase(own.id,2200,1,'diag-current','2026-10-08'),next=await purchase(own.id,3000,1,'diag-next','2026-10-09');
  const calls=[],fields={list_finance_credit_invoices:['p_card_id','p_offset'],list_finance_credit_analytics:['p_room_id','p_from','p_to','p_card_id','p_limit','p_offset']};
  const client={...creditReadFixture(db,calls),async rpc(name,args){calls.push({name,args});assert.ok(fields[name],`Diagnostic must not call materializers: ${name}`);try{return {data:await scalar(`select public.${name}(${fields[name].map((_,i)=>'$'+(i+1)).join(',')}) value`,fields[name].map(f=>args[f])),error:null};}catch(error){return {data:null,error};}}};
  const model=load('models/financeCreditModel.ts',{'../../utils/supabase':{default:client}}),query={room_id:'ROOM',from:'2026-10-01',to:'2026-11-01'};
  const before=await scalar("select jsonb_build_object('p',(select jsonb_agg(to_jsonb(p)) from public.finance_credit_purchases p),'i',(select jsonb_agg(to_jsonb(i)) from public.finance_credit_invoices i)) value");
  const thisMonth=await model.diagnosePurchase(current.purchase.id,query,self),nextMonth=await model.diagnosePurchase(next.purchase.id,query,self);
  assert.equal(thisMonth.card_id,own.id);assert.equal(thisMonth.purchase_date,'2026-10-08');assert.equal(thisMonth.closing_day,8);assert.equal(thisMonth.due_day,15);assert.equal(thisMonth.installments[0].invoice_reference,'2026-10');assert.equal(thisMonth.installments[0].included_in_month_read,true);assert.equal(thisMonth.installments[0].amount_cents,2200);assert.equal(thisMonth.installments[0].status,'closed');
  assert.equal(nextMonth.installments[0].invoice_reference,'2026-11');assert.equal(nextMonth.installments[0].competence_date,'2026-11-01');assert.equal(nextMonth.installments[0].included_in_month_read,false);
  assert.equal((await model.diagnosePurchase(next.purchase.id,{...query,from:'2026-11-01',to:'2026-12-01'},self)).installments[0].included_in_month_read,true);
  assert.equal(JSON.stringify(thisMonth).includes('title'),false);assert.equal(JSON.stringify(thisMonth).includes('last4'),false);
  assert.ok(calls.filter(c=>c.name==='list_finance_credit_analytics').every(c=>c.args.p_card_id===null));
  assert.deepEqual(await scalar("select jsonb_build_object('p',(select jsonb_agg(to_jsonb(p)) from public.finance_credit_purchases p),'i',(select jsonb_agg(to_jsonb(i)) from public.finance_credit_invoices i)) value"),before,'Diagnostic is read-only');
  const longPurchase=await purchase(own.id,6000,60,'diag-pagination','2026-10-08',category);const offsetStart=calls.length;
  const longReport=await model.diagnosePurchase(longPurchase.purchase.id,query,self);assert.equal(longReport.installments.length,60);assert.equal(longReport.installments.filter(r=>r.included_in_month_read).length,1);
  assert.ok(calls.slice(offsetStart).some(c=>c.name==='list_finance_credit_invoices'&&c.args.p_offset===50),'All invoice references/statuses survive pagination');
  await identity(partner);await denied(()=>model.diagnosePurchase(current.purchase.id,query,partner),'P0002');await identity(self);await denied(()=>model.diagnosePurchase(current.purchase.id,{...query,room_id:'OTHER'},self),'P0002');
  console.log('PASS: owner-only read-only purchase diagnostic; current/next competence and effective invoice status; batched room-wide monthly inclusion; no sensitive metadata or materialization. Fixture only, no live account accessed.');
 }finally{await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
