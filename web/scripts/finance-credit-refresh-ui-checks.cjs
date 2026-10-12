// Actual React/API/PostgreSQL scenario with the reported Nubank purchase/recurring names.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {self,partner}=require('./finance-credit-check-helpers.cjs');
const {openCard,closeWallet,expandPurchases}=require('./finance-credit-ui-navigation.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,url,cache,model,setUser})=>{
 const {db,scalar,card,purchase,category}=fixture;
 await setUser(partner);await card(200000,31,5);await setUser(self);
 const nubank=await card(200000,31,5);
 await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[nubank.id,'Nubank','nubank','#820AD1','1234',null,200000,31,5]);
 const food=await scalar("select id value from public.finance_categories where code='food'");
 const milkshake=await purchase(nubank.id,2200,1,'refresh-milk','2026-10-04',food,'Meta - MilkShake');
 await purchase(nubank.id,30000,1,'refresh-market','2026-10-04',food,'Supermercado');
 await purchase(nubank.id,30000,3,'refresh-split','2026-09-04',category,'Compra parcelada');
 const academy=await scalar('select public.create_finance_credit_fixed($1,$2,$3,$4,$5,$6,$7,$8,$9) value',
  ['ROOM','personal',nubank.id,'Academia - Total Pass',category,8990,'2026-09-05',5,'refresh-academy']);
 await scalar('select public.confirm_finance_credit_tracking($1) value',[academy.occurrence.id]);
 const academyOctober=(await scalar("select public.list_finance_integrated_scheduled('ROOM','2026-10-01','mine') value")).find(t=>t.credit_recurring_rule_id===academy.rule.id);
 await scalar('select public.confirm_finance_credit_tracking($1) value',[academyOctober.id]);
 const youtube=await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',
  [nubank.id,'YouTube Premium',category,1690,'2026-09-08',8,'refresh-youtube']);
 const shared=await scalar('select public.create_finance_shared_credit_purchase($1,$2,$3,$4,$5,$6,$7,$8,$9) value',
  ['ROOM',self,nubank.id,'Compra do casal',food,10000,'2026-10-04',2,'refresh-shared']);
 await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values('ROOM','income','Salário',250000,'2026-10-04')");
 await page.goto(url);await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 const main=()=>page.locator('.finance-movement-list'),summary=()=>page.locator('#finance-month-summary');
 await summary().getByText('R$ 578,80',{exact:true}).waitFor();await summary().getByText('+ R$ 1.921,20',{exact:true}).waitFor();
 for(const title of ['Meta - MilkShake','Supermercado','Compra parcelada','Academia - Total Pass','YouTube Premium','Compra do casal'])assert.equal(await main().getByText(title,{exact:true}).count(),1,title);
 assert.equal(await main().locator('li').count(),7);await main().getByText('Nubank · 2/3 · 01 de out. de 2026',{exact:true}).waitFor();
 assert.equal((await model.getSummary('ROOM')).available_cash_cents,'250000','Credit analytical expense does not immediately reduce cash');
 const academyCharge=await scalar("select to_jsonb(p) value from public.finance_credit_purchases p where recurring_rule_id=$1 and recurring_month='2026-10-01'",[academy.rule.id]);
 assert.equal(academyCharge.purchase_date,'2026-10-05');
 assert.equal(Number(await scalar("select count(*) value from public.finance_credit_purchases where recurring_rule_id=$1 and recurring_month='2026-10-01'",[academy.rule.id])),1);
 const tracking=await scalar("select to_jsonb(t) value from public.finance_credit_fixed_tracking t where recurring_rule_id=$1 and recurring_month='2026-10-01'",[academy.rule.id]);
 assert.equal(tracking.purchase_id,academyCharge.id);
 await openCard(page,nubank.id);await expandPurchases(page);
 await page.getByRole('dialog',{name:'Detalhes do cartão',exact:true}).getByText('Meta - MilkShake',{exact:true}).waitFor();await closeWallet(page);
 // The monthly ledger is already cached. An external purchase changes card metadata first.
 await purchase(nubank.id,1200,1,'refresh-external','2026-10-08',food,'Outro gasto Nubank');
 await page.evaluate(()=>{window.__financeFixtureNow+=45000;});
 await openCard(page,nubank.id);await closeWallet(page);
 await main().getByText('Outro gasto Nubank',{exact:true}).waitFor();await summary().getByText('R$ 590,80',{exact:true}).waitFor();
 // Foreground revalidation runs even if no wallet/detail screen is opened.
 await purchase(nubank.id,500,1,'refresh-foreground','2026-10-08',food,'Gasto ao voltar à tela');
 await page.evaluate(()=>{window.__financeFixtureNow+=45000;window.dispatchEvent(new Event('focus'));});
 await main().getByText('Gasto ao voltar à tela',{exact:true}).waitFor();await summary().getByText('R$ 595,80',{exact:true}).waitFor();
 const countBefore=await scalar('select count(*) value from public.finance_credit_purchases');
 const query={room_id:'ROOM',from:'2026-10-01',to:'2026-11-01',limit:200,offset:0};
 await model.listInstallments(query,self);await model.listInstallments(query,self);
 assert.equal(await scalar('select count(*) value from public.finance_credit_purchases'),countBefore,'Repeated analytical reads do not duplicate rules/months');
 await scalar('select public.confirm_finance_credit_tracking($1) value',[tracking.id]);assert.equal(await scalar('select count(*) value from public.finance_credit_purchases'),countBefore);
 assert.equal(await scalar('select tracking_status value from public.finance_credit_fixed_tracking where id=$1',[tracking.id]),'confirmed');
 await summary().getByText('R$ 595,80',{exact:true}).waitFor();
 // Invoice settlement changes cash, keeping the exact analytical ledger.
 await scalar('select public.pay_finance_credit_invoice($1,$2) value',[milkshake.invoices[0].id,'refresh-pay']);
 assert.equal((await model.getSummary('ROOM')).available_cash_cents,'190420');
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await summary().getByText('R$ 595,80',{exact:true}).waitFor();
 assert.equal(await main().getByText('Compra do casal',{exact:true}).count(),1);assert.equal(await main().locator('li').count(),9,'Invoice audit is not another analytical expense');
 await scalar('select public.refund_finance_credit_purchase($1,$2) value',[milkshake.purchase.id,'refresh-refund']);
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await summary().getByText('R$ 573,80',{exact:true}).waitFor();await main().getByText('Estorno · Meta - MilkShake',{exact:true}).waitFor();
 const categories=page.locator('.home-section').filter({has:page.getByRole('heading',{name:'Gastos por categoria',exact:true})});
 await categories.getByText('Alimentação',{exact:true}).waitFor();
 const historical=await scalar("select jsonb_agg(to_jsonb(i) order by id) value from public.finance_credit_installments i where competence_date='2026-10-01'");
 for(const [date,month,expense] of [['2026-11-08','2026-11-01','25680'],['2026-12-08','2026-12-01','10680']]){
  // Test-only clock advance. Production keeps the existing bounded authorized catch-up RPC.
  await db.exec('reset role');await scalar('select public.materialize_finance_credit_recurring_rule($1,$2) value',[youtube.rule.id,date]);
  assert.equal(await scalar('select public.materialize_finance_credit_recurring_rule($1,$2) value',[academy.rule.id,date]),0);
  await db.exec(`create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '${date}'; $$;`);await setUser(self);
  const scheduled=(await scalar('select public.list_finance_integrated_scheduled($1,$2,$3) value',['ROOM',month,'mine'])).find(t=>t.credit_recurring_rule_id===academy.rule.id);
  assert.equal(scheduled.credit_purchase_id,null);await scalar('select public.confirm_finance_credit_tracking($1) value',[scheduled.id]);
  await db.exec('reset role');await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-08'; $$;");await setUser(self);
  const rows=await model.listInstallments({...query,from:month,to:month==='2026-11-01'?'2026-12-01':'2027-01-01'},self);
  for(const title of ['Academia - Total Pass','YouTube Premium'])assert.equal(rows.installments.filter(r=>r.title===title).length,1);
  assert.equal(rows.installments.reduce((sum,r)=>sum+BigInt(r.amount_cents),0n).toString(),expense);
  for(const rule of [academy.rule.id,youtube.rule.id])assert.equal(Number(await scalar('select count(*) value from public.finance_credit_purchases where recurring_rule_id=$1 and recurring_month=$2',[rule,month])),1);
  const invoice=await scalar('select to_jsonb(v) value from public.finance_credit_invoices v join public.finance_credit_installments i on i.invoice_id=v.id where i.purchase_id=$1',[rows.installments.find(r=>r.title==='YouTube Premium').id]);
  assert.equal(invoice.closes_on,month==='2026-11-01'?'2026-11-30':'2026-12-31');
  await page.getByRole('button',{name:'Próximo mês',exact:true}).click();await summary().getByText(month==='2026-11-01'?'R$ 256,80':'R$ 106,80',{exact:true}).waitFor();
 }
 assert.deepEqual(await scalar("select jsonb_agg(to_jsonb(i) order by id) value from public.finance_credit_installments i where competence_date='2026-10-01'"),historical);
 assert.equal(shared.transaction.credit_purchase_id,shared.result.purchase.id);
 // A paid refund wallet can settle the recurring charge at creation: used limit stays zero.
 // The backend must still report the new materialization explicitly to invalidate analytics.
 const walletCard=await card(100000,31,5);
 const paidSource=await purchase(walletCard.id,20000,1,'refresh-wallet-source','2026-09-04',category,'Compra paga');
 await scalar('select public.pay_finance_credit_invoice($1,$2) value',[paidSource.invoices[0].id,'refresh-wallet-pay']);
 await scalar('select public.refund_finance_credit_purchase($1,$2) value',[paidSource.purchase.id,'refresh-wallet-refund']);
 const covered=await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',
  [walletCard.id,'Recorrente coberta por crédito',category,8990,'2026-09-05',5,'refresh-wallet-rule']);
 assert.equal(covered.result.card.limit.used_limit_cents,'0');
 const generated=await model.getDetails(walletCard.id,'2026-10-08',self);
 assert.equal(generated.card.limit.used_limit_cents,'0');assert.equal(generated.materialized_card.id,walletCard.id);
 assert.equal((await model.getDetails(walletCard.id,'2026-10-08',self)).materialized_card,undefined);
 assert.equal(Number(await scalar("select count(*) value from public.finance_credit_purchases where recurring_rule_id=$1 and recurring_month='2026-10-01'",[covered.rule.id])),1);
 fs.mkdirSync(path.join(cache,'artifacts'),{recursive:true});await page.screenshot({path:path.join(cache,'artifacts/nubank-refresh.png'),fullPage:true});
 assert.deepEqual(browserErrors,[]);
 console.log('PASS: Nubank fixture React/API/DB 1x+2/3+confirmed fixed+automatic ordinary recurring+shared; cache/foreground revalidation; monthly totals/categories/cash; fixed waits for monthly confirmation; retries; invoice excluded; refund; Oct/Nov/Dec competence and immutable history.');
};
if(require.main===module){process.env.FINANCE_CREDIT_REFRESH_UI='1';require('./finance-credit-ui-checks.cjs');}
