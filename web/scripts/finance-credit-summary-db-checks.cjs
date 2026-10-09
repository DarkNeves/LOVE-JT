// Local PostgreSQL only. No credentials, remote application or production writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setup, self, partner, outsider, denied, load } = require('./finance-credit-check-helpers.cjs');
const { creditReadFixture } = require('./finance-credit-read-fixture.cjs');
const migration = '202610090001_finance_credit_summary_current_future.sql';
async function main() {
 const { db, scalar, identity, card, purchase, category } = await setup();
 try {
  for (const name of ['202610080003_finance_credit_recurring.sql', '202610080004_finance_credit_payments_refunds.sql'])
   await db.exec(fs.readFileSync(path.resolve(__dirname, '../../backend/supabase/migrations', name), 'utf8'));
  await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-08'; $$;");
  await identity(self);
  const c = await card(200000,31,5), p = await purchase(c.id,60000,6,'summary-six','2026-10-08');
  await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values('ROOM','income','Salário',160000,'2026-10-08')");
  await scalar("select public.move_finance_savings('ROOM','2026-10-01','deposit',10000,'abababab-abab-4bab-8bab-abababababab') value");
  const tables = ['finance_credit_cards','finance_credit_invoices','finance_credit_purchases','finance_credit_installments',
   'finance_credit_invoice_payments','finance_credit_refunds','finance_credit_allocations','finance_credit_recurring_rules',
   'finance_credit_recurring_versions','finance_transactions','finance_savings_accounts','finance_savings_movements'];
  const snapshot = async () => {
   const rows = {};
   for (const table of tables) rows[table] = (await db.query(`select to_jsonb(t) value from public.${table} t order by to_jsonb(t)::text`)).rows;
   return rows;
  };
  const beforeUpgrade = await snapshot();
  const sql = fs.readFileSync(path.resolve(__dirname, '../../backend/supabase/migrations', migration), 'utf8');
  assert.equal((sql.match(/create or replace function/gi)||[]).length,1);
  assert.doesNotMatch(sql,/\b(update|delete|insert|alter table|create table)\b/i);
  await db.exec('reset role'); await db.exec(sql); await identity(self);
  assert.deepEqual(await snapshot(),beforeUpgrade,'Upgrade changes no financial/history rows');
  const summary = () => scalar("select public.get_finance_credit_summary('ROOM') value");
  const pay = (id,key) => scalar('select public.pay_finance_credit_invoice($1,$2) value',[id,key]);
  const refund = (id,key) => scalar('select public.refund_finance_credit_purchase($1,$2) value',[id,key]);
  const rejectWithin = async (run,code) => { await db.exec('savepoint rejected'); await denied(run,code); await db.exec('rollback to rejected; release rejected'); };
  const check = (s,current,future) => {
   assert.equal(s.current_invoices_due_cents,String(current)); assert.equal(s.future_installments_cents,String(future));
   assert.equal(BigInt(s.total_outstanding_cents),BigInt(current)+BigInt(future));
  };
  const isolated = async (name, run) => {
   await db.exec('savepoint scenario'); await run(); await db.exec('rollback to scenario; release scenario');
   console.log(`PASS: ${name}`);
  };
  await db.exec('begin');
  await isolated('1–2: R$600/6x = R$100 atuais + R$500 futuras; saldo R$1500 após Caixinha → R$1400',async()=>{
   const s=await summary(); check(s,10000,50000); assert.equal(s.available_cash_cents,'150000');
   assert.equal(BigInt(s.available_cash_cents)-BigInt(s.current_invoices_due_cents),140000n);
  });
  await isolated('3: compra 1x não gera dívida futura',async()=>{
   const one=await card(200000,31,5); await purchase(one.id,60000,1,'one','2026-10-08'); check(await summary(),70000,50000);
  });
  await isolated('4: competências distintas e ciclos antigos do mesmo mês são classificados sem reescrita',async()=>{
   const two=await card(200000,8,15); const old=await purchase(two.id,20000,1,'old','2026-10-01');
   await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[two.id,'Editado','test','#aabbcc','1234',null,200000,25,3]);
   const now=await purchase(two.id,30000,1,'new-cycle','2026-10-20');
   const future=await purchase(two.id,35000,1,'future','2026-11-08');
   assert.notEqual(old.invoices[0].id,now.invoices[0].id); assert.equal(now.invoices[0].closes_on,'2026-10-25');
   check(await summary(),60000,85000); assert.equal(future.installments[0].competence_date,'2026-11-01');
  });
  await isolated('5: pagamento da atual reduz só dívida atual; pagamento antecipado de futura reduz só futura',async()=>{
   await pay(p.invoices[0].id,'current-pay'); check(await summary(),0,50000);
   await pay(p.invoices[1].id,'future-pay'); check(await summary(),0,40000);
  });
  await isolated('6: ledger parcial R$300 − R$100 pagos − R$50 crédito = R$150',async()=>{
   const target=await card(200000,31,5), creditBuy=await purchase(target.id,5000,1,'credit-buy','2026-09-01');
   await pay(creditBuy.invoices[0].id,'credit-pay'); await refund(creditBuy.purchase.id,'credit-refund');
   const charged=await purchase(target.id,30000,1,'charged','2026-10-08');
   // Seed a valid preexisting partial ledger; production still only offers full payment.
   await db.exec('reset role');
   const tx=await scalar("insert into public.finance_transactions(room_id,owner_user_id,type,title,amount_cents,occurred_at,source) values('ROOM',$1,'expense','Histórico parcial',10000,'2026-10-08','credit_invoice_payment') returning id value",[self]);
   const payment=await scalar("insert into public.finance_credit_invoice_payments(room_id,owner_user_id,card_id,invoice_id,amount_cents,idempotency_key,finance_transaction_id) values('ROOM',$1,$2,$3,10000,'historical-partial',$4) returning id value",[self,target.id,charged.invoices[0].id,tx]);
   await db.query("insert into public.finance_credit_allocations(card_id,installment_id,kind,amount_cents,payment_id) values($1,$2,'payment',10000,$3)",[target.id,charged.installments[0].id,payment]);
   await identity(self); check(await summary(),25000,50000);
   assert.equal((await scalar('select public.get_finance_credit_invoice($1,0) value',[charged.invoices[0].id])).invoice.due_cents,'15000');
  });
  await isolated('7: estorno cancela atuais e futuras, crédito permanece separado',async()=>{
   await pay(p.invoices[0].id,'paid-before-refund'); const r=await refund(p.purchase.id,'all-refund');
   check(await summary(),0,0); assert.equal(r.card.credit_balance_cents,'10000');
  });
  await isolated('8 e 11: zeradas/pagas são excluídas e próximo vencimento avança',async()=>{
   assert.equal((await summary()).next_due_on,'2026-11-05'); await pay(p.invoices[0].id,'next-due');
   assert.equal((await summary()).next_due_on,'2026-12-05'); await refund(p.purchase.id,'no-due');
   assert.equal((await summary()).next_due_on,null); check(await summary(),0,0);
  });
  await isolated('9: cartão arquivado continua contando dívida e permite consultar/pagar histórico',async()=>{
   await scalar('select public.archive_finance_credit_card($1) value',[c.id]);
   const s=await summary(); check(s,10000,50000); assert.equal(s.active_count,0); await pay(p.invoices[0].id,'archived-pay');
   check(await summary(),0,50000);
  });
  await isolated('10: projeções recorrentes não entram nas parcelas persistidas futuras',async()=>{
   const recurringCard=await card(200000,31,5);
   await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[recurringCard.id,'Assinatura',category,2000,'2026-10-08',8,'projected']);
   check(await summary(),12000,50000);
   const f=await scalar('select public.get_finance_credit_future($1,$2,0,3) value',[recurringCard.id,'2026-10-08']);
   assert.ok(f.months.some(m=>BigInt(m.projected_cents)>0n)); assert.equal(f.future_installments_cents,'0');
  });
  await isolated('12: leituras repetidas e upgrade preservam todos os registros byte a byte',async()=>{
   const before=await snapshot(); for(let i=0;i<3;i++) await summary(); assert.deepEqual(await snapshot(),before);
  });
  await isolated('Relatório histórico não mistura saldos lidos antes e depois de um pagamento',async()=>{
   let reads=0;
   const client={...creditReadFixture(db),async rpc(name,args){
    assert.equal(name,'get_finance_credit_invoice');reads++;
    const data=await scalar('select public.get_finance_credit_invoice($1,$2) value',[args.p_invoice_id,args.p_offset]);
    if(reads===1) await pay(p.invoices[0].id,'between-report-reads');
    return {data,error:null};
   }};
   const model=load('models/financeCreditModel.ts',{'../../utils/supabase':{default:client}});
   const reported=await model.getInvoice(p.invoices[0].id,0);
   assert.equal(reads,2);assert.equal(reported.invoice.due_cents,'0');assert.equal(reported.breakdown.paid_cents,'10000');
  });
  await isolated('Privacidade: outro membro, IDs explícitos e sala externa',async()=>{
   await identity(partner); check(await summary(),0,0);
   await rejectWithin(()=>scalar('select public.get_finance_credit_invoice($1,0) value',[p.invoices[0].id]),'P0002');
   await rejectWithin(()=>scalar('select public.list_finance_credit_invoices($1,0) value',[c.id]),'P0002');
   await identity(outsider); await rejectWithin(()=>summary(),'42501'); await identity(self);
  });
  await db.exec('rollback');
  assert.deepEqual(await snapshot(),beforeUpgrade);
  // Also upgrade over nonempty payments/refunds/credit allocations and recurrence history.
  await pay(p.invoices[0].id,'existing-payment'); await refund(p.purchase.id,'existing-refund');
  await purchase(c.id,15000,1,'existing-credit-application','2026-10-08');
  const ruleCard=await card(200000,31,5);
  const rule=await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[ruleCard.id,'Histórico recorrente',category,2000,'2026-10-08',8,'existing-rule']);
  await scalar('select public.edit_finance_credit_recurring($1,$2,$3,$4,$5) value',[rule.rule.id,'Recorrência editada',category,2500,9]);
  const populatedHistory=await snapshot(); await db.exec('reset role'); await db.exec(sql); await identity(self);
  assert.deepEqual(await snapshot(),populatedHistory,'Read-only upgrade also preserves existing paid/refunded/credited history');
  const beforeRead=await snapshot(); await summary(); assert.deepEqual(await snapshot(),beforeRead);
  console.log('Etapa 6: 12 checks obrigatórios e privacidade PostgreSQL OK. Nenhum histórico alterado pela migration.');
 } finally { await db.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
