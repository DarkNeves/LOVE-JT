// Diagnose the already-applied model without editing it or any production database.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setup,self,denied}=require('./finance-credit-check-helpers.cjs');
async function main(){
 const {db,scalar,identity,card,category}=await setup();
 try{
  for(const name of ['202610080003_finance_credit_recurring.sql','202610080004_finance_credit_payments_refunds.sql','202610090001_finance_credit_summary_current_future.sql','202610120001_finance_shared_payer.sql','202610120002_finance_credit_integrations.sql'])
   await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',name),'utf8'));
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-12'; $$;");
  assert.equal(await scalar("select is_nullable value from information_schema.columns where table_schema='public' and table_name='finance_credit_fixed_tracking' and column_name='purchase_id'"),'NO');
  await identity(self);const c=await card(100000,31,5);
  const saved=await scalar('select public.create_finance_credit_fixed($1,$2,$3,$4,$5,$6,$7,$8,$9) value',['ROOM','personal',c.id,'Academia',category,8990,'2026-10-10',10,'fixed-diagnostic']);
  assert.equal(Number(await scalar('select count(*) value from public.finance_credit_purchases')),1,'Current createFixed creates the first purchase immediately');
  const tracking=await scalar('select to_jsonb(t) value from public.finance_credit_fixed_tracking t where recurring_rule_id=$1',[saved.rule.id]);
  assert.equal(tracking.tracking_status,'pending');assert.equal(tracking.purchase_id,saved.result.purchase.id);
  await db.exec('reset role');
  await denied(()=>db.query("insert into public.finance_credit_fixed_tracking(recurring_rule_id,purchase_id,recurring_month,room_id,owner_user_id,scope,title,category_id,amount_cents,due_day,due_at) values($1,null,'2026-11-01','ROOM',$2,'personal','Academia',$3,8990,10,'2026-11-10')",[saved.rule.id,self,category]),'23502');
  await identity(self);const before=await scalar('select jsonb_agg(to_jsonb(p) order by id) value from public.finance_credit_purchases p');
  await scalar('select public.confirm_finance_credit_tracking($1) value',[tracking.id]);
  assert.deepEqual(await scalar('select jsonb_agg(to_jsonb(p) order by id) value from public.finance_credit_purchases p'),before,'Current confirmation only updates tracking');
  await db.exec('reset role');await scalar('select public.materialize_finance_credit_recurring_rule($1,$2) value',[saved.rule.id,'2026-11-10']);await identity(self);
  assert.equal(Number(await scalar('select count(*) value from public.finance_credit_purchases')),2,'Integrated recurrence still auto-materializes the next source month');
  assert.equal(await scalar("select tracking_status value from public.finance_credit_fixed_tracking where recurring_rule_id=$1 and recurring_month='2026-11-01'",[saved.rule.id]),'pending');
  console.log('DIAGNÓSTICO confirmado: purchase_id NOT NULL bloqueia pendente sem compra; createFixed compra imediatamente; confirmação apenas tracking; materializador compra o próximo mês automaticamente. O novo fluxo exige alteração complementar autorizada. Nenhuma migration criada/alterada.');
 }finally{await db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
