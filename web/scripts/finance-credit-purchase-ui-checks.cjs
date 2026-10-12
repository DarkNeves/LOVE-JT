const {openCard,closeWallet,expandPurchases,chooseCard}=require('./finance-credit-ui-navigation.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { self, partner, outsider, load } = require('./finance-credit-check-helpers.cjs');

async function run({page,fixture,requests,browserErrors,purchaseFault,cache,loadWeb,model}) {
  const {db,scalar,category,identity,card,purchase}=fixture;
  const backendDomain=load('domain/finance.ts');
  const backendCredit=load('domain/financeCredit.ts',{'./finance':backendDomain});
  const validQuery={room_id:'ROOM',from:'2026-10-01',to:'2026-11-01'};
  assert.equal(backendCredit.parseCreditPurchasesQuery(validQuery).limit,50);
  for(const changes of [{owner_user_id:partner},{view:'couple'},{limit:'201'},{offset:'-1'},{to:'2027-12-01'}]) {
    assert.throws(()=>backendCredit.parseCreditPurchasesQuery({...validQuery,...changes}));
  }
  assert.throws(()=>backendCredit.parseCreditCardDetailsQuery({date:'2026-10-08',owner_user_id:partner}));
  assert.equal(backendCredit.parseCreditCardDetailsQuery({date:'2026-10-08',offset:'50'}).offset,50);
  const dates=loadWeb('src/utils/date.ts');
  const entry=loadWeb('src/features/finance/financeEntry.ts',{'../../utils/date':dates});
  const purchaseDomain=loadWeb('src/features/finance/financeCreditPurchase.ts',{'./financeEntry':entry,'../../utils/date':dates});
  const {FinanceCreditStore}=loadWeb('src/features/finance/FinanceCreditStore.ts',{'../../utils/date':dates});
  const month=loadWeb('src/features/finance/financeMonth.ts');
  const cats=(await db.query('select * from public.finance_categories')).rows;
  const categoryName=cats.find(row=>row.id===category).name;
  const testCard={id:'card',owner_user_id:self,room_id:'ROOM',is_active:true,limit:{credit_limit_cents:'10000',used_limit_cents:'0',available_limit_cents:'10000'}};
  const draft={type:'expense',scope:'personal',amount:'2,01',title:'Mercado',categoryId:category,cardId:'card',purchaseDate:'2026-02-28'};
  const fields=purchaseDomain.createCreditPurchaseFields(draft,'ROOM',self,cats,[testCard]);
  assert.equal(fields.installment_count,1);assert.equal(fields.purchase_date,'2026-02-28');assert.equal(fields.total_amount_cents,201);
  for(const change of [{amount:'0'},{title:''},{categoryId:''},{cardId:''},{scope:'couple'},{type:'income'},{purchaseDate:'2026-02-29'},{purchaseDate:''}]) {
    assert.throws(()=>purchaseDomain.createCreditPurchaseFields({...draft,...change},'ROOM',self,cats,[testCard]));
  }
  assert.throws(()=>purchaseDomain.createCreditPurchaseFields(draft,'ROOM',partner,cats,[testCard]));
  const attempt=new purchaseDomain.CreditPurchaseAttempt();let keys=0;
  const make=()=>`key-${++keys}`;
  assert.equal(attempt.input(fields,make).idempotency_key,attempt.input(fields,make).idempotency_key);
  const changed={...fields,title:'Outra'};assert.notEqual(attempt.input(changed,make).idempotency_key,attempt.input(fields,make).idempotency_key);
  const analytic=month.financeCategoryTotals([{id:'cash',type:'expense',currency:'BRL',amount_cents:10000,category_id:category,occurred_at:'2026-10-04'}],
    [{installment_id:'purchase',amount_cents:20000,category_id:category,competence_date:'2026-10-01'},
      {installment_id:'purchase',amount_cents:20000,category_id:category,competence_date:'2026-10-01'}]);
  assert.equal(analytic[0].amount,30000n,'Purchase IDs are deduplicated');
  assert.equal(month.financeTotals([{type:'expense',currency:'BRL',amount_cents:10000,owner_user_id:self}]).balance,-10000n);

  // Targeted caches: confirm once, retain unrelated card details and resist stale GETs.
  let detailsCalls=[],summaryCalls=0;
  const summary={active_count:2,total_outstanding_cents:'0',current_invoices_due_cents:'0',future_installments_cents:'0',available_cash_cents:'0',as_of:'2026-10-08',next_due_on:null};
  const cards=[testCard,{...testCard,id:'other'}];
  const cycle={closes_on:'2026-10-08',due_on:'2026-10-15',reference_year:2026,reference_month:10};
  const fake={getCreditSummary:async()=>{summaryCalls++;return summary;},listCreditCards:async()=>cards,
    getCreditCardDetails:async id=>{detailsCalls.push(id);return {card:cards.find(c=>c.id===id),cycle,current_invoice_cents:'0',purchases:[],next_offset:null};},
    listCreditInstallments:async()=>({installments:[],next_offset:null,materialized_cards:[]})};
  const store=new FinanceCreditStore(fake,'ROOM',self);await store.ensureSummary();await store.ensureCards();
  await store.ensureDetail('card','2026-10-08');await store.ensureDetail('other','2026-10-08');
  const other=store.readDetail('other','2026-10-08').data;
  const result={purchase:{...fields,id:'p1',owner_user_id:self,card_id:'card',purchase_date:'2026-10-08'},
    limit:{credit_limit_cents:'10000',used_limit_cents:'201',available_limit_cents:'9799'},
    invoices:[{id:'inv',...cycle}],installments:[{id:'inst',invoice_id:'inv',amount_cents:201,installment_number:1}]};
  store.acceptPurchase(result);
  assert.equal(store.read().summary.total_outstanding_cents,'201');assert.equal(store.readDetail('card','2026-10-08').data.current_invoice_cents,'201');
  store.acceptPurchase(result);assert.equal(store.read().summary.total_outstanding_cents,'201','Repeated success never adds twice');
  assert.equal(store.readDetail('other','2026-10-08').data,other);
  assert.equal(detailsCalls.filter(id=>id==='other').length,1);assert.equal(store.read().cards[0].limit.available_limit_cents,'9799');
  assert.throws(()=>store.acceptPurchase({...result,purchase:{...result.purchase,owner_user_id:partner}}));

  // Real UI starts in Nós, then uses the cash and credit paths of the same composer.
  const open=()=>page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();
  const form=()=>page.locator('.finance-transaction-sheet');
  const save=()=>form().getByRole('button',{name:'Adicionar',exact:true});
  const chooseCategory=async()=>{await form().getByRole('button',{name:/Categoria /}).click();
    await page.getByRole('dialog',{name:'Selecionar categoria'}).getByRole('radio',{name:categoryName,exact:true}).click();};
  const fillPurchase=async(title,amount,date)=>{
    await form().getByLabel('Valor em reais').fill(amount);await form().getByLabel('O que foi?').fill(title);
    await chooseCategory();await require('./finance-credit-ui-navigation.cjs').chooseDate(page,date);
  };
  await open();assert.equal(await page.getByRole('radio',{name:'Cartão de crédito',exact:true}).count(),0);
  await page.getByRole('button',{name:'Fechar nova movimentação'}).click();
  assert.equal(requests.filter(r=>r.path.startsWith('/finance/card')&&r.path!=='/finance/card-shared-installments').length,0,'Nós reads only the sanitized shared projection');
  await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
  await page.getByText('Nenhum cartão cadastrado.',{exact:true}).waitFor();
  assert.equal(requests.filter(r=>r.path==='/finance/cards').length,1,'Home preview loads metadata without card details/history');
  await open();assert.equal(await page.getByRole('radio',{name:'Saldo',exact:true}).getAttribute('aria-checked'),'true');
  await page.getByRole('radio',{name:'Entrada',exact:true}).click();assert.equal(await page.getByRole('radio',{name:'Cartão de crédito',exact:true}).count(),0);
  await page.getByRole('radio',{name:'Saída',exact:true}).click();
  await form().getByLabel('Valor em reais').fill('100,00');await form().getByLabel('O que foi?').fill('Compra em dinheiro');await chooseCategory();
  await save().click();await page.getByText('Movimentação adicionada',{exact:true}).waitFor();
  assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions')),1);
  await page.locator('#finance-month-summary').getByText('R$ 100,00',{exact:true}).waitFor();
  const savingsBefore=await scalar('select count(*) as value from public.finance_savings_movements');
  await open();await page.getByRole('radio',{name:'Cartão de crédito',exact:true}).click();
  await form().getByText('Nenhum cartão cadastrado.',{exact:true}).waitFor();
  await form().getByLabel('Valor em reais').fill('200,00');await form().getByLabel('O que foi?').fill('Mercado no cartão');
  await page.getByRole('button',{name:'Adicionar cartão',exact:true}).click();
  await page.getByLabel('Nome do cartão',{exact:true}).fill('Nubank compras');await page.getByLabel(/Final do cartão/).fill('1234');
  await page.getByLabel('Limite (R$)',{exact:true}).fill('2000,00');await page.getByLabel('Fecha dia',{exact:true}).fill('08');await page.getByLabel('Vence dia',{exact:true}).fill('15');
  await page.locator('.finance-credit-form').getByRole('button',{name:'Adicionar cartão',exact:true}).click();
  await form().getByLabel('Cartão',{exact:true}).waitFor();
  assert.equal(await form().getByLabel('O que foi?').inputValue(),'Mercado no cartão');
  assert.equal(await form().getByLabel('Valor em reais').inputValue(),'200,00');
  const firstId=await scalar('select id as value from public.finance_credit_cards');
  assert.equal(await form().getByLabel('Cartão',{exact:true}).textContent(),'Nubank compras','New card is selected without losing the draft');
  await save().click();await page.getByText('Selecione a categoria da compra.',{exact:true}).waitFor();
  await chooseCategory();await require('./finance-credit-ui-navigation.cjs').chooseDate(page,'2026-10-08');
  const postsBefore=requests.filter(r=>r.method==='POST'&&r.path==='/finance/card-purchases').length;
  await form().locator('form').evaluate(form=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});
  await page.getByText('Compra adicionada ao cartão.',{exact:true}).waitFor();
  assert.equal(requests.filter(r=>r.method==='POST'&&r.path==='/finance/card-purchases').length,postsBefore+1);
  await page.locator('.finance-credit-summary').getByText('R$ 200,00',{exact:true}).waitFor();
  await page.locator('.finance-category-totals').getByText('R$ 300,00',{exact:true}).waitFor();
  await page.locator('#finance-month-summary').getByText('R$ 300,00',{exact:true}).waitFor();
  assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions')),1);
  assert.equal(await scalar('select count(*) as value from public.finance_savings_movements'),savingsBefore);
  assert.equal(await page.locator('.finance-movement-list').getByText('Mercado no cartão',{exact:true}).count(),1,'Card purchase has one entry in the unified monthly ledger');
  assert.equal(await scalar('select installment_count as value from public.finance_credit_purchases'),1);
  assert.equal(await scalar('select closes_on::text as value from public.finance_credit_invoices'),'2026-10-08');

  await openCard(page,firstId);await expandPurchases(page);
  await page.locator('.finance-credit-details__amount').filter({hasText:'R$ 200,00'}).waitFor();
  await page.locator('.finance-credit-purchases').getByText('Mercado no cartão',{exact:true}).waitFor();
  assert.ok((await page.locator('.finance-credit-limits').innerText()).includes('R$ 1.800,00'));
  await page.getByRole('button',{name:'Adicionar compra',exact:true}).click();
  assert.equal(await page.getByRole('dialog',{name:'Nova movimentação'}).count(),1,'Area opens the existing composer');
  assert.equal(await page.getByRole('radio',{name:'Cartão de crédito',exact:true}).getAttribute('aria-checked'),'true');
  assert.equal(await form().getByLabel('Cartão',{exact:true}).textContent(),'Nubank compras');
  await fillPurchase('Sem limite','2001,00','2026-10-08');await save().click();
  await page.getByText('Limite disponível insuficiente.',{exact:true}).waitFor();
  assert.equal(await form().getByLabel('O que foi?').inputValue(),'Sem limite');assert.equal(await form().getByLabel('Valor em reais').inputValue(),'2001,00');
  assert.equal(Number(await scalar('select count(*) as value from public.finance_credit_purchases')),1);
  // Response lost after commit: retry must carry the same idempotency key and create one row.
  await form().getByLabel('O que foi?').fill('Retry seguro');await form().getByLabel('Valor em reais').fill('10,00');
  purchaseFault.loseResponse=true;await save().click();await page.getByText('Resposta perdida. Tente novamente.',{exact:true}).waitFor();
  assert.equal(Number(await scalar('select count(*) as value from public.finance_credit_purchases')),2);
  await save().click();await page.getByText('Compra adicionada ao cartão.',{exact:true}).waitFor();
  const retries=requests.filter(r=>r.method==='POST'&&r.path==='/finance/card-purchases'&&r.body.title==='Retry seguro');
  assert.equal(retries.length,2);assert.equal(retries[0].body.idempotency_key,retries[1].body.idempotency_key);
  assert.equal(Number(await scalar('select count(*) as value from public.finance_credit_purchases')),2);
  await page.locator('.finance-credit-details__amount').filter({hasText:'R$ 210,00'}).waitFor();
  await page.locator('.finance-credit-purchases').getByText('Retry seguro',{exact:true}).waitFor();
  await page.locator('.finance-category-totals').getByText('R$ 310,00',{exact:true}).waitFor();
  await page.locator('#finance-month-summary').getByText('R$ 310,00',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Adicionar compra',exact:true}).click();
  await fillPurchase('Após fechamento','5,00','2026-10-09');await save().click();await page.getByText('Compra adicionada ao cartão.',{exact:true}).waitFor();
  await page.locator('.finance-credit-summary').getByText('R$ 210,00',{exact:true}).waitFor();
  await page.locator('.finance-category-totals').getByText('R$ 315,00',{exact:true}).waitFor();
  await page.locator('#finance-month-summary').getByText('R$ 315,00',{exact:true}).waitFor();
  assert.equal(await page.locator('.finance-credit-details__amount').textContent(),'R$ 210,00');
  assert.equal(await page.locator('.finance-credit-purchases').getByText('Após fechamento',{exact:true}).count(),0,'Future invoice is not the current one');
  await closeWallet(page);
  assert.equal(await page.locator('.finance-movement-list').getByText('Após fechamento',{exact:true}).count(),1,'Nubank expense follows purchase month even though the invoice closes next month');
  assert.equal(await scalar("select closes_on::text as value from public.finance_credit_invoices where id=(select invoice_id from public.finance_credit_installments where purchase_id=(select id from public.finance_credit_purchases where title='Após fechamento'))"),'2026-11-08');
  await openCard(page,firstId);await expandPurchases(page);

  fs.mkdirSync(path.join(cache,'artifacts'),{recursive:true});
  await page.getByRole('button',{name:'Adicionar compra',exact:true}).click();
  for(const [width,height,theme]of[[320,568,'light'],[375,812,'dark'],[393,851,'light']]) {
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.appearance=theme,theme);
    await form().getByLabel('Valor em reais').fill('1,00');await form().getByLabel('O que foi?').fill('Tela pequena');
    await save().scrollIntoViewIfNeeded();const box=await form().boundingBox();
    assert.ok(box.width<=width&&box.y>=0&&box.y+box.height<=height+1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await form().getByLabel('Data da compra').scrollIntoViewIfNeeded();
    const dateBox=await form().getByLabel('Data da compra').boundingBox();
    const buttonBox=await save().boundingBox();
    assert.ok(dateBox.y+dateBox.height<=buttonBox.y,'Date can be reached above the sticky submit footer');
    await page.screenshot({path:path.join(cache,`artifacts/purchase-${width}-${theme}.png`)});
  }
  // Simulate the reduced visual viewport exposed while the mobile keyboard is open.
  await page.setViewportSize({width:375,height:812});
  await page.evaluate(()=>{Object.defineProperty(window.visualViewport,'height',{configurable:true,value:480});window.visualViewport.dispatchEvent(new Event('resize'));});
  await form().getByLabel('O que foi?').fill('Com teclado');await save().scrollIntoViewIfNeeded();
  const keyboardBox=await form().boundingBox();
  assert.ok(keyboardBox.y>=0&&keyboardBox.y+keyboardBox.height<=480+1,'Composer fits above the keyboard');
  await page.screenshot({path:path.join(cache,'artifacts/purchase-keyboard.png')});
  await page.evaluate(()=>{delete window.visualViewport.height;window.visualViewport.dispatchEvent(new Event('resize'));});
  await page.getByRole('button',{name:'Fechar nova movimentação'}).click();await closeWallet(page);
  // Archived cards remain analytical; only active own cards are selectable.
  const second=await card(100000,25,5);const archived=await card(100000,8,15);
  await scalar('select public.archive_finance_credit_card($1) as value',[archived.id]);
  await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await open();
  await page.getByRole('radio',{name:'Cartão de crédito',exact:true}).click();
  await form().getByLabel('Cartão',{exact:true}).click();
  const picker=page.getByRole('dialog',{name:'Selecionar cartão',exact:true});await picker.getByRole('radio').nth(1).waitFor();
  assert.equal(await picker.locator(`[data-card-id="${archived.id}"]`).count(),0);
  await picker.locator(`[data-card-id="${second.id}"]`).click();
  await fillPurchase('Outro cartão','2,00','2026-10-20');await save().click();await page.getByText('Compra adicionada ao cartão.',{exact:true}).waitFor();
  assert.equal(await scalar("select card_id::text as value from public.finance_credit_purchases where title='Outro cartão'"),second.id);
  await page.getByRole('button',{name:'Mês anterior',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.finance-category-totals')===null);
  assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions')),1);
  assert.equal(await scalar('select count(*) as value from public.finance_savings_movements'),savingsBefore);
  assert.deepEqual(browserErrors,[]);

  // Real bounded queries, composite relation names and RLS isolation (including archived history).
  const constraints=(await db.query("select conname from pg_constraint where conrelid in ('public.finance_credit_purchases'::regclass,'public.finance_credit_installments'::regclass)")).rows.map(row=>row.conname);
  assert.ok(constraints.includes('finance_credit_purchases_card_id_owner_user_id_fkey'));
  assert.ok(constraints.includes('finance_credit_installments_purchase_id_card_id_fkey'));
  const query={room_id:'ROOM',from:'2026-10-01',to:'2026-11-01',limit:2,offset:0};
  const first=await model.listPurchases(query,self);assert.equal(first.purchases.length,2);assert.equal(first.next_offset,2);
  const next=await model.listPurchases({...query,offset:2},self);assert.equal(next.purchases.length,2);assert.equal(next.next_offset,null);
  assert.equal(new Set([...first.purchases,...next.purchases].map(row=>row.id)).size,4);
  assert.equal((await model.listPurchases({...query,room_id:'OTHER'},self)).purchases.length,0);
  await identity(partner);assert.equal((await model.listPurchases(query,partner)).purchases.length,0);
  await assert.rejects(()=>model.getDetails(firstId,'2026-10-08',partner),error=>error.code==='P0002');
  await assert.rejects(()=>purchase(firstId,1,1,'partner-attempt'),error=>error.code==='P0002');
  await identity(outsider);assert.equal((await model.listPurchases(query,outsider)).purchases.length,0);
  await identity(self);
  for(let index=0;index<52;index++) await purchase(second.id,1,1,`page-${index}`,'2026-10-20');
  const detail=await model.getDetails(second.id,'2026-10-20',self);
  assert.equal(detail.purchases.length,50);assert.equal(detail.next_offset,50);
  const more=await model.getDetails(second.id,'2026-10-20',self,50);
  assert.equal(more.purchases.length,3);assert.equal(more.next_offset,null);
  assert.equal(new Set([...detail.purchases,...more.purchases].map(row=>row.installment_id)).size,53);
  await scalar('select public.archive_finance_credit_card($1) as value',[second.id]);
  assert.equal((await model.listPurchases({...query,limit:200},self)).purchases.filter(row=>row.card_id===second.id).length,53);
  console.log('PASS: Stage 3 real UI/API/DB — default cash, Meu-only credit, active owner selection, nested card creation preserves draft, mandatory category, 1x, exact dates/cycles, invoice/limit/summary/category updates, unchanged cash/savings, double-submit and lost-response retry, limit errors preserve draft, shared composer, targeted caches, pagination/query allowlists/RLS/archive history and 320/375/393px light/dark/keyboard');
  console.log(`Screenshots: ${path.join(cache,'artifacts')}`);
}
module.exports = { run };
if(require.main===module) {
  process.env.FINANCE_CREDIT_PURCHASE_UI='1';
  require('./finance-credit-ui-checks.cjs');
}
