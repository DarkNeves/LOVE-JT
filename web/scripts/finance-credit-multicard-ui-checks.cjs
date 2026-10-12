// Two simultaneous cards through the actual monthly API, RLS, store and React views.
const assert=require('node:assert/strict');
const {self,partner}=require('./finance-credit-check-helpers.cjs');
const {openCard,closeWallet}=require('./finance-credit-ui-navigation.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,model,setUser,url})=>{
 const {db,scalar,card,purchase,category}=fixture;
 await setUser(partner);const secret=await card();await purchase(secret.id,99999,1,'multi-private','2026-10-04');
 await setUser(self);const picpay=await card(100000,31,5),nubank=await card(100000,31,5);
 for(const [c,name,issuer,color] of [[picpay,'PicPay','picpay','#21C25E'],[nubank,'Nubank','nubank','#820AD1']])
  await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[c.id,name,issuer,color,'1234',null,100000,31,5]);
 const food=await scalar("select id value from public.finance_categories where code='food'");
 const picFood=await purchase(picpay.id,2000,1,'multi-picfood','2026-10-04',food,'Alimentação PicPay');
 const picOther=await purchase(picpay.id,3000,1,'multi-picother','2026-10-04',category,'Compras PicPay');
 const nubFood=await purchase(nubank.id,8000,1,'multi-nubfood','2026-10-04',food,'Alimentação Nubank');
 await purchase(nubank.id,21000,3,'multi-nubsplit','2026-09-04',category,'Parcela Nubank');
 await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at,category_id) values('ROOM','income','Entrada',100000,'2026-10-04',null),('ROOM','expense','Saída normal',10000,'2026-10-04',$1)",[category]);
 const query={room_id:'ROOM',from:'2026-10-01',to:'2026-11-01',limit:200,offset:0};
 const ledger=await model.listInstallments(query,self);
 assert.equal(ledger.installments.filter(r=>r.card_id===picpay.id).reduce((n,r)=>n+r.amount_cents,0),5000);
 assert.equal(ledger.installments.filter(r=>r.card_id===nubank.id).reduce((n,r)=>n+r.amount_cents,0),15000);
 assert.equal(ledger.installments.reduce((n,r)=>n+r.amount_cents,0),20000);
 await page.goto(url);await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 const main=()=>page.locator('.finance-movement-list'),summary=()=>page.locator('#finance-month-summary');
 const expected=async()=>{await summary().getByText('R$ 1.000,00',{exact:true}).waitFor();await summary().getByText('R$ 300,00',{exact:true}).waitFor();await summary().getByText('+ R$ 700,00',{exact:true}).waitFor();};
 await expected();
 for(const title of ['Alimentação PicPay','Compras PicPay','Alimentação Nubank','Parcela Nubank'])assert.equal(await main().getByText(title,{exact:true}).count(),1);
 await page.locator('.finance-category-totals li').filter({hasText:'Alimentação'}).getByText('R$ 100,00',{exact:true}).waitFor();
 assert.equal(requests.filter(r=>r.path==='/finance/card-installments').length,1,'One aggregate request for the month, not per card');
 assert.ok(requests.filter(r=>r.path==='/finance/card-installments').every(r=>!r.query.card_id),'The deck never filters the monthly request');
 for(const c of [picpay,nubank,picpay]){
  await openCard(page,c.id);await closeWallet(page);await expected();
  assert.equal(await main().locator('[data-movement-id^="credit:"]').count(),4);
 }
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await expected();
 await scalar('select public.pay_finance_credit_invoice($1,$2) value',[picFood.invoices[0].id,'multi-pay-pic']);
 await scalar('select public.pay_finance_credit_invoice($1,$2) value',[nubFood.invoices[0].id,'multi-pay-nub']);
 assert.equal((await model.getSummary('ROOM')).available_cash_cents,'70000');
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await expected();
 assert.equal(await main().locator('li').count(),6,'Two paid invoice audits are not analytical expenses');
 const before=await scalar('select count(*) value from public.finance_credit_purchases');
 await model.listInstallments(query,self);await model.listInstallments(query,self);assert.equal(await scalar('select count(*) value from public.finance_credit_purchases'),before);
 await scalar('select public.refund_finance_credit_purchase($1,$2) value',[picOther.purchase.id,'multi-refund']);
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 await summary().getByText('R$ 270,00',{exact:true}).waitFor();await summary().getByText('+ R$ 730,00',{exact:true}).waitFor();
 await main().getByText('Estorno · Compras PicPay',{exact:true}).waitFor();
 // A current invoice can have next month's competence after that card's closing day.
 const late=await card(100000,5,15);const next=await purchase(late.id,15000,1,'multi-after-close','2026-10-08',food,'Após fechamento');
 assert.equal(next.installments[0].competence_date,'2026-11-01');assert.ok(!(await model.listInstallments(query,self)).installments.some(r=>r.id===next.purchase.id));
 assert.ok((await model.listInstallments({...query,from:'2026-11-01',to:'2026-12-01'},self)).installments.some(r=>r.id===next.purchase.id));
 assert.deepEqual(browserErrors,[]);
 console.log('PASS: simultaneous PicPay50+Nubank150=200, income1000/cash100/card200 => expenses300/result700, food20+80=100, 1x/2-of-3/all-card batch, deck independent, refresh/two reads, both paid invoices excluded, refund, owner privacy and post-closing next competence.');
};
if(require.main===module){process.env.FINANCE_CREDIT_MULTICARD_UI='1';require('./finance-credit-ui-checks.cjs');}
