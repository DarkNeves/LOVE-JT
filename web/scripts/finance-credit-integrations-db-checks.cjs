// Offline PostgreSQL: atomicity, authoritative ledgers, ownership and historical snapshots.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setup,self,partner,outsider,denied,load}=require('./finance-credit-check-helpers.cjs');
async function main(){
 const {db,scalar,identity,card,purchase,category}=await setup();
 try{
  for(const name of ['202610080003_finance_credit_recurring.sql','202610080004_finance_credit_payments_refunds.sql','202610090001_finance_credit_summary_current_future.sql','202610120001_finance_shared_payer.sql'])
   await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',name),'utf8'));
  await identity(self);
  const legacy=await scalar("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values('ROOM','income','Histórico',100000,'2026-10-04') returning to_jsonb(finance_transactions) value");
  const policySql="select tablename,policyname,qual,with_check,cmd from pg_policies where schemaname='public' and tablename not in ('finance_shared_credit_movements','finance_credit_fixed_schedules','finance_credit_fixed_tracking') order by tablename,policyname";
  const policies=(await db.query(policySql)).rows;
  await db.exec('reset role');await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations/202610120002_finance_credit_integrations.sql'),'utf8'));
  await identity(self);
  assert.deepEqual(await scalar("select to_jsonb(t)-'credit_purchase_id' value from public.finance_transactions t where id=$1",[legacy.id]),legacy);
  assert.deepEqual((await db.query(policySql)).rows,policies,'Existing RLS unchanged');
  for(const table of ['finance_shared_credit_movements','finance_credit_fixed_schedules','finance_credit_fixed_tracking'])
   for(const privilege of ['INSERT','UPDATE','DELETE'])assert.equal(await scalar('select has_table_privilege(current_user,$1,$2) value',['public.'+table,privilege]),false);
  for(const fn of ['finance_shared_credit_bridge(uuid,text)','sync_finance_shared_credit(uuid)','sync_finance_credit_fixed(uuid)','finance_credit_tracking_json(uuid)'])
   assert.equal(await scalar('select has_function_privilege(current_user,$1,$2) value',['public.'+fn,'EXECUTE']),false);
  await db.exec('reset role');
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-12'; $$;");
  await identity(partner);const secret=await card(200000,31,5);
  await identity(self);const own=await card(200000,31,5);
  await db.exec('reset role');const privateCategory=await scalar("insert into public.finance_categories(code,name,type,room_id,owner_user_id,scope) values('private-integration','Segredo','expense','ROOM',$1,'personal') returning id value",[self]);await identity(self);
  const shared=(key='shared',id=own.id,room='ROOM',payer=self,cat=category,cents=20000)=>scalar(
   'select public.create_finance_shared_credit_purchase($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[room,payer,id,'Mercado',cat,cents,'2026-10-08',2,key]);
  const [saved,retry]=await Promise.all([shared(),shared()]);assert.deepEqual(retry,saved);
  assert.equal(saved.transaction.owner_user_id,self);assert.equal(saved.transaction.payer_user_id,self);
  assert.equal(saved.transaction.payment_method,'credit_card');assert.equal(saved.transaction.scope,'couple');
  assert.equal(saved.transaction.credit_purchase_id,saved.result.purchase.id);
  assert.equal(saved.result.installments[0].competence_date,'2026-10-01');
  assert.equal(saved.result.installments[1].competence_date,'2026-11-01');assert.equal(saved.result.limit.used_limit_cents,'20000');
  await denied(()=>shared('foreign',secret.id),'P0002');await denied(()=>shared('payer',own.id,'ROOM',partner),'42501');
  await denied(()=>shared('private-category',own.id,'ROOM',self,privateCategory),'23514');
  await denied(()=>shared('room',own.id,'OTHER'),'42501');await denied(()=>shared('shared',own.id,'ROOM',self,category,20100),'PVC02');
  await purchase(own.id,100,1,'personal','2026-10-08');await denied(()=>shared('personal'),'PVC02');
  const count=table=>scalar(`select count(*) value from public.${table}`);
  const before=[await count('finance_transactions'),await count('finance_credit_purchases'),await count('finance_credit_installments')];
  await denied(()=>shared('limit',own.id,'ROOM',self,category,999999),'PVC01');
  assert.deepEqual([await count('finance_transactions'),await count('finance_credit_purchases'),await count('finance_credit_installments')],before);
  // A downstream bridge failure must also roll back a purchase already created by the reused RPC.
  await db.exec('reset role');await db.exec(`create function public.test_bridge_failure() returns trigger language plpgsql as $$ begin
   if new.title='Rollback' then raise exception 'test downstream failure' using errcode='23514'; end if;return new;end;$$;
   create trigger test_bridge_failure before insert on public.finance_transactions for each row execute function public.test_bridge_failure();`);
  await identity(self);await denied(()=>scalar('select public.create_finance_shared_credit_purchase($1,$2,$3,$4,$5,$6,$7,$8,$9) value',
   ['ROOM',self,own.id,'Rollback',category,500,'2026-10-08',1,'rollback']),'23514');
  assert.deepEqual([await count('finance_transactions'),await count('finance_credit_purchases'),await count('finance_credit_installments')],before);
  await denied(()=>db.query('update public.finance_transactions set amount_cents=1 where id=$1',[saved.transaction.id]),'42501');
  await denied(()=>scalar('select public.delete_finance_transaction($1) value',[saved.transaction.id]),'42501');
  await denied(()=>db.query('update public.finance_transactions set credit_purchase_id=null where id=$1',[saved.transaction.id]),'42501');
  const read=(from='2026-10-01',to='2026-11-01',limit=200,offset=0)=>scalar('select public.list_finance_shared_credit($1,$2,$3,$4,$5) value',['ROOM',from,to,limit,offset]);
  const ownerPage=await read();assert.equal(ownerPage.installments.length,1);assert.equal(ownerPage.installments[0].card_id,own.id);
  const raw=await scalar("select public.list_finance_transactions('ROOM','couple','2026-10-01','2026-11-01',200,0) value");assert.equal(raw.transactions.length,1);
  await identity(partner);const theirPage=await read();assert.equal(theirPage.installments[0].card_id,null);
  assert.equal(Number(await count('finance_credit_purchases')),0);assert.equal(Number(await count('finance_credit_cards')),1,'Only their own card visible');
  await denied(()=>db.query("insert into public.finance_shared_credit_movements(source_event_id) values('forged')"),'42501');
  await identity(outsider);await denied(()=>read(),'42501');assert.equal(Number(await count('finance_shared_credit_movements')),0);
  await identity(self);
  const materialize=async(id,date)=>{await db.exec('reset role');const n=await scalar('select public.materialize_finance_credit_recurring_rule($1,$2) value',[id,date]);await identity(self);return n;};
  const fixed=(key='fixed',scope='personal')=>scalar('select public.create_finance_credit_fixed($1,$2,$3,$4,$5,$6,$7,$8,$9) value',
   ['ROOM',scope,own.id,'Academia',category,8990,'2026-10-08',10,key]);
  const [first,fixedRetry]=await Promise.all([fixed(),fixed()]);assert.equal(first.transaction,null);assert.deepEqual(fixedRetry,first);
  await denied(()=>fixed('fixed','couple'),'PVC02');
  const list=(month='2026-10-01',view='mine')=>scalar('select public.list_finance_integrated_scheduled($1,$2,$3) value',['ROOM',month,view]);
  const tracking=(await list()).find(t=>t.credit_recurring_rule_id===first.rule.id);
  assert.equal(tracking.credit_purchase_id,first.result.purchase.id);assert.equal(tracking.tracking_status,'pending');
  const financialTables=['finance_credit_purchases','finance_credit_installments','finance_credit_invoices','finance_transactions','finance_credit_allocations'];
  const financialBefore=await Promise.all(financialTables.map(count));
  const confirm=()=>scalar('select public.confirm_finance_credit_tracking($1) value',[tracking.id]);
  const confirmed=await confirm();assert.equal(confirmed.tracking_status,'confirmed');assert.equal(confirmed.transaction_id,null);assert.equal(confirmed.paid_at,null);
  assert.deepEqual(await confirm(),confirmed);assert.deepEqual(await Promise.all(financialTables.map(count)),financialBefore);
  await identity(partner);assert.equal((await list()).length,0);await denied(()=>confirm(),'P0002');
  await identity(self);
  await scalar('select public.edit_finance_credit_recurring($1,$2,$3,$4,$5) value',[first.rule.id,'Academia nova',category,9990,31]);
  assert.deepEqual((await list()).find(t=>t.id===tracking.id),{...confirmed,definition:(await list()).find(t=>t.id===tracking.id).definition},'Historical charge and tracking stay unchanged');
  await materialize(first.rule.id,'2026-11-30');
  const november=(await list('2026-11-01')).find(t=>t.credit_recurring_rule_id===first.rule.id);
  assert.equal(november.title,'Academia nova');assert.equal(november.amount_cents,9990);assert.equal(november.due_at,'2026-11-30');
  await denied(()=>scalar('select public.confirm_finance_credit_tracking($1) value',[november.id]),'23514');
  await materialize(first.rule.id,'2026-11-30');
  assert.equal((await list('2026-11-01')).filter(t=>t.credit_recurring_rule_id===first.rule.id).length,1);
  await scalar('select public.cancel_finance_credit_recurring($1) value',[first.rule.id]);
  assert.equal(await materialize(first.rule.id,'2027-01-31'),0);
  assert.equal((await list()).find(t=>t.id===tracking.id).tracking_status,'confirmed');assert.equal((await list('2026-11-01')).find(t=>t.id===november.id).amount_cents,9990);
  const coupled=await fixed('coupled','couple');assert.equal(coupled.transaction.credit_purchase_id,coupled.result.purchase.id);
  await denied(()=>scalar('select public.create_finance_credit_fixed($1,$2,$3,$4,$5,$6,$7,$8,$9) value',
   ['ROOM','couple',own.id,'Privado',privateCategory,100,'2026-10-08',8,'private-fixed']),'23514');
  await denied(()=>scalar('select public.edit_finance_credit_recurring($1,$2,$3,$4,$5) value',
   [coupled.rule.id,'Privado',privateCategory,100,8]),'23514');
  await identity(partner);const publicTracking=(await list('2026-10-01','couple'))[0];
  assert.equal(publicTracking.card_name,null);assert.equal(publicTracking.definition,null);assert.equal(Number(await count('finance_credit_fixed_schedules')),0);
  assert.equal((await read()).installments.length,2);await identity(self);
  const recognizedBefore=(await read()).installments.filter(t=>t.id===saved.result.purchase.id);
  const paid=await scalar('select public.pay_finance_credit_invoice($1,$2) value',[saved.result.invoices[0].id,'pay-integrated']);
  assert.equal(paid.transaction.source,'credit_invoice_payment');
  assert.deepEqual((await read()).installments.filter(t=>t.id===saved.result.purchase.id),recognizedBefore,'Paying an invoice does not recognize another analytical expense');
  const refund=await scalar('select public.refund_finance_credit_purchase($1,$2) value',[saved.result.purchase.id,'refund-shared']);
  const refundMonth=refund.refund.refunded_at.slice(0,7)+'-01';
  const all=await read('2026-10-01','2027-01-01');assert.equal(all.installments.filter(t=>t.adjustment).length,2);
  for(const row of all.installments.filter(t=>t.adjustment))assert.ok(row.competence_date>=refundMonth);
  const domain=load('domain/finance.ts');const parser=load('domain/financeCredit.ts',{'./finance':domain});
  assert.throws(()=>parser.parseSharedCreditPurchase({owner_user_id:partner}));assert.throws(()=>parser.parseCreditFixed({scope:'bad'}));
  console.log('PASS: new migration, shared ownership/link/limit/cycle, retry/conflict/rollback, RLS/private metadata, one source per installment/refund, fixed linkage/unique month/tracking only, future edits/cancel preserve historical purchases/invoices/tracking.');
 }finally{await db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
