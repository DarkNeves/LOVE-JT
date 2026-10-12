const {openCard,closeWallet,expandPurchases,chooseCard,chooseInstallments,detail}=require('./finance-credit-ui-navigation.cjs');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {self}=require('./finance-credit-check-helpers.cjs');
async function run({page,fixture,requests,browserErrors,purchaseFault,cache,loadWeb,model}) {
 const {scalar,card,category,db,purchase}=fixture;
 const dates=loadWeb('src/utils/date.ts');const entry=loadWeb('src/features/finance/financeEntry.ts',{'../../utils/date':dates});
 const helpers=loadWeb('src/features/finance/financeCreditPurchase.ts',{'./financeEntry':entry,'../../utils/date':dates});
 const month=loadWeb('src/features/finance/financeMonth.ts');
 assert.deepEqual(Array.from(helpers.creditInstallmentPreview(10001,3),r=>[r.count,r.amount.toString()]),[[2,'3334'],[1,'3333']]);
 for(const count of [1,2,3,12,24,120]) {
  const preview=helpers.creditInstallmentPreview(10001,count);
  assert.equal(preview.reduce((sum,row)=>sum+BigInt(row.count)*row.amount,0n),10001n);
 }
 assert.equal(helpers.creditInstallmentPreview(2,3).length,0);
 const mainCard=await card(1000000,8,15);const other=await card(1000000,25,5);
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 await page.locator('.finance-credit-summary').locator('.finance-physical-card__invoice').getByText('R$ 0,00',{exact:true}).first().waitFor();
 assert.equal(requests.filter(r=>r.path.endsWith('/future')||r.path==='/finance/card-recurring').length,0,'No future/recurring reads on entry');
 assert.equal(requests.filter(r=>r.path==='/finance/cards').length,1,'Home preview loads card metadata');
 const cats=(await db.query('select * from public.finance_categories')).rows;const cat=cats.find(c=>c.id===category);
 const form=()=>page.locator('.finance-transaction-sheet');const save=()=>form().getByRole('button',{name:'Adicionar',exact:true});
 const chooseCategory=async()=>{await form().getByRole('button',{name:/Categoria /}).click();await page.getByRole('dialog',{name:'Selecionar categoria'}).getByRole('radio',{name:cat.name,exact:true}).click();};
 await page.getByRole('button',{name:'Adicionar movimentação'}).click();await page.getByRole('radio',{name:'Cartão de crédito',exact:true}).click();
 await chooseCard(page,mainCard.id);
 await form().getByLabel('Valor em reais').fill('100,01');await form().getByLabel('O que foi?').fill('Tênis parcelado');await chooseCategory();
 await require('./finance-credit-ui-navigation.cjs').chooseDate(page,'2026-10-08');await chooseInstallments(page,3);
 await form().getByText('2x de R$ 33,34 · 1x de R$ 33,33',{exact:true}).waitFor();
 await chooseInstallments(page,24);await chooseInstallments(page,120);await chooseInstallments(page,12);await chooseInstallments(page,3);
 purchaseFault.loseResponse=true;await save().click();await page.getByText('Resposta perdida. Tente novamente.',{exact:true}).waitFor();
 await save().click();await page.getByText('Compra adicionada ao cartão.',{exact:true}).waitFor();
 const attempts=requests.filter(r=>r.method==='POST'&&r.path==='/finance/card-purchases');assert.equal(attempts.length,2);
 assert.equal(attempts[0].body.installment_count,3);assert.equal(attempts[0].body.idempotency_key,attempts[1].body.idempotency_key);
 assert.equal(Number(await scalar('select count(*) as value from public.finance_credit_purchases')),1);
 await page.locator('.finance-category-totals').getByText('R$ 33,34',{exact:true}).waitFor();
 for(const expected of ['R$ 33,34','R$ 33,33']) {await page.getByRole('button',{name:'Próximo mês'}).click();await page.locator('.finance-category-totals').getByText(expected,{exact:true}).waitFor();}
 await page.getByRole('button',{name:'Mês anterior'}).click();await page.getByRole('button',{name:'Mês anterior'}).click();
 await openCard(page,mainCard.id);await expandPurchases(page);
 await page.locator('.finance-credit-details__amount').filter({hasText:'R$ 33,34'}).waitFor();
 await page.locator('.finance-credit-purchases').getByText(/1\/3/).waitFor();
 assert.ok((await page.locator('.finance-credit-limits').innerText()).includes('R$ 9.899,99'));
 assert.equal(requests.filter(r=>r.path.endsWith('/future')||r.path==='/finance/card-recurring').length,0,'Sections stay lazy after opening card');
 await page.locator('.finance-credit-commitments summary').filter({hasText:'Próximas faturas'}).click();
 const futureSection=page.locator('.finance-credit-commitments').filter({has:page.locator('summary',{hasText:'Próximas faturas'})});
 await futureSection.getByText('Parcelas futuras: R$ 66,67',{exact:true}).waitFor();
 assert.equal(await futureSection.locator('li').count(),3);
 assert.equal(requests.filter(r=>r.path.endsWith('/future')).at(-1).path,`/finance/cards/${mainCard.id}/future`);
 await futureSection.getByRole('button',{name:/novembro/}).click();
 await page.getByRole('dialog',{name:'Detalhes da próxima fatura'}).getByText('Parcela 2/3', {exact:false}).waitFor();
 const monthReads=requests.filter(r=>r.path==='/finance/card-installments'&&r.query.card_id);
 assert.equal(monthReads.at(-1).query.card_id,mainCard.id);assert.equal(monthReads.at(-1).query.from,'2026-11-01');
 await page.getByRole('dialog',{name:'Detalhes da próxima fatura'}).getByRole('button',{name:'Voltar',exact:true}).click();
 const before=requests.filter(r=>r.path.endsWith('/future')).length;
 await futureSection.locator('summary').click();await futureSection.locator('summary').click();
 assert.equal(requests.filter(r=>r.path.endsWith('/future')).length,before,'Warm cache avoids refetch');
 await futureSection.getByRole('button',{name:'Ver próximas',exact:true}).click();await futureSection.getByRole('button',{name:/fevereiro/}).waitFor();
 await futureSection.getByRole('button',{name:'Anteriores',exact:true}).click();await futureSection.getByRole('button',{name:/novembro/}).waitFor();
 await page.getByRole('button',{name:'Adicionar compra',exact:true}).click();
 await form().getByLabel('Valor em reais').fill('39,90');await form().getByLabel('O que foi?').fill('Netflix');await chooseCategory();
 await require('./finance-credit-ui-navigation.cjs').chooseDate(page,'2026-10-08');await form().getByRole('switch',{name:'Recorrente',exact:true}).click();
 assert.equal(await form().getByLabel('Parcelas',{exact:true}).count(),0);assert.equal(await form().getByLabel('Dia da recorrência',{exact:true}).inputValue(),'8');
 purchaseFault.loseResponse=true;await save().click();await page.getByText('Resposta perdida. Tente novamente.',{exact:true}).waitFor();
 await save().click();await page.getByText('Compra adicionada ao cartão.',{exact:true}).waitFor();
 const recurringPosts=requests.filter(r=>r.method==='POST'&&r.path==='/finance/card-recurring');assert.equal(recurringPosts.length,2);assert.equal(recurringPosts[0].body.idempotency_key,recurringPosts[1].body.idempotency_key);
 const rule=await scalar('select to_jsonb(r) as value from public.finance_credit_recurring_rules r');
 assert.equal(rule.recurrence_day,8);assert.equal(Number(await scalar('select count(*) as value from public.finance_credit_purchases where recurring_rule_id=$1',[rule.id])),1);
 await page.locator('.finance-credit-commitments summary').filter({hasText:'Recorrentes'}).click();
 const recurringSection=page.locator('.finance-credit-commitments').filter({has:page.locator('summary',{hasText:'Recorrentes'})});
 await recurringSection.locator('.finance-credit-commitment-row').filter({hasText:'Netflix'}).waitFor();
 await futureSection.getByText('+ R$ 39,90 previstos',{exact:true}).first().waitFor();
 const original=await scalar('select jsonb_agg(to_jsonb(p)) as value from public.finance_credit_purchases p where recurring_rule_id=$1',[rule.id]);
 await recurringSection.locator('.finance-credit-commitment-row').filter({hasText:'Netflix'}).click();await page.getByRole('dialog',{name:'Editar recorrência'}).waitFor();
 await form().getByLabel('Valor em reais').fill('44,90');await form().getByLabel('O que foi?').fill('Netflix atualizado');
 await form().getByLabel('Dia da recorrência',{exact:true}).fill('15');await form().getByRole('button',{name:'Salvar alterações',exact:true}).click();
 await page.getByText('Recorrência atualizada para os próximos meses.',{exact:true}).waitFor();
 await recurringSection.locator('.finance-credit-commitment-row').filter({hasText:'Netflix atualizado'}).waitFor();
  await futureSection.getByText('+ R$ 44,90 previstos',{exact:true}).first().waitFor();
 assert.deepEqual(await scalar('select jsonb_agg(to_jsonb(p)) as value from public.finance_credit_purchases p where recurring_rule_id=$1',[rule.id]),original);
 await recurringSection.getByRole('button',{name:'Cancelar recorrência',exact:true}).click();
 await page.getByRole('dialog',{name:'Cancelar assinatura?'}).getByRole('button',{name:'Voltar',exact:true}).click();
 assert.equal(await scalar('select is_active as value from public.finance_credit_recurring_rules where id=$1',[rule.id]),true);
 await recurringSection.getByRole('button',{name:'Cancelar recorrência',exact:true}).click();
 await page.getByRole('dialog',{name:'Cancelar assinatura?'}).getByRole('button',{name:'Cancelar recorrência',exact:true}).click();
 await recurringSection.getByText('Cancelada · histórico preservado',{exact:true}).waitFor();
  await futureSection.getByText('+ R$ 44,90 previstos',{exact:true}).first().waitFor({state:'hidden'});
 assert.equal(await scalar('select is_active as value from public.finance_credit_recurring_rules where id=$1',[rule.id]),false);
 assert.deepEqual(await scalar('select jsonb_agg(to_jsonb(p)) as value from public.finance_credit_purchases p where recurring_rule_id=$1',[rule.id]),original);
  const cachedFutureReads=requests.filter(r=>r.path===`/finance/cards/${mainCard.id}/future`).length;
  await openCard(page,other.id);
  await openCard(page,mainCard.id);
  await page.locator('.finance-credit-commitments summary').filter({hasText:'Próximas faturas'}).click();
  await futureSection.getByText('Parcelas futuras: R$ 66,67',{exact:true}).waitFor();
  assert.equal(requests.filter(r=>r.path===`/finance/cards/${mainCard.id}/future`).length,cachedFutureReads,'Changing cards preserves the previous card cache');
 assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions')),0);assert.equal(Number(await scalar('select count(*) as value from public.finance_savings_movements')),0);
 const analytics=await model.listInstallments({room_id:'ROOM',from:'2026-10-01',to:'2026-11-01'},self);
 assert.equal(month.financeCategoryTotals([],analytics.installments)[0].amount,7324n);
 fs.mkdirSync(path.join(cache,'artifacts'),{recursive:true});
 for(const [width,height,theme]of[[320,568,'light'],[375,812,'dark'],[393,851,'light']]) {
  await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.appearance=theme,theme);
  await page.waitForFunction(({width,height})=>{const e=document.querySelector('[role="dialog"][aria-label="Detalhes do cartão"]');if(!e)return false;const r=e.getBoundingClientRect();return r.width<=width&&r.y>=0&&r.y+r.height<=height+1;},{width,height});
  const box=await detail(page).boundingBox();assert.ok(box.width<=width&&box.y>=0&&box.y+box.height<=height+1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:path.join(cache,`artifacts/stage4-${width}-${theme}.png`)});
 }
 await closeWallet(page);await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).click();
 assert.equal(await page.locator('.finance-credit-summary').count(),0);
 assert.deepEqual(browserErrors,[]);
 // Actual 1/2/3/12/120 contracts retain total commitment and competence cents.
 for(const count of [1,2,3,12,120]) {
  const result=await purchase(other.id,10001,count,`count-${count}`,'2026-12-20');
  assert.equal(result.installments.length,count);assert.equal(result.installments.reduce((sum,i)=>sum+BigInt(i.amount_cents),0n),10001n);
 }
 console.log('PASS: Stage 4 real UI/API/DB — exact installment preview/1–120, selected card, stable retry, monthly installment analytics, total limit, lazy future invoices/3-month paging/details/cache, recurring 1x create/retry/edit/cancel, immutable history, separate projections, 320/375/393px themes, Meu/Nós and unchanged cash/savings');
}
module.exports={run};if(require.main===module){process.env.FINANCE_CREDIT_INSTALLMENTS_UI='1';require('./finance-credit-ui-checks.cjs');}
