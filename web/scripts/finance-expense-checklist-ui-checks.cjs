const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {self,partner}=require('./finance-credit-check-helpers.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,url,cache,purchaseFault,setUser})=>{
 const {db,card,purchase,scalar}=fixture;const artifacts=path.join(cache,'artifacts');fs.mkdirSync(artifacts,{recursive:true});
 const mine=async()=>{await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await page.locator('#finance-expense-checklist').waitFor();};
 const section=()=>page.locator('#finance-expense-checklist');
 const row=title=>section().getByRole('button',{name:`Opções da conta anotada: ${title}`,exact:true});
 const check=title=>section().getByRole('checkbox',{name:new RegExp(`: ${title}$`)});
 const stats=async(expected)=>{for(let i=0;i<3;i++)await page.waitForFunction(({i,value})=>document.querySelectorAll('#finance-expense-checklist .finance-checklist__totals strong')[i]?.textContent.replace(/\s/g,'')===value,{i,value:expected[i].replace(/\s/g,'')});};
 const add=async(title,amount)=>{
  await section().getByRole('button',{name:'Adicionar conta anotada',exact:true}).click();const form=page.getByRole('dialog',{name:'Adicionar conta anotada',exact:true});
  await form.getByRole('textbox',{name:'Título',exact:true}).fill(title);await form.getByRole('textbox',{name:'Valor',exact:true}).fill(amount);
  assert.equal(await form.getByRole('textbox',{name:'Valor',exact:true}).getAttribute('inputmode'),'decimal');assert.equal(await form.getByRole('textbox').count(),2);
  await form.getByRole('button',{name:'Adicionar',exact:true}).click();await form.waitFor({state:'hidden'});await row(title.trim()).waitFor();
 };
 await mine();await section().getByText('Nenhuma conta anotada neste mês.',{exact:true}).waitFor();
 assert.equal(await section().evaluate(e=>Boolean(e.compareDocumentPosition(document.querySelector('#finance-movements'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'Checklist before Movimentações');
 const credit=await card();await purchase(credit.id,17900,1,'checklist-real-card');
 await db.query("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,currency,occurred_at) values('ROOM','expense','personal','Despesa real',119470,'BRL','2026-10-08')");
 await page.reload();await mine();await page.locator('#finance-month-summary').getByText(/1\.373,70/).first().waitFor();
 const tableNames=(await db.query("select tablename from pg_tables where schemaname='public' and tablename like 'finance_%' and tablename<>'finance_expense_checklist' order by tablename")).rows.map(r=>r.tablename);
 const finances=async()=>{const out={};for(const t of tableNames)out[t]=await scalar(`select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb) value from public.${t} t`);return JSON.stringify(out);};
 const baseline=await finances(),summaryBefore=await page.locator('#finance-month-summary').innerText(),firstMutation=requests.length;
 await add('Conta isolada','100,00');await check('Conta isolada').click();await check('Conta isolada').waitFor({state:'visible'});await stats(['R$ 100,00','R$ 100,00','R$ 0,00']);
 assert.equal(await finances(),baseline);assert.equal(await page.locator('#finance-month-summary').innerText(),summaryBefore);
 assert.ok(requests.slice(firstMutation).every(r=>r.path.startsWith('/finance/expense-checklist')),'Checklist never mutates or refreshes a financial endpoint');
 await row('Conta isolada').click();await page.getByRole('dialog',{name:'Conta anotada',exact:true}).getByRole('button',{name:'Excluir',exact:true}).click();
 const deletion=page.getByRole('dialog',{name:'Excluir conta anotada?',exact:true});await deletion.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await row('Conta isolada').count(),1);
 await row('Conta isolada').click();await page.getByRole('dialog',{name:'Conta anotada',exact:true}).getByRole('button',{name:'Excluir',exact:true}).click();await deletion.getByRole('button',{name:'Excluir',exact:true}).click();await deletion.waitFor({state:'hidden'});assert.equal(await row('Conta isolada').count(),0);
 await add('YouTube','16,90');await add('Academia','89,99');await add('Água','82.00');await stats(['R$ 188,89','R$ 0,00','R$ 188,89']);
 await check('YouTube').click();await stats(['R$ 188,89','R$ 16,90','R$ 171,99']);assert.equal(await page.getByRole('dialog').count(),0,'Checkbox never opens options');
 await check('Academia').click();await stats(['R$ 188,89','R$ 106,89','R$ 82,00']);await check('YouTube').click();await stats(['R$ 188,89','R$ 89,99','R$ 98,90']);
 assert.equal(await check('Academia').getAttribute('aria-checked'),'true');assert.equal(await row('Academia').locator('strong').evaluate(e=>getComputedStyle(e).textDecorationLine),'line-through');
 assert.deepEqual(await section().locator('[data-status]').evaluateAll(es=>es.map(e=>e.dataset.status)),['pending','pending','done']);
 const checklistRequests=requests.filter(r=>r.path.startsWith('/finance/expense-checklist')).length;
 await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).click();assert.equal(await section().count(),0);assert.equal(await page.getByText('Contas anotadas',{exact:true}).count(),0);
 await mine();await stats(['R$ 188,89','R$ 89,99','R$ 98,90']);assert.equal(requests.filter(r=>r.path.startsWith('/finance/expense-checklist')).length,checklistRequests,'Meu/Nós keeps the independent snapshot');
 await page.getByRole('button',{name:'Próximo mês',exact:true}).click();await row('Academia').waitFor();await stats(['R$ 188,89','R$ 89,99','R$ 98,90']);await page.getByRole('button',{name:'Mês anterior',exact:true}).click();
 // Rejected writes show local feedback and undo the immediate optimistic change.
 purchaseFault.failChecklistToggle=true;await check('YouTube').click();assert.equal(await check('YouTube').getAttribute('aria-checked'),'true');await section().getByRole('alert').filter({hasText:'Falha ao marcar'}).waitFor();await stats(['R$ 188,89','R$ 89,99','R$ 98,90']);assert.equal(await check('YouTube').getAttribute('aria-checked'),'false');
 await check('YouTube').click();await stats(['R$ 188,89','R$ 106,89','R$ 82,00']);await check('YouTube').click();await stats(['R$ 188,89','R$ 89,99','R$ 98,90']);
 await row('Academia').click();await page.getByRole('dialog',{name:'Conta anotada',exact:true}).getByRole('button',{name:'Editar',exact:true}).click();const edit=page.getByRole('dialog',{name:'Editar conta anotada',exact:true});
 await edit.getByRole('textbox',{name:'Título',exact:true}).fill('Academia editada');await edit.getByRole('textbox',{name:'Valor',exact:true}).fill('90,00');await edit.getByRole('button',{name:'Salvar',exact:true}).click();await edit.waitFor({state:'hidden'});
 assert.equal(await check('Academia editada').getAttribute('aria-checked'),'true');await stats(['R$ 188,90','R$ 90,00','R$ 98,90']);
 await page.reload();await mine();await check('Academia editada').waitFor();await stats(['R$ 188,90','R$ 90,00','R$ 98,90']);
 // Simulated session logout/login crosses the same owner-only database/API boundary.
 await setUser('');await page.goto(`${url}?fixtureUser=`);await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();assert.equal(await section().count(),0);
 await setUser(partner);await page.goto(`${url}?fixtureUser=${partner}`);await mine();await section().getByText('Nenhuma conta anotada neste mês.',{exact:true}).waitFor();assert.equal(await row('Academia editada').count(),0);
 await add('Conta do parceiro','1,00');await setUser(self);await page.goto(`${url}?fixtureUser=${self}`);await mine();await check('Academia editada').waitFor();assert.equal(await row('Conta do parceiro').count(),0);
 purchaseFault.failChecklistRead=true;await page.reload();await mine();await section().getByRole('alert').filter({hasText:'Anotações indisponíveis'}).waitFor();await page.locator('#finance-month-summary').getByText(/1\.373,70/).first().waitFor();
 await section().getByRole('button',{name:'Tentar novamente',exact:true}).click();await check('Academia editada').waitFor();
 // Title and amount validation use the finance parser. No duplicate submits.
 await section().getByRole('button',{name:'Adicionar conta anotada',exact:true}).click();const compose=page.getByRole('dialog',{name:'Adicionar conta anotada',exact:true});
 await compose.getByRole('textbox',{name:'Título',exact:true}).fill('A');await compose.getByRole('textbox',{name:'Valor',exact:true}).fill('0');await compose.getByRole('button',{name:'Adicionar',exact:true}).click();await compose.getByRole('alert').filter({hasText:'2 a 160'}).waitFor();
 await compose.getByRole('textbox',{name:'Título',exact:true}).fill('Conta');await compose.getByRole('button',{name:'Adicionar',exact:true}).click();await compose.getByRole('alert').filter({hasText:'maior que zero'}).waitFor();await compose.getByRole('button',{name:'Fechar',exact:true}).click();
 const long='Conta com título bastante longo para verificar leitura e alinhamento no celular '.repeat(2).slice(0,160).trim();await add(long,'90071992547409,91');
 await check(long).click();await page.waitForFunction(t=>document.querySelector(`[data-note-id="${t}"] [role=checkbox]`)?.getAttribute('aria-checked')==='true',await row(long).evaluate(e=>e.closest('li').dataset.noteId));
 for(let i=0;i<6;i++)await db.query('insert into public.finance_expense_checklist(id,title,amount_cents,competence_month) values($1,$2,$3,$4)',[crypto.randomUUID(),`Mais uma conta ${i}`,100+i,'2026-10-01']);await page.reload();await mine();await section().getByRole('button',{name:'Ver todas (10)',exact:true}).waitFor();
 assert.equal(await section().locator('[data-note-id]').count(),6);await section().getByRole('button',{name:'Ver todas (10)',exact:true}).click();assert.equal(await section().locator('[data-note-id]').count(),10);
 await page.emulateMedia({reducedMotion:'no-preference'});
 for(const theme of ['light','dark'])for(const width of [320,375,393,768]){
  await page.setViewportSize({width,height:812});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);await section().scrollIntoViewIfNeeded();await row(long).scrollIntoViewIfNeeded();
  assert.equal(await section().evaluate(e=>e.scrollWidth>e.clientWidth),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const bounds=await check(long).boundingBox();assert.ok(bounds.width>=44&&bounds.height>=44);
  const plus=await section().getByRole('button',{name:'Adicionar conta anotada',exact:true}).evaluate(e=>{const r=e.getBoundingClientRect();return{w:r.width,h:r.height,radius:getComputedStyle(e).borderRadius};});assert.equal(plus.w,44);assert.equal(plus.h,44);assert.equal(plus.radius,'50%');
  assert.equal(await row(long).evaluate(e=>e.scrollWidth>e.clientWidth),false);assert.equal(await row(long).locator('strong').evaluate(e=>getComputedStyle(e).textDecorationLine),'line-through');
  await section().screenshot({path:path.join(artifacts,`checklist-${theme}-${width}.png`)});
  await section().getByRole('button',{name:'Adicionar conta anotada',exact:true}).click();await compose.waitFor();assert.equal(await compose.evaluate(e=>e.scrollWidth>e.clientWidth),false);await compose.screenshot({path:path.join(artifacts,`checklist-composer-${theme}-${width}.png`)});await compose.getByRole('button',{name:'Fechar',exact:true}).click();await compose.waitFor({state:'hidden'});
 }
 await page.emulateMedia({reducedMotion:'reduce'});await check('YouTube').scrollIntoViewIfNeeded();await check('YouTube').click();await section().getByRole('button',{name:'Mostrar menos',exact:true}).click();
 // Civil monthly history; + deliberately returns to the current month.
 await db.query('delete from public.finance_expense_checklist');await page.reload();await mine();await section().getByText('Nenhuma conta anotada neste mês.',{exact:true}).waitFor();
 await add('YouTube','16,90');await add('Água','82,00');await check('YouTube').click();await stats(['R$ 98,90','R$ 16,90','R$ 82,00']);
 await section().getByRole('button',{name:'Próximo mês das contas anotadas',exact:true}).click();await section().getByText('Nenhuma conta anotada neste mês.',{exact:true}).waitFor();await stats(['R$ 0,00','R$ 0,00','R$ 0,00']);
 await db.query('insert into public.finance_expense_checklist(title,amount_cents,competence_month) values($1,$2,$3)',['Academia',8999,'2026-11-01']);
 await page.reload();await mine();await section().getByRole('button',{name:'Próximo mês das contas anotadas',exact:true}).click();await row('Academia').waitFor();await stats(['R$ 89,99','R$ 0,00','R$ 89,99']);
 await section().getByRole('button',{name:'Mês anterior das contas anotadas',exact:true}).click();await stats(['R$ 98,90','R$ 16,90','R$ 82,00']);await check('YouTube').click();await stats(['R$ 98,90','R$ 0,00','R$ 98,90']);
 await section().getByRole('button',{name:'Próximo mês das contas anotadas',exact:true}).click();await stats(['R$ 89,99','R$ 0,00','R$ 89,99']);await section().getByRole('button',{name:'Mês atual',exact:true}).click();await row('YouTube').waitFor();
 await section().getByRole('button',{name:'Mês anterior das contas anotadas',exact:true}).click();await section().getByText('Nenhuma conta anotada neste mês.',{exact:true}).waitFor();await add('Atual somente','1,00');
 assert.equal(await scalar("select count(*)::int value from public.finance_expense_checklist where title='Atual somente' and competence_month=date '2026-10-01'"),1);
 // A resume after Brazilian midnight rolls into a fresh month, retaining history.
 await page.evaluate(()=>{window.__financeFixtureNow=new Date('2026-12-01T04:01:00Z').getTime();window.dispatchEvent(new Event('focus'));});await section().getByText(/dezembro de 2026/i).waitFor();await section().getByText('Nenhuma conta anotada neste mês.',{exact:true}).waitFor();
 await section().getByRole('button',{name:'Mês anterior das contas anotadas',exact:true}).click();await stats(['R$ 89,99','R$ 0,00','R$ 89,99']);
 assert.deepEqual(browserErrors,[]);
 console.log('PASS: actual FinancePage CRUD; fixture totals; R$100 create+paid financial isolation; immediate checkbox/rollback; refresh/logout/login/privacy; card before Movimentações and absent in Nós; civil monthly history/empty new month/current-month-only add/rollover; October98.90-paid16.90 and November89.99 independent; local retry/parser/bounded list/long title/max amount/320/375/393/768 light+dark/reduced motion (16 captures).');
};
if(require.main===module){process.env.FINANCE_EXPENSE_CHECKLIST_UI='1';require('./finance-credit-ui-checks.cjs');}
