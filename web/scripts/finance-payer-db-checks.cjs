// New migration against offline PostgreSQL/RLS, including the existing cash/card rules.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {setup,self,partner,outsider,denied,load}=require('./finance-credit-check-helpers.cjs');
const migration='202610120001_finance_shared_payer.sql';
async function main(){
 const {db,scalar,identity,card,purchase}=await setup();
 try{
  for(const file of ['202610080003_finance_credit_recurring.sql','202610080004_finance_credit_payments_refunds.sql','202610090001_finance_credit_summary_current_future.sql'])
   await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',file),'utf8'));
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-08'; $$;");
  await identity(self);
  const legacy=await scalar("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,occurred_at) values('ROOM','expense','couple','Legado',2000,'2026-10-04') returning id value");
  const before=await scalar('select to_jsonb(t) value from public.finance_transactions t where id=$1',[legacy]);
  const policies=await db.query("select policyname,qual,with_check,cmd from pg_policies where schemaname='public' order by tablename,policyname");
  await db.exec('reset role');await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',migration),'utf8'));await identity(self);
  assert.deepEqual(await scalar("select to_jsonb(t)-'payer_user_id'-'payment_method' value from public.finance_transactions t where id=$1",[legacy]),before,'No history or timestamps rewritten');
  assert.equal(await scalar('select payer_user_id value from public.finance_transactions where id=$1',[legacy]),null);
  assert.deepEqual((await db.query("select policyname,qual,with_check,cmd from pg_policies where schemaname='public' order by tablename,policyname")).rows,policies.rows,'RLS policies unchanged');
  const create=(payer,method='cash',extra={})=>scalar('insert into public.finance_transactions(room_id,type,scope,title,amount_cents,occurred_at,payer_user_id,payment_method) values($1,$2,$3,$4,$5,$6,$7,$8) returning to_jsonb(finance_transactions) value',
   ['ROOM',extra.type??'expense',extra.scope??'couple','Gasto compartilhado',extra.amount??20000,'2026-10-04',payer,method]);
  await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values('ROOM','income','Salário',100000,'2026-10-04')");
  await identity(partner);await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values('ROOM','income','Salário',200000,'2026-10-04')");
  const privateCard=await card(200000,31,5);const privatePurchase=await purchase(privateCard.id,11000,1,'private','2026-10-04');
  await identity(self);
  const paidPartner=await create(partner), paidSelf=await create(self,'cash',{amount:5000}), generic=await create(partner,'credit_card',{amount:30000});
  assert.equal(paidPartner.owner_user_id,self);assert.equal(paidPartner.payer_user_id,partner);assert.equal(generic.payment_method,'credit_card');
  await denied(()=>create(outsider),'23514');await denied(()=>create(partner,'bogus'),'23514');
  await denied(()=>create(partner,'cash',{scope:'personal'}),'23514');await denied(()=>create(partner,'cash',{type:'income'}),'23514');
  await denied(()=>create(null,'credit_card'),'23514');
  const list=view=>scalar('select public.list_finance_transactions($1,$2,$3,$4,$5,$6) value',['ROOM',view,'2026-10-01','2026-11-01',200,0]);
  assert.equal((await list('couple')).transactions.length,4);
  const mine=await list('mine');assert.ok(mine.transactions.some(t=>t.id===paidSelf.id));assert.ok(!mine.transactions.some(t=>t.id===paidPartner.id));
  assert.equal((await scalar("select public.get_finance_credit_summary('ROOM') value")).available_cash_cents,'93000');
  assert.equal((await db.query('select id from public.finance_credit_cards')).rows.length,0,'No partner card metadata exposed');
  await denied(()=>scalar('select public.get_finance_credit_card_details($1,$2) value',[privateCard.id,'2026-10-08']),'P0002');
  const ownerBefore=paidPartner.owner_user_id;
  await denied(()=>db.query('update public.finance_transactions set owner_user_id=$2 where id=$1',[paidPartner.id,partner]),'42501');
  await scalar('update public.finance_transactions set payer_user_id=$2,payment_method=$3 where id=$1 returning id value',[paidPartner.id,self,'cash']);
  assert.equal(await scalar('select owner_user_id value from public.finance_transactions where id=$1',[paidPartner.id]),ownerBefore);
  assert.equal((await scalar("select public.get_finance_credit_summary('ROOM') value")).available_cash_cents,'73000');
  await scalar('update public.finance_transactions set payer_user_id=$2 where id=$1 returning id value',[paidPartner.id,partner]);
  await identity(partner);
  const theirs=await list('mine');assert.ok(theirs.transactions.some(t=>t.id===paidPartner.id));assert.ok(theirs.transactions.some(t=>t.id===generic.id));
  assert.equal((await scalar("select public.get_finance_credit_summary('ROOM') value")).available_cash_cents,'180000','Generic credit does not debit cash');
  assert.equal((await db.query('update public.finance_transactions set title=$2 where id=$1 returning id',[paidPartner.id,'FORGED'])).rows.length,0,'Payer cannot edit creator-owned row');
  await denied(()=>scalar('select public.delete_finance_transaction($1) value',[paidPartner.id]),'P0002');
  await denied(()=>scalar("select public.move_finance_savings('ROOM','2026-10-01','deposit',180001,'abababab-abab-4bab-8bab-abababababab') value"),'PVS01');
  await scalar("select public.move_finance_savings('ROOM','2026-10-01','deposit',170000,'abababab-abab-4bab-8bab-abababababab') value");
  await denied(()=>scalar('select public.pay_finance_credit_invoice($1,$2) value',[privatePurchase.invoices[0].id,'too-much']),'PVC08');
  await scalar("select public.move_finance_savings('ROOM','2026-10-01','withdrawal',10000,'acacacac-acac-4cac-8cac-acacacacacac') value");
  const paidInvoice=await scalar('select public.pay_finance_credit_invoice($1,$2) value',[privatePurchase.invoices[0].id,'now-enough']);
  assert.equal(paidInvoice.transaction.payer_user_id,null);assert.equal(paidInvoice.transaction.payment_method,null);
  assert.equal(paidInvoice.available_cash_cents,'9000','Invoice payment keeps its private cash ledger semantics');
  await denied(()=>db.query('update public.finance_transactions set payer_user_id=$2,payment_method=$3 where id=$1',[paidInvoice.transaction.id,partner,'cash']),'42501');
  assert.equal((await db.query('select id from public.finance_credit_purchases')).rows.length,1,'Shared generic card creates no private purchase');
  await identity(outsider);assert.equal((await list('couple')).transactions.length,0,'Existing RLS filters external room reads');
  await identity(self);await scalar('select public.delete_finance_transaction($1) value',[paidPartner.id]);
  await identity(partner);assert.equal((await scalar("select public.get_finance_credit_summary('ROOM') value")).available_cash_cents,'29000','Owner deletion removes payer debit');
  const domain=load('domain/finance.ts');
  const valid={room_id:'ROOM',type:'expense',scope:'couple',title:'Casal',amount_cents:100,occurred_at:'2026-10-04',payer_user_id:partner,payment_method:'cash'};
  assert.equal(domain.parseCreateFinanceTransaction(valid).payer_user_id,partner);
  for(const change of [{owner_user_id:partner},{payer_user_id:'bad'},{payment_method:'bogus'},{type:'income'},{scope:'personal'},{payer_user_id:null}])assert.throws(()=>domain.parseCreateFinanceTransaction({...valid,...change}));
  assert.throws(()=>domain.parseUpdateFinanceTransaction({owner_user_id:partner}));
  assert.equal(domain.parseUpdateFinanceTransaction({payer_user_id:partner,payment_method:'credit_card'}).payment_method,'credit_card');
  console.log('PASS: payer migration/no history rewrite, creator!=payer, cash/generic card, RLS unchanged/ownership/room validation, legacy/mine/couple reads, cash attribution/savings/invoice limits, edit/delete and private cards.');
 }finally{await db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
