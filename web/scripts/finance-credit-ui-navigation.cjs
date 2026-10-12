const assert = require('node:assert/strict');
const detail = page => page.getByRole('dialog', {name:'Detalhes do cartão',exact:true});
async function closeDetail(page) {
 if (await detail(page).count()) {await detail(page).getByRole('button',{name:'Fechar detalhes do cartão',exact:true}).click();await detail(page).waitFor({state:'hidden'});}
}
async function openCard(page, id) {
 await closeDetail(page);
 const front=()=>page.locator('.finance-credit-mini-deck__card[data-depth="0"]');await front().waitFor();
 for(let i=0;id&&await front().getAttribute('data-card-id')!==id;i++){assert.ok(i<20,'Requested card exists in the deck');await front().focus();await front().press('ArrowLeft');}
 await front().click();await detail(page).waitFor();
}
async function closeWallet(page) { await closeDetail(page);assert.equal(await page.getByRole('dialog',{name:'Cartões',exact:true}).count(),0); }
async function expandPurchases(page) { const section=detail(page).locator('details').filter({has:page.locator('summary',{hasText:/^Compras$/})});if(!await section.getAttribute('open')) { if(!(await section.evaluate(e=>e.open))) await section.locator(':scope > summary').click(); } }
async function cardMenu(page, action) {await detail(page).getByRole('button',{name:/Opções do cartão:/}).click();await page.getByRole('dialog',{name:'Opções do cartão',exact:true}).getByRole('button',{name:action,exact:true}).click();}
async function chooseCard(page,id) {await page.locator('.finance-transaction-sheet').getByRole('button',{name:'Cartão',exact:true}).click();await page.getByRole('dialog',{name:'Selecionar cartão',exact:true}).locator(`[data-card-id="${id}"]`).click();}
async function chooseInstallments(page,count) {
 await page.locator('.finance-transaction-sheet').getByRole('button',{name:'Parcelas',exact:true}).click();
 const sheet=page.getByRole('dialog',{name:'Selecionar parcelas',exact:true});
 assert.equal(await sheet.getByRole('radio').count(),12);
 if(count<=12) await sheet.getByRole('radio',{name:`${count}x`,exact:true}).click();
 else {if(await sheet.getByRole('button',{name:'Mais parcelas',exact:true}).count()) await sheet.getByRole('button',{name:'Mais parcelas',exact:true}).click();await sheet.getByLabel('Mais parcelas',{exact:true}).fill(String(count));await sheet.getByRole('button',{name:'Selecionar parcelas',exact:true}).click();}
}
async function chooseDate(page,value) {
 const trigger=page.getByRole('dialog').filter({has:page.locator('form.finance-entry-form')}).getByRole('button',{name:/^(Data da compra|Data de início)$/});
 await trigger.click();const calendar=page.getByRole('dialog',{name:/^Selecionar data (da compra|de início)$/});
 const target=value.slice(0,7);
 for(let i=0;i<240;i++){
  const current=await calendar.locator('.finance-calendar__days button[data-date]').evaluateAll(buttons=>buttons.find(b=>!b.classList.contains('is-adjacent')).dataset.date.slice(0,7));
  if(current===target)break;
  await calendar.getByRole('button',{name:current<target?'Próximo mês do calendário':'Mês anterior do calendário',exact:true}).click();
  await calendar.locator('.finance-calendar__days').evaluate(async el=>{await new Promise(r=>setTimeout(r,220));});
 }
 await calendar.locator(`[data-date="${value}"]`).click();await calendar.waitFor({state:'hidden'});
}
module.exports={detail,closeDetail,openCard,closeWallet,expandPurchases,cardMenu,chooseCard,chooseInstallments,chooseDate};
