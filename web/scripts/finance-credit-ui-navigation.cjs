const assert = require('node:assert/strict');
const detail = page => page.getByRole('dialog', {name:'Detalhes do cartão',exact:true});
async function closeDetail(page) {
 if (await detail(page).count()) {await detail(page).getByRole('button',{name:'Voltar à carteira',exact:true}).click();await detail(page).waitFor({state:'hidden'});}
}
async function openCard(page, id) {
 await closeDetail(page);
 await page.locator('.finance-credit-deck__card[data-depth="0"]').waitFor();
 if(id && await page.locator('.finance-credit-deck__card[data-depth="0"]').getAttribute('data-card-id')!==id) {
  await page.getByRole('button',{name:'Escolher cartão',exact:true}).click();
  await page.getByRole('dialog',{name:'Selecionar cartão',exact:true}).locator(`[data-card-id="${id}"]`).click();
 }
 await page.locator('.finance-credit-deck__card[data-depth="0"]').click();await detail(page).waitFor();
}
async function closeWallet(page) { await closeDetail(page);await page.getByRole('button',{name:'Fechar cartões',exact:true}).click();await page.getByRole('dialog',{name:'Cartões',exact:true}).waitFor({state:'hidden'}); }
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
module.exports={detail,closeDetail,openCard,closeWallet,expandPurchases,cardMenu,chooseCard,chooseInstallments};
