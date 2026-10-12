const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setup,self,partner,outsider,denied}=require('./finance-credit-check-helpers.cjs');
async function main(){
 const {db,scalar,identity,card,category}=await setup();
 try{
  const migrate=async name=>{await db.exec('reset role');await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',name),'utf8'));};
  for(const name of ['202610080003_finance_credit_recurring.sql','202610080004_finance_credit_payments_refunds.sql','202610090001_finance_credit_summary_current_future.sql','202610120001_finance_shared_payer.sql','202610120002_finance_credit_integrations.sql','202610120003_finance_credit_fixed_confirmation.sql'])await migrate(name);
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-12'; $$;");await identity(self);const own=await card(120000,2,9);
  const create=(key,title='Academia',day=12)=>scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[own.id,title,category,8990,'2026-10-11',day,key]);
  const legacy=await create('existing'),automatic=await create('keep-automatic','YouTube normal'),cancelled=await create('cancelled','Cancelada');await scalar('select public.cancel_finance_credit_recurring($1) value',[cancelled.rule.id]);
  const tables=['finance_credit_purchases','finance_credit_installments','finance_credit_invoices','finance_credit_allocations','finance_credit_refunds','finance_transactions'];
  const ledger=async()=>{const rows={};for(const table of tables)rows[table]=await scalar(`select coalesce(jsonb_agg(to_jsonb(t) order by id),'[]') value from public.${table} t`);return rows;};
  const before=await ledger(),policies=(await db.query("select tablename,policyname,qual,with_check from pg_policies order by tablename,policyname")).rows;
  await migrate('202610120004_finance_credit_schedule_existing_recurring.sql');await identity(self);assert.deepEqual(await ledger(),before);assert.deepEqual((await db.query("select tablename,policyname,qual,with_check from pg_policies order by tablename,policyname")).rows,policies);
  const schedule=id=>scalar('select public.schedule_finance_credit_recurring($1) value',[id]);
  const [saved,retry]=await Promise.all([schedule(legacy.rule.id),schedule(legacy.rule.id)]);assert.deepEqual(retry,saved);assert.equal(saved.rule.fixed_scope,'personal');assert.equal(saved.occurrence.credit_purchase_id,legacy.result.purchase.id);assert.equal(saved.occurrence.due_at,'2026-10-11','Initial purchase date may differ from recurrence day; preserve it');assert.deepEqual(await ledger(),before);
  const confirmed=await scalar('select public.confirm_finance_credit_tracking($1) value',[saved.occurrence.id]);assert.equal(confirmed.created,false);assert.deepEqual(await ledger(),before);
  const november=(await scalar("select public.list_finance_integrated_scheduled('ROOM','2026-11-01','mine') value")).find(t=>t.credit_recurring_rule_id===legacy.rule.id);assert.equal(november.credit_purchase_id,null);assert.equal(november.due_at,'2026-11-12');
  await db.exec('reset role');assert.equal(await scalar('select public.materialize_finance_credit_recurring_rule($1,$2) value',[legacy.rule.id,'2026-11-12']),0);assert.equal(await scalar('select public.materialize_finance_credit_recurring_rule($1,$2) value',[automatic.rule.id,'2026-11-12']),1);await identity(self);
  await denied(()=>schedule(cancelled.rule.id),'PVC07');await identity(partner);await denied(()=>schedule(legacy.rule.id),'P0002');await identity(outsider);await denied(()=>schedule(legacy.rule.id),'P0002');await identity(self);
  const failed=await create('failed','Rollback tracking');await db.exec('reset role');await db.exec("create function public.test_schedule_failure() returns trigger language plpgsql as $$ begin if new.title='Rollback tracking' then raise exception 'test' using errcode='23514'; end if;return new;end;$$;create trigger test_schedule_failure before insert on public.finance_credit_fixed_tracking for each row execute function public.test_schedule_failure();");await identity(self);const beforeFailed=await ledger();await denied(()=>schedule(failed.rule.id),'23514');assert.deepEqual(await ledger(),beforeFailed);assert.equal(Number(await scalar('select count(*) value from public.finance_credit_fixed_schedules where recurring_rule_id=$1',[failed.rule.id])),0);
  await scalar('select public.refund_finance_credit_purchase($1,$2) value',[legacy.result.purchase.id,'schedule-refund']);const afterRefund=await ledger();await schedule(legacy.rule.id);await scalar('select public.confirm_finance_credit_tracking($1) value',[saved.occurrence.id]);assert.deepEqual(await ledger(),afterRefund);
  console.log('PASS: explicit existing-rule adoption; immutable ledger/RLS; initial date preserved; idempotent linkage/confirmation; next month pending; ordinary recurrence unchanged; ownership/cancelled checks; rollback and refunded history.');
 }finally{await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
