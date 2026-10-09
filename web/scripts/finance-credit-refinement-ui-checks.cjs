const {openCard,closeWallet,closeDetail,cardMenu,detail}=require('./finance-credit-ui-navigation.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { self, partner, denied } = require('./finance-credit-check-helpers.cjs');
async function cacheChecks(loadWeb) {
 const dates=loadWeb('src/utils/date.ts');
 assert.equal(dates.dateKeyInTimeZone('2026-10-09T02:00:00Z','America/Manaus'),'2026-10-08');
 const { FinanceCreditStore }=loadWeb('src/features/finance/FinanceCreditStore.ts',{'../../utils/date':dates});
 const base={room_id:'ROOM',owner_user_id:self,is_active:true,closing_day:31,due_day:5,limit:{credit_limit_cents:'100000',used_limit_cents:'10000',available_limit_cents:'90000'}};
 const cards=[{...base,id:'a'},{...base,id:'b'}], calls=[];
 const summary={active_count:2,total_outstanding_cents:'20000',current_invoices_due_cents:'20000',future_installments_cents:'0',available_cash_cents:'150000',as_of:'2026-10-08',next_due_on:'2026-11-05'};
 let fail=false;
 const service={getCreditSummary:async()=>{calls.push('summary');return summary;},listCreditCards:async()=>cards,
  getCreditCardDetails:async id=>{calls.push(`detail:${id}`);return{card:cards.find(c=>c.id===id),cycle:{closes_on:'2026-10-31',due_on:'2026-11-05'},current_invoice_cents:'10000',purchases:[],next_offset:null};},
  getCreditFuture:async id=>{calls.push(`future:${id}`);if(fail)throw Error('Falha local');return{months:[],future_installments_cents:'0',next_offset:null};},
  listCreditRecurring:async id=>{calls.push(`recurring:${id}`);return{rules:[],next_offset:null};},
  listCreditInvoices:async id=>{calls.push(`history:${id}`);return{invoices:[],next_offset:null};},
  listCreditInstallments:async()=>{calls.push('analytics');return{installments:[],next_offset:null,materialized_cards:[]};}};
 const store=new FinanceCreditStore(service,'ROOM',self);
 await store.ensureSummary();await store.ensureCards();
 for(const id of ['a','b']) {await store.ensureDetail(id,'2026-10-08');await store.ensureFuture(id,'2026-10-08');await store.ensureInvoices(id);}
 await store.ensurePeriod('2026-10-01','2026-11-01');
 const other=store.readDetail('b','2026-10-08').data;
 store.acceptSaved({...cards[0],name:'Nome editado'});
 assert.equal(store.readDetail('a','2026-10-08').data.current_invoice_cents,'10000','Metadata edit preserves warm detail');
 await store.ensureDetail('a','2026-10-08');await store.ensureDetail('b','2026-10-08');
 assert.equal(store.readDetail('b','2026-10-08').data,other);assert.equal(calls.filter(c=>c==='detail:b').length,1);
 await store.ensureInvoices('a');const historyCount=calls.filter(c=>c==='history:a').length;
 await store.ensureFuture('a','2026-10-08');
 store.acceptRecurring({id:'rule',card_id:'a',room_id:'ROOM',owner_user_id:self,is_active:false});
 await store.ensureInvoices('a');await store.ensureFuture('a','2026-10-08');await store.ensureFuture('b','2026-10-08');
 assert.equal(calls.filter(c=>c==='history:a').length,historyCount,'Rule edit does not reload history');
 assert.equal(calls.filter(c=>c==='future:b').length,1,'Other card projections stay warm');
 const cached=store.readFuture('a','2026-10-08').data;fail=true;
 await store.ensureFuture('a','2026-10-08',0,true);
 assert.equal(store.readFuture('a','2026-10-08').data,cached,'SWR/error preserves valid content');
 assert.equal(store.readFuture('a','2026-10-08').error,'Falha local'); fail=false;
 await store.ensureFuture('a','2026-10-08',0,true);assert.equal(store.readFuture('a','2026-10-08').error,null);
 const analyticCalls=calls.filter(c=>c==='analytics').length;
 store.refreshCash();await store.ensureSummary();await store.ensurePeriod('2026-10-01','2026-11-01');
 assert.equal(calls.filter(c=>c==='analytics').length,analyticCalls,'Cash refresh touches only summary');
 assert.throws(()=>store.acceptRecurring({card_id:'a',room_id:'ROOM',owner_user_id:partner}));
}
module.exports.run=async({page,fixture,requests,browserErrors,purchaseFault,cache,loadWeb,model,url})=>{
 await cacheChecks(loadWeb);
 const { db, scalar, card, purchase, identity }=fixture;
 const first=await card(200000,31,5), second=await card(200000,31,5);
 await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[first.id,'Meu Nubank','nubank','#820AD1','1234',null,200000,31,5]);
 await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[second.id,'Meu Inter','inter','#F36A13','5678',null,200000,31,5]);
 const bought=await purchase(first.id,60000,6,'refinement-six','2026-10-08');
 await purchase(second.id,30000,1,'refinement-future','2026-11-01');
 await db.query("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values('ROOM','income','Salário',160000,'2026-10-08')");
 await scalar("select public.move_finance_savings('ROOM','2026-10-01','deposit',10000,'acacacac-acac-4cac-8cac-acacacacacac') value");
 // A valid empty old cycle provides a seventh history row, with no extra debt.
 await db.exec('reset role');
 await db.query("insert into public.finance_credit_invoices(card_id,owner_user_id,reference_year,reference_month,closes_on,due_on) values($1,$2,2026,7,'2026-07-31','2026-08-05')",[first.id,self]);
 await identity(self);
 await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 const summary=page.locator('.finance-credit-summary'), after=page.locator('.finance-credit-after');
 await summary.getByText('R$ 100,00 em faturas',{exact:true}).waitFor();
 await after.getByText('R$ 1.400,00',{exact:true}).waitFor();
 assert.match(await page.locator('.finance-summary').textContent(),/1\.500,00/,'Caixinha deducted once');
 assert.equal(requests.filter(r=>r.path==='/finance/cards').length,1,'Home loads summary and wallet metadata');
 const expandedRequests=()=>requests.filter(r=>/\/future$|\/invoices$/.test(r.path)||r.path==='/finance/card-recurring').length;
 assert.equal(expandedRequests(),0);
 await page.getByRole('button',{name:'Abrir meus cartões'}).click();await openCard(page,first.id);
 await page.locator('.finance-credit-details__amount').getByText('R$ 100,00',{exact:true}).waitFor();
 await page.locator('.finance-credit-status').getByText('Aberta',{exact:true}).waitFor();
 assert.match(await page.locator('.finance-credit-details').textContent(),/Fechamento31 de out/);
 assert.equal(expandedRequests(),0,'Opening card does not preload expandable sections');
 const currentPurchases=await scalar('select jsonb_agg(to_jsonb(p) order by id) value from public.finance_credit_purchases p');
 const cardDetails=id=>requests.filter(r=>r.path===`/finance/cards/${id}`).length;
 await openCard(page,second.id);
 await page.locator('.finance-credit-details__amount').getByText('R$ 0,00',{exact:true}).waitFor();
 await openCard(page,first.id);
 await page.locator('.finance-credit-details__amount').getByText('R$ 100,00',{exact:true}).waitFor();
 assert.equal(cardDetails(first.id),1,'Returning to selected card reuses cache');
 const future=page.locator('.finance-credit-commitments').filter({has:page.locator('summary',{hasText:'Próximas faturas'})});
 await future.locator('summary').click();await future.getByText('Parcelas futuras: R$ 500,00',{exact:true}).waitFor();
 assert.equal(requests.filter(r=>r.path.endsWith('/invoices')).length,0);
 await future.locator('summary').click();
 const history=page.locator('.finance-credit-commitments').filter({has:page.locator('summary',{hasText:'Histórico de faturas'})});
 purchaseFault.failHistory=true; await history.locator('summary').click();
 await history.getByRole('alert').filter({hasText:'Histórico indisponível. Tente novamente.'}).waitFor();
 assert.equal(await page.locator('.finance-credit-details__amount').textContent(),'R$ 100,00','Local history failure leaves current invoice usable');
 await history.getByRole('button',{name:'Tentar novamente',exact:true}).click();await history.locator('li').nth(5).waitFor();
 assert.equal(await history.locator('li').count(),6);
 await history.getByRole('button',{name:'Faturas anteriores'}).click();
 await history.getByText('julho de 2026',{exact:true}).waitFor();
 assert.equal(await history.locator('li').count(),1);
 await history.getByRole('button',{name:'Mais recentes'}).click();
 await history.getByRole('button').filter({hasText:'outubro de 2026'}).click();
 const invoice=page.getByRole('dialog',{name:'Detalhes da fatura',exact:true});
 await invoice.getByText('Valor original',{exact:true}).waitFor();
 assert.match(await invoice.textContent(),/Valor pago.*0,00/);
 assert.match(await invoice.textContent(),/Restante.*100,00/);
 await invoice.getByRole('button',{name:'Voltar',exact:true}).click();
 await history.locator('summary').click();
 const recurring=page.locator('.finance-credit-commitments').filter({has:page.locator('summary',{hasText:'Recorrentes'})});
 await recurring.locator('summary').click();await recurring.getByText('Nenhuma cobrança recorrente.',{exact:true}).waitFor();
 await recurring.locator('summary').click();
 await closeWallet(page);
 // Savings and ordinary cash update the indicator immediately through existing state.
 await page.getByRole('button',{name:'Guardar dinheiro',exact:true}).click();
 const savings=page.getByRole('dialog',{name:'Guardar na Caixinha',exact:true});
 await savings.getByLabel('Valor em reais',{exact:true}).fill('100,00');
 await savings.getByRole('button',{name:'Guardar',exact:true}).click();
 await after.getByText('R$ 1.300,00',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Fechar Caixinha'}).click();
 await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();
 const composer=page.getByRole('dialog',{name:'Nova movimentação',exact:true});
 await composer.getByRole('radio',{name:/Entrada/}).click();
 await composer.getByLabel('O que foi?').fill('Extra');await composer.getByLabel('Valor em reais').fill('100,00');
 await composer.getByRole('button',{name:'Adicionar',exact:true}).click();
 await after.getByText('R$ 1.400,00',{exact:true}).waitFor();
 assert.deepEqual(await scalar('select jsonb_agg(to_jsonb(p) order by id) value from public.finance_credit_purchases p'),currentPurchases);
 // Archive is availability only. Its overdue debt stays in the summary/history.
 const archived=await card(200000,8,15), old=await purchase(archived.id,20000,1,'archived-debt','2026-09-01');
 await scalar('select public.archive_finance_credit_card($1) value',[archived.id]);
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 await summary.getByText('R$ 300,00 em faturas',{exact:true}).waitFor();
 await summary.getByText(/Vencida em.*15 de set/).waitFor();
 await page.getByRole('button',{name:'Abrir meus cartões'}).click();await openCard(page,first.id);
 await page.locator('.finance-credit-details__amount').getByText('R$ 100,00',{exact:true}).waitFor();
 assert.equal(await page.locator('.finance-credit-deck__card').count(),2);
 await closeDetail(page);await page.locator('summary').filter({hasText:'Cartões arquivados'}).click();
 await page.getByRole('button').filter({hasText:/Consultar faturas e histórico/}).click();
 await detail(page).locator('.finance-credit-details__identity').getByText(/Arquivado/).waitFor();
 assert.equal(await page.getByRole('button',{name:'Adicionar compra',exact:true}).isDisabled(),true);
 await history.locator('summary').click();await history.getByRole('button').filter({hasText:'setembro de 2026'}).click();
 await invoice.getByText('Valor original',{exact:true}).waitFor();
 await invoice.getByText('Vencida',{exact:false}).waitFor();
 await invoice.getByRole('button',{name:'Pagar fatura',exact:true}).click();
 const paying=page.getByRole('dialog',{name:'Pagar fatura',exact:true});
 await paying.getByRole('button',{name:/Pagar R/}).click();await paying.waitFor({state:'hidden'});
 await invoice.getByText(/^Paga · Vencimento/).waitFor();
 await invoice.getByRole('button',{name:'Voltar',exact:true}).click();
 await closeWallet(page);
 await summary.getByText('R$ 100,00 em faturas',{exact:true}).waitFor();
 await after.getByText('R$ 1.200,00',{exact:true}).waitFor();
 await identity(partner);await denied(()=>model.getInvoice(old.invoices[0].id,0),'P0002');await denied(()=>model.listInvoices(archived.id,0),'P0002');await identity(self);
 // Long content / large amounts / themes / viewport, then keyboard height and motion.
 await page.getByRole('button',{name:'Abrir meus cartões'}).click();await openCard(page,first.id);
 await openCard(page,first.id);
 for(const theme of ['dark','light']) for(const width of [320,375,393,768]) {
  await page.setViewportSize({width,height:812});await page.evaluate(theme=>{document.documentElement.dataset.appearance=theme;},theme);
  await cardMenu(page,'Editar cartão');
  await page.getByLabel('Nome do cartão',{exact:true}).fill('Cartão pessoal com nome longo para planejamento financeiro');
  await page.getByLabel('Limite (R$)',{exact:true}).fill(width===320?'9999,99':width===375?'99999,99':'999999,99');
  await page.getByRole('button',{name:'Salvar alterações',exact:true}).click();
  await detail(page).getByRole('heading',{name:/Cartão pessoal com nome longo/}).waitFor();
  const modal=detail(page);
  const dimensions=await modal.evaluate(e=>({scroll:e.scrollWidth,width:e.clientWidth}));assert.ok(dimensions.scroll<=dimensions.width+1,JSON.stringify({theme,width,dimensions}));
  const controls=await modal.locator('.icon-button,summary').evaluateAll(rows=>rows.map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})));
  assert.ok(controls.every(e=>e.width>=44&&e.height>=44),JSON.stringify(controls));
  const contrast=await modal.locator('.finance-credit-primary-actions > .button--secondary').evaluate(e=>{
   const style=getComputedStyle(e), rgb=value=>value.match(/[\d.]+/g).slice(0,3).map(Number);
   const luminance=value=>rgb(value).map(n=>{const s=n/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
   const a=luminance(style.color),b=luminance(style.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  }); assert.ok(contrast>=4.5,`Primary secondary action contrast ${theme}: ${contrast}`);
  assert.equal(await modal.locator('.finance-credit-skeleton').count(),0,'Warm data never flashes a skeleton');
  await modal.screenshot({path:path.join(cache,`stage6-${theme}-${width}.png`)});
  if(width!==768) {
   await page.setViewportSize({width,height:450});await cardMenu(page,'Editar cartão');
   await page.getByLabel('Nome do cartão',{exact:true}).focus();
   const sheet=page.getByRole('dialog',{name:'Editar cartão',exact:true});assert.ok((await sheet.boundingBox()).height<=450);
   await page.getByRole('button',{name:'Voltar aos cartões'}).click();
  }
  // Restore just the name for the next iteration.
  await cardMenu(page,'Editar cartão');await page.getByLabel('Nome do cartão',{exact:true}).fill('Meu Nubank');
  await page.getByRole('button',{name:'Salvar alterações',exact:true}).click();await detail(page).getByRole('heading',{name:'Meu Nubank',exact:true}).waitFor();
 }
 await page.setViewportSize({width:375,height:812});await closeWallet(page);
 await page.emulateMedia({reducedMotion:'reduce'});
 // Negative amount is visible, using the existing Finance negative treatment.
 const extra=await purchase(first.id,150000,1,'negative','2026-10-08');assert.ok(extra.purchase.id);
 await page.goto(url);await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 await page.locator('.finance-credit-after.is-negative').waitFor();
 assert.match(await after.textContent(),/-/);
 await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).click();assert.equal(await summary.count(),0);
 assert.deepEqual(browserErrors,[]);
 console.log('Etapa 6 UI/API/DB: R$100 atuais + R$500 futuras; após R$1400; caixa/Caixinha, histórico 6/página, badges, arquivados, privacidade, cache/SWR, 320/375/393/768 claro/escuro, teclado e reduced motion OK.');
};
if(require.main===module){process.env.FINANCE_CREDIT_REFINEMENT_UI='1';require('./finance-credit-ui-checks.cjs');}
