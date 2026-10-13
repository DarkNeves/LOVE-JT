// Screenshot reproduction + explicit existing Academy/YouTube integration.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {self}=require('./finance-credit-check-helpers.cjs');
const {openCard,closeWallet,expandPurchases}=require('./finance-credit-ui-navigation.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,model,setUser,url,cache,purchaseFault})=>{
 const {db,scalar,card,purchase,category}=fixture;
 await db.exec('reset role');await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-12'; $$;");await setUser(self);
 const nubank=await card(120000,2,9),picpay=await card(100000,31,5);
 await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[nubank.id,'Israel J M G','nubank','#820AD1','1234',null,120000,2,9]);
 const refunded=await purchase(nubank.id,15345,1,'image-refunded','2026-10-09',category,'Fatura atual');await scalar('select public.refund_finance_credit_purchase($1,$2) value',[refunded.purchase.id,'image-refund']);
 await purchase(nubank.id,4800,1,'image-milk','2026-10-11',category,'Meta - MilkShake');
 const academy=await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[nubank.id,'Academia - Total Pass',category,8990,'2026-10-12',12,'image-academy']);
 const youtube=await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[nubank.id,'You Tube Premium',category,1690,'2026-10-11',11,'image-youtube']);
 await purchase(nubank.id,1532,1,'image-market-1','2026-10-09',category,'Supermercado');await purchase(nubank.id,888,1,'image-market-2','2026-10-08',category,'Supermercado');
 await purchase(picpay.id,5000,1,'image-picpay','2026-10-08',category,'Compra PicPay');
 // Same late closing as Nubank, but PicPay must keep invoice-based reporting.
 const latePicpay=await card(100000,2,9);await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[latePicpay.id,'PicPay','picpay','#21C25E','5678',null,100000,2,9]);
 await purchase(latePicpay.id,1000,1,'image-picpay-late','2026-10-10',category,'PicPay após fechamento');
 const before=await scalar("select jsonb_build_object('p',(select count(*) from public.finance_credit_purchases),'i',(select count(*) from public.finance_credit_installments),'a',(select count(*) from public.finance_credit_allocations)) value");
 await page.goto(url);await page.evaluate(()=>{window.__financeFixtureNow=new Date('2026-10-12T12:00:00-04:00').getTime();window.dispatchEvent(new Event('focus'));});
 await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();const summary=page.locator('#finance-month-summary');
 await summary.getByText('R$ 229,00',{exact:true}).waitFor();assert.equal(await page.locator('.finance-scheduled-list').getByText('Academia - Total Pass',{exact:true}).count(),0);
 await openCard(page,nubank.id);await expandPurchases(page);
 const detail=page.getByRole('dialog',{name:'Detalhes do cartão',exact:true});await detail.locator('.finance-credit-details__amount').getByText('R$ 179,00',{exact:true}).waitFor();
 await detail.getByText(/No Nubank, a despesa entra no mês da compra/).waitFor();await detail.getByText('Nesta fatura: outubro de 2026.',{exact:true}).waitFor();
 const out=path.join(cache,'artifacts');fs.mkdirSync(out,{recursive:true});
 for(const theme of ['light','dark'])for(const width of [320,375,393,768]){
  await page.setViewportSize({width,height:851});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);
  await detail.screenshot({path:path.join(out,`nubank-image-${theme}-${width}.png`)});assert.equal(await detail.evaluate(e=>e.scrollWidth>e.clientWidth),false);
 }
 await detail.getByRole('button',{name:'Ver este mês em Finanças',exact:true}).click();await detail.waitFor({state:'hidden'});
 await summary.getByText('R$ 229,00',{exact:true}).waitFor();await summary.getByText('- R$ 229,00',{exact:true}).waitFor();
 await page.locator('.finance-category-totals').getByText('R$ 229,00',{exact:true}).waitFor();
 await page.locator('#finance-movements').getByRole('button',{name:'Ver todos',exact:true}).click();
 const full=page.getByRole('dialog',{name:'Movimentações',exact:true});await full.waitFor();
 assert.equal(await full.getByText('Academia - Total Pass',{exact:true}).count(),1);assert.equal(await full.getByText('You Tube Premium',{exact:true}).count(),1);
 await full.getByRole('button',{name:'Fechar',exact:true}).click();await full.waitFor({state:'hidden'});
 for(const [rule,title,lose] of [[academy,'Academia - Total Pass',true],[youtube,'You Tube Premium',false]]){
  await openCard(page,nubank.id);
  await page.locator('.finance-credit-commitments summary').filter({hasText:'Recorrentes'}).click();
  await page.getByRole('button',{name:`Acompanhar em Programados: ${title}`,exact:true}).click();
  const confirm=page.getByRole('dialog',{name:'Acompanhar como gasto fixo?',exact:true});await confirm.waitFor();
  if(lose){purchaseFault.loseResponse=true;await confirm.getByRole('button',{name:'Vincular a Programados',exact:true}).click();await confirm.getByText('Resposta perdida. Tente novamente.',{exact:true}).waitFor();}
  await confirm.getByRole('button',{name:'Vincular a Programados',exact:true}).click();await confirm.waitFor({state:'hidden'});
  await page.getByRole('button',{name:`Já foi pago?: ${title}`,exact:true}).waitFor();await summary.getByText('R$ 229,00',{exact:true}).waitFor();
  assert.equal(Number(await scalar('select count(*) value from public.finance_credit_fixed_schedules where recurring_rule_id=$1',[rule.rule.id])),1);
  await page.getByRole('button',{name:`Já foi pago?: ${title}`,exact:true}).click();await page.getByText('Gasto fixo confirmado no cartão',{exact:true}).waitFor();
 }
 assert.deepEqual(await scalar("select jsonb_build_object('p',(select count(*) from public.finance_credit_purchases),'i',(select count(*) from public.finance_credit_installments),'a',(select count(*) from public.finance_credit_allocations)) value"),before,'Adoption and confirmation do not duplicate purchases or reapply the refund');
 assert.equal(Number(await scalar('select count(*) value from public.finance_credit_fixed_schedules')),2,'Only Academy and YouTube became fixed');
 const november=await scalar("select public.list_finance_integrated_scheduled('ROOM','2026-11-01','mine') value");for(const rule of [academy,youtube])assert.equal(november.find(t=>t.credit_recurring_rule_id===rule.rule.id).credit_purchase_id,null);
 await page.getByRole('button',{name:'Próximo mês',exact:true}).click();await summary.getByText('R$ 10,00',{exact:true}).waitFor();
 assert.equal(await page.locator('.finance-movement-list').getByText('Meta - MilkShake',{exact:true}).count(),0,'Nubank October purchases must not be counted again in November');
 assert.equal(await page.getByRole('button',{name:'Já foi pago?: Academia - Total Pass',exact:true}).count(),0,'Future source charge remains unconfirmed while October charge is in November invoice');
 assert.equal((await model.getSummary('ROOM')).total_outstanding_cents,'23900');
 assert.equal(requests.filter(r=>r.path===`/finance/card-recurring/${academy.rule.id}/schedule`).length,2);assert.ok(requests.filter(r=>r.path==='/finance/card-installments').every(r=>!r.query.card_id));assert.deepEqual(browserErrors,[]);
 console.log('PASS: Nubank179+PicPay50 in October=229; PicPay with closing02 still reports November10; Nubank not duplicated in November; unchanged invoice/limit/refund; monthly navigation/categories/movements; Academy/YouTube pending/confirmation; 320/375/393/768 light/dark.');
};
if(require.main===module){process.env.FINANCE_CREDIT_NUBANK_IMAGE_UI='1';require('./finance-credit-ui-checks.cjs');}
