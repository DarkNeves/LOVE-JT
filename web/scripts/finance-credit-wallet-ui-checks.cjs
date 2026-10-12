const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {openCard,closeDetail,closeWallet,expandPurchases,cardMenu,detail}=require('./finance-credit-ui-navigation.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,cache,setFailSave})=>{
 const {scalar,purchase}=fixture;
 await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).waitFor();assert.equal(await page.locator('.finance-credit-summary').count(),0);
 await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await page.getByText('Nenhum cartão cadastrado.',{exact:true}).waitFor();
 assert.equal(requests.filter(r=>r.path==='/finance/cards').length,1,'Home loads wallet metadata for its preview');
 await page.getByRole('button',{name:'Abrir meus cartões'}).click();
 const wallet=page.getByRole('dialog',{name:'Cartões',exact:true});await wallet.getByRole('heading',{name:'Nenhum cartão cadastrado',exact:true}).waitFor();
 await wallet.getByRole('button',{name:'Adicionar cartão',exact:true}).click();
 const fill=async(name,issuer='Nubank')=>{
  await page.getByRole('radiogroup',{name:'Instituição',exact:true}).getByRole('radio',{name:issuer,exact:true}).click();
  await page.getByLabel('Nome do cartão',{exact:true}).fill(name);await page.getByLabel(/Final do cartão/).fill('1234');
  await page.getByLabel('Limite (R$)',{exact:true}).fill('2000,00');await page.getByLabel('Fecha dia',{exact:true}).fill('08');await page.getByLabel('Vence dia',{exact:true}).fill('15');
 };
 await fill('Meu Nubank');assert.deepEqual(await page.getByRole('radiogroup',{name:'Instituição',exact:true}).getByRole('radio').allTextContents(),['Nubank','PicPay','Inter','Outro']);
 await page.getByRole('button',{name:/Cor personalizada/}).click();await page.locator('.love-color-picker__custom').click();await page.getByLabel('Valor hexadecimal').fill('#FFFFFF');await page.keyboard.press('Escape');
 const save=()=>page.locator('.finance-credit-form').getByRole('button',{name:'Adicionar cartão',exact:true});
 await page.getByLabel('Limite (R$)',{exact:true}).fill('0');await save().click();await page.getByText(/Informe um limite maior/).waitFor();
 await page.getByLabel('Limite (R$)',{exact:true}).fill('2000,00');setFailSave();await save().click();await page.getByText('Falha simulada. Tente novamente.').waitFor();
 assert.equal(await page.getByLabel('Nome do cartão',{exact:true}).inputValue(),'Meu Nubank');
 const before=requests.filter(r=>r.method==='POST'&&r.path==='/finance/cards').length;
 await page.locator('.finance-credit-form').evaluate(form=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});
 await wallet.getByRole('button',{name:'Abrir detalhes de Meu Nubank',exact:true}).waitFor();
 assert.equal(requests.filter(r=>r.method==='POST'&&r.path==='/finance/cards').length,before+1);
 assert.equal(await detail(page).count(),0,'Save returns to deck');assert.equal(await page.locator('.finance-credit-details').count(),0,'No details on wallet entry');
 assert.equal(await wallet.locator('.finance-physical-card__number').count(),0);assert.equal(await wallet.locator('.finance-physical-card').getByText(/••••/).count(),0);assert.equal(await wallet.locator('.finance-physical-card__holder').textContent(),'Maria Silva');
 assert.equal(await wallet.locator('.finance-physical-card').evaluate(e=>getComputedStyle(e).color),'rgb(17, 17, 17)');
 const firstId=await scalar('select id as value from public.finance_credit_cards');assert.equal(await scalar('select color_hex as value from public.finance_credit_cards'),'#FFFFFF');
 for(const [issuer,name]of[['PicPay','Meu PicPay'],['Inter','Meu Inter'],['Outro','Outro cartão']]){
  await wallet.getByRole('button',{name:'Adicionar novo cartão',exact:true}).click();await fill(name,issuer);await save().click();await wallet.getByRole('button',{name:`Abrir detalhes de ${name}`,exact:true}).waitFor();
 }
 assert.equal(await wallet.locator('.finance-credit-deck__card').count(),4);assert.equal(requests.filter(r=>/^\/finance\/cards\/[^/]+$/.test(r.path)&&r.path!='/finance/cards/summary').length,0,'Creating and selecting deck cards never fetches details');
 await purchase(firstId,10001,3,'seed-only','2026-10-07');await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await page.getByRole('button',{name:'Abrir meus cartões'}).click();
 await openCard(page,firstId);await detail(page).locator('.finance-credit-details__amount').filter({hasText:'R$ 33,34'}).waitFor();
 assert.match(await page.locator('.finance-credit-limits').textContent(),/Limite disponívelR\$ 1\.899,99Limite usadoR\$ 100,01/);
 assert.equal(await page.getByRole('progressbar',{name:'Limite utilizado'}).getAttribute('aria-valuenow'),'5');
 await cardMenu(page,'Editar cartão');assert.equal(await page.getByLabel('Nome do cartão',{exact:true}).inputValue(),'Meu Nubank');
 await page.getByLabel('Nome do cartão',{exact:true}).fill('Nubank editado');await page.getByLabel('Fecha dia',{exact:true}).fill('25');await page.getByLabel('Vence dia',{exact:true}).fill('05');
 await page.getByRole('button',{name:'Salvar alterações',exact:true}).click();await detail(page).getByRole('heading',{name:'Nubank editado',exact:true}).waitFor();await expandPurchases(page);await page.getByText('Nenhuma compra nesta fatura.',{exact:true}).waitFor();
 const cycle=await scalar('select public.get_finance_credit_card_details($1,$2) as value',[firstId,'2026-10-08']);assert.equal(cycle.cycle.closes_on,'2026-10-25');assert.equal(cycle.cycle.due_on,'2026-11-05');assert.equal(await scalar('select closes_on::text as value from public.finance_credit_invoices where card_id=$1 order by closes_on limit 1',[firstId]),'2026-10-08');
 await detail(page).getByRole('button',{name:/Opções do cartão:/}).click();assert.equal(await page.getByRole('dialog',{name:'Opções do cartão',exact:true}).getByRole('button',{name:'Excluir cartão',exact:true}).count(),0);await page.keyboard.press('Escape');
 await cardMenu(page,'Arquivar cartão');await page.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await wallet.locator('.finance-credit-deck__card').count(),4);
 await cardMenu(page,'Arquivar cartão');await page.getByRole('button',{name:'Arquivar',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.finance-credit-deck__card').length===3);
 await openCard(page);await cardMenu(page,'Excluir cartão');await page.getByRole('button',{name:'Excluir',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.finance-credit-deck__card').length===2);
 await closeWallet(page);await page.getByText(/2 cartões na carteira/).waitFor();await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).click();assert.equal(await page.locator('.finance-credit-summary').count(),0);
 assert.equal(Number(await scalar('select count(*) as value from public.finance_credit_purchases')),1);assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions')),0);assert.deepEqual(browserErrors,[]);
 console.log('PASS: carteira vazia, +/presets/cores/prévia/titular, validação/erro/double submit, deck lazy, detalhes explícitos, edição/histórico, menu/arquivo/exclusão e Nós.');
};
