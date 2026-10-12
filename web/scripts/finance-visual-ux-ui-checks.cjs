const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {self}=require('./finance-credit-check-helpers.cjs');
const {openCard,closeWallet,chooseCard}=require('./finance-credit-ui-navigation.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,url,cache})=>{
 const {db,scalar,identity,card,category}=fixture;
 const out=path.join(cache,'artifacts');fs.mkdirSync(out,{recursive:true});
 await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 const only=await card();await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 assert.equal(await page.getByText('Ver todos',{exact:true}).count(),0);await openCard(page,only.id);assert.equal(await page.getByRole('dialog',{name:'Cartões',exact:true}).count(),0);await closeWallet(page);
 const second=await card(),third=await card();
 const rule=await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[only.id,'Academia - Total Pass com nome maior para validar a largura',category,8990,'2026-10-08',8,'ux-academy']);
 await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[only.id,'YouTube Premium',category,1690,'2026-10-08',8,'ux-youtube']);
 await db.exec('reset role');
 await db.query("insert into public.finance_categories(code,name,type) values('ux-long','Categoria com nome bastante comprido para duas linhas','expense'),('ux-uber','Uber','expense')");await identity(self);
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 const deck=()=>page.locator('.finance-credit-mini-deck'),front=()=>deck().locator('[data-depth="0"]');
 await front().waitFor();const selected=await front().getAttribute('data-card-id');
 await deck().locator('[data-depth="1"]').click({force:true,position:{x:35,y:10}});assert.equal(await page.getByRole('dialog',{name:'Detalhes do cartão',exact:true}).count(),0);assert.equal(await front().getAttribute('data-card-id'),selected);
 await page.emulateMedia({reducedMotion:'no-preference'});await front().scrollIntoViewIfNeeded();const box=await front().boundingBox();
 await page.mouse.move(box.x+box.width*.8,box.y+80);await page.mouse.down();await page.mouse.move(box.x+box.width*.3,box.y+80,{steps:9});await page.mouse.up();
 await page.waitForTimeout(290);assert.notEqual(await front().getAttribute('data-card-id'),selected);assert.equal(await page.getByRole('dialog',{name:'Detalhes do cartão',exact:true}).count(),0,'Drag never opens details');
 await front().click();await page.getByRole('dialog',{name:'Detalhes do cartão',exact:true}).waitFor();await closeWallet(page);
 const openForm=async()=>{await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();await page.getByRole('dialog',{name:'Nova movimentação',exact:true}).waitFor();};
 for(const theme of ['light','dark'])for(const width of [320,375,393,768]){
  await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width,height:480});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);
  await openForm();const form=page.getByRole('dialog',{name:'Nova movimentação',exact:true});
  await form.getByRole('radio',{name:'Cartão de crédito',exact:true}).click();await chooseCard(page,only.id);await form.getByRole('switch',{name:'Gasto fixo',exact:true}).click();
  await form.getByRole('button',{name:/^Categoria/}).click();const picker=page.getByRole('dialog',{name:'Selecionar categoria',exact:true});
  const cells=await picker.locator('[role="radio"]').evaluateAll(elements=>elements.slice(0,4).map(e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};}));
  assert.ok(Math.abs(cells[0].y-cells[1].y)<1);assert.ok(cells[1].x>cells[0].x);assert.ok(cells[2].y>cells[0].y);assert.ok(cells.every(c=>c.h>=44));
  assert.equal(await picker.evaluate(e=>e.scrollWidth>e.clientWidth),false);await picker.getByRole('radio',{name:'Uber',exact:true}).waitFor();
  await picker.screenshot({path:path.join(out,`ux-categories-${theme}-${width}.png`)});
  await picker.getByRole('radio',{name:'Categoria com nome bastante comprido para duas linhas',exact:true}).click();await picker.waitFor({state:'hidden'});
  await form.getByRole('button',{name:/^Categoria/}).click();await picker.getByRole('radio',{name:'Categoria com nome bastante comprido para duas linhas',exact:true}).waitFor();assert.equal(await picker.getByRole('radio',{name:'Categoria com nome bastante comprido para duas linhas',exact:true}).getAttribute('aria-checked'),'true');
  await picker.getByRole('button',{name:'Fechar categorias',exact:true}).click();await picker.waitFor({state:'hidden'});
  const before=await form.locator('.bottom-sheet__header').boundingBox();await form.locator('.bottom-sheet__body').evaluate(e=>e.scrollTop=e.scrollHeight);
  const after=await form.locator('.bottom-sheet__header').boundingBox(),body=await form.locator('.bottom-sheet__body').boundingBox();assert.ok(Math.abs(before.y-after.y)<1);assert.ok(body.y>=after.y+after.height-1);
  assert.equal(await form.locator('.bottom-sheet__header').evaluate(e=>e.contains(document.elementFromPoint(e.getBoundingClientRect().x+50,e.getBoundingClientRect().y+30))),true);await form.screenshot({path:path.join(out,`ux-header-${theme}-${width}.png`)});
  await form.getByRole('button',{name:'Data de início',exact:true}).click();const calendar=page.getByRole('dialog',{name:'Selecionar data de início',exact:true});
  const day=calendar.locator('[aria-pressed="true"][data-date]');await day.waitFor();const square=await day.evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return{w:r.width,h:r.height,r:s.borderRadius};});assert.equal(square.r,'12px');assert.ok(Math.abs(square.w-square.h)<8);
  assert.equal(await calendar.locator('[aria-current="date"]').count(),1);await day.focus();await day.press('ArrowRight');assert.equal(await calendar.locator('.finance-calendar__days').evaluate(e=>e.contains(document.activeElement)),true);
  await calendar.getByRole('button',{name:'Próximo mês do calendário',exact:true}).click();await calendar.getByRole('button',{name:'Mês anterior do calendário',exact:true}).click();await calendar.screenshot({path:path.join(out,`ux-calendar-${theme}-${width}.png`)});
  await calendar.getByRole('button',{name:'Hoje',exact:true}).click();await calendar.waitFor({state:'hidden'});await form.getByRole('button',{name:'Fechar nova movimentação',exact:true}).click();await form.waitFor({state:'hidden'});
  await openCard(page,only.id);const detail=page.getByRole('dialog',{name:'Detalhes do cartão',exact:true});await detail.locator('.finance-credit-commitments summary').filter({hasText:'Recorrentes'}).click();
  const row=detail.locator('.finance-credit-recurring-row').filter({hasText:'Academia - Total Pass'});await row.waitFor();const layout=await row.evaluate(e=>{const t=e.querySelector('.finance-credit-commitment-row').getBoundingClientRect(),a=e.querySelector('.finance-credit-recurring-actions').getBoundingClientRect();return{width:t.width,bottom:t.bottom,actionTop:a.top};});assert.ok(layout.width>=Math.min(width,560)*.55);assert.ok(layout.actionTop>=layout.bottom-1,JSON.stringify(layout));assert.equal(await detail.evaluate(e=>e.scrollWidth>e.clientWidth),false);
  assert.equal(await row.getByRole('button',{name:'Cancelar recorrência',exact:true}).isVisible(),true);
  const contrast=await row.locator('.button--secondary').evaluate(e=>{const s=getComputedStyle(e),lum=value=>value.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0),a=lum(s.color),b=lum(s.backgroundColor);return(Math.max(a,b)+.05)/(Math.min(a,b)+.05);});assert.ok(contrast>=4.5,'Recurring action text contrast');
  await row.scrollIntoViewIfNeeded();await detail.screenshot({path:path.join(out,`ux-recurring-${theme}-${width}.png`)});await closeWallet(page);
 }
 // Actual AppShell keeps the Finance instance/state through three other main tabs.
 await page.setViewportSize({width:393,height:851});await page.emulateMedia({reducedMotion:'no-preference'});
 await page.getByRole('button',{name:'Próximo mês',exact:true}).click();await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).click();
 await page.waitForTimeout(180);await page.evaluate(()=>window.scrollTo(0,120));await page.waitForTimeout(30);
 const scroll=await page.evaluate(()=>window.scrollY),instance=await page.locator('[data-finance-instance]').getAttribute('data-finance-instance');const network=requests.length;
 for(const name of ['Início','Memórias','Agenda','Perfil']){
  await page.getByRole('link',{name,exact:true}).click();await page.getByRole('link',{name:'Finanças',exact:true}).click();
  await page.waitForTimeout(210);assert.equal(await page.locator('[data-finance-instance]').getAttribute('data-finance-instance'),instance);assert.equal(await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).getAttribute('aria-checked'),'true');await page.locator('#finance-month-summary').getByText(/novembro de 2026/i).waitFor();assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-scroll)<2,'Finance scroll restored');
  assert.equal(await page.locator('.app-tab-swipe__current .page-transition').evaluate(e=>Number(getComputedStyle(e).opacity)),1);
 }
 for(const name of ['Memórias','Agenda','Perfil','Finanças'])await page.getByRole('link',{name,exact:true}).click();
 await page.waitForTimeout(210);assert.equal(await page.locator('[data-finance-instance]').getAttribute('data-finance-instance'),instance,'Finance survives multiple intermediate tabs');assert.equal(await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).getAttribute('aria-checked'),'true');
 assert.equal(requests.length,network,'Cached tab return does not refetch financial data');
 await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('link',{name:'Início',exact:true}).click();await page.getByRole('link',{name:'Finanças',exact:true}).click();assert.equal(await page.locator('[data-finance-instance]').getAttribute('data-finance-instance'),instance);
 await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await page.getByRole('button',{name:'Mês anterior',exact:true}).click();await openCard(page,only.id);
 await page.locator('.finance-credit-commitments summary').filter({hasText:'Recorrentes'}).click();await page.getByRole('button',{name:'Acompanhar em Programados: YouTube Premium',exact:true}).click();const adopt=page.getByRole('dialog',{name:'Acompanhar como gasto fixo?',exact:true});await adopt.getByRole('button',{name:'Vincular a Programados',exact:true}).click();await adopt.waitFor({state:'hidden'});await page.getByRole('button',{name:'Já foi pago?: YouTube Premium',exact:true}).waitFor();
 await openCard(page,only.id);await page.locator('.finance-credit-commitments summary').filter({hasText:'Recorrentes'}).click();await page.locator('.finance-credit-recurring-row').filter({hasText:'Academia - Total Pass'}).getByRole('button',{name:'Cancelar recorrência',exact:true}).click();await page.getByRole('dialog',{name:'Cancelar assinatura?',exact:true}).getByRole('button',{name:'Cancelar recorrência',exact:true}).click();assert.equal(await scalar('select is_active value from public.finance_credit_recurring_rules where id=$1',[rule.rule.id]),false);await closeWallet(page);
 assert.equal(await page.getByText('Ver todos',{exact:true}).count(),0);assert.deepEqual(browserErrors,[]);
 console.log('PASS: direct front details/1-3 cards/rear inert/drag suppression/swipe; 2-column category/long name/Uber/selection; square calendar/today/keyboard/months; fixed header and scroll; recurring full-width/actions/adopt/cancel; real AppShell Home/Memories/Agenda/Profile return preserves Finance/month/scope/no extra fetch; 320/375/393/768 light/dark and reduced motion.');
};
if(require.main===module){process.env.FINANCE_VISUAL_UX_UI='1';require('./finance-credit-ui-checks.cjs');}
