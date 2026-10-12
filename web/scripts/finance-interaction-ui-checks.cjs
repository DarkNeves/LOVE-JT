const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {deckGestures}=require('./finance-credit-deck-ui-gestures.cjs');
const {chooseDate}=require('./finance-credit-ui-navigation.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,cache,url})=>{
 const {db,scalar,card,category}=fixture;
 const cards=[];
 for(const [issuer,color] of [['nubank','#820AD1'],['picpay','#21C25E'],['other','#FFFFFF']]){
  const c=await card(2000000,31,5);cards.push(c);
  await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[c.id,`Meu ${issuer}`,issuer,color,'1234',null,2000000,31,5]);
 }
 await db.query("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,occurred_at,category_id) values('ROOM','income','personal','Título muito longo da entrada para testar truncamento sem cobrir valor',99999999,'2026-10-04',null),('ROOM','expense','personal','Excluir com confirmação',10000,'2026-10-04',$1),('ROOM','expense','couple','Gasto compartilhado',10000,'2026-10-04',$1)",[category]);
 await scalar("select public.move_finance_savings('ROOM','2026-10-01','deposit',5000,'abcabcab-abca-4bca-8bca-abcabcabcabc') value");
 const savingsBefore=await scalar('select to_jsonb(s) value from public.finance_savings_accounts s');
 const form=()=>page.getByRole('dialog',{name:'Nova movimentação',exact:true});
 const calendar=()=>page.getByRole('dialog',{name:'Selecionar data da compra',exact:true});
 const reload=async()=>{await page.goto(url);await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await page.locator('.finance-credit-mini-deck').waitFor();};
 await page.emulateMedia({reducedMotion:'no-preference'});await reload();
 const out=path.join(cache,'artifacts');fs.mkdirSync(out,{recursive:true});
 const settle=async()=>{await page.waitForTimeout(330);};
 const options=async title=>{await page.getByRole('button',{name:`Opções da movimentação: ${title}`,exact:true}).click();return page.getByRole('dialog',{name:'Opções da movimentação',exact:true});};
 const sample=async(name,group)=>{
  const frames=await form().getByRole('radiogroup',{name:group,exact:true}).getByRole('radio',{name,exact:true}).evaluate(async el=>{
   const sheet=el.closest('[role="dialog"]'),region=sheet.querySelector('.finance-conditional-fields'),start=performance.now(),frames=[];el.click();
   await new Promise(resolve=>{const loop=()=>{const content=region.firstElementChild,style=getComputedStyle(content),m=new DOMMatrixReadOnly(style.transform);
    frames.push({t:performance.now()-start,h:region.getBoundingClientRect().height,y:m.m42,opacity:Number(style.opacity),key:content.dataset.financeFields});
    if(performance.now()-start<360)requestAnimationFrame(loop);else resolve();};requestAnimationFrame(loop);});return frames;
  });
  const first=frames[0].h,last=frames.at(-1).h;
  assert.ok(frames.some(f=>f.y<-.1)&&frames.some(f=>f.y>.1),'Coordinated upward exit and entrance: '+name);
  assert.ok(frames.every(f=>f.opacity>=.95));
  if(Math.abs(first-last)>10)assert.ok(frames.some(f=>f.h>Math.min(first,last)+2&&f.h<Math.max(first,last)-2),'Measured height interpolates: '+name);
  assert.ok(frames.filter(f=>f.t>310).every(f=>Math.abs(f.h-last)<1),'Height settles: '+name);
 };
 for(const theme of ['light','dark'])for(const width of [320,375,393,768]){
  await page.setViewportSize({width,height:851});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);
  assert.equal(await page.getByRole('button',{name:'Guardar dinheiro',exact:true}).count(),0);
  assert.equal(await page.locator('.finance-savings-card').count(),0);
  const movement=page.locator('.finance-movement-list');assert.equal(await movement.locator('.lucide-pencil,.lucide-trash-2').count(),0);
  const rows=await movement.locator('.finance-transaction').evaluateAll(rows=>rows.map(el=>{const a=el.querySelector('.finance-transaction__amount').getBoundingClientRect(),d=el.querySelector('.finance-transaction__details').getBoundingClientRect(),r=el.getBoundingClientRect();return{h:r.height,left:a.left,detailsRight:d.right,center:a.top+a.height/2,rowCenter:r.top+r.height/2,overflow:el.scrollWidth>el.clientWidth,titleWhiteSpace:getComputedStyle(el.querySelector('strong')).whiteSpace};}));
  assert.ok(rows.every(r=>r.h<90&&r.left>=r.detailsRight+4&&Math.abs(r.center-r.rowCenter)<1&&!r.overflow&&r.titleWhiteSpace==='nowrap'),JSON.stringify({width,rows}));
  await movement.screenshot({path:path.join(out,`interaction-movements-${theme}-${width}.png`)});
  const menu=await options('Excluir com confirmação');assert.equal(await menu.getByRole('button',{name:'Editar',exact:true}).count(),1);assert.equal(await menu.getByRole('button',{name:'Excluir',exact:true}).count(),1);
  assert.equal(await page.getByRole('dialog',{name:'Editar movimentação',exact:true}).count(),0,'Tap opens options first');
  await page.evaluate(()=>history.back());await menu.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();await settle();
  await form().getByLabel('Valor em reais').fill('123,45');await form().getByLabel('O que foi?').fill('Meu rascunho');
  const requestCount=requests.length;
  await sample('Do casal','Escopo da movimentação');await form().getByRole('radio',{name:'Eu',exact:true}).focus();await sample('Eu','Quem pagou?');
  assert.equal(await form().getByRole('radio',{name:'Eu',exact:true}).evaluate(el=>el===document.activeElement),true,'Keyboard focus survives the conditional replacement');
  await form().getByRole('radiogroup',{name:'Forma de pagamento',exact:true}).waitFor();
  await sample('Entrada','Tipo de movimentação');await sample('Saída','Tipo de movimentação');await sample('Só eu','Escopo da movimentação');
  assert.equal(requests.length,requestCount,'Presentation changes make no request');
  await sample('Cartão de crédito','Forma de pagamento');
  assert.equal(await form().getByLabel('Valor em reais').inputValue(),'123,45');assert.equal(await form().getByLabel('O que foi?').inputValue(),'Meu rascunho');
  assert.equal(await form().locator('input[type="date"]').count(),0,'No raw browser calendar');
  await form().getByRole('button',{name:'Cartão',exact:true}).click();const picker=page.getByRole('dialog',{name:'Selecionar cartão',exact:true});
  const pickerRows=await picker.locator('.finance-credit-picker__card').evaluateAll(rows=>rows.map(el=>({icon:!!el.querySelector('.finance-credit-picker__swatch svg'),h:el.getBoundingClientRect().height,text:el.textContent,fg:getComputedStyle(el.querySelector('.finance-credit-picker__swatch')).color})));
  assert.equal(pickerRows.length,3);assert.ok(pickerRows.every(r=>r.icon&&r.h<90&&r.text.includes('Disponível')&&!r.text.includes('••••')));
  await picker.screenshot({path:path.join(out,`interaction-picker-${theme}-${width}.png`)});
  await picker.locator(`[data-card-id="${cards[0].id}"]`).click();await picker.waitFor({state:'hidden'});
  await form().getByRole('button',{name:'Data da compra',exact:true}).click();await settle();
  assert.equal(await calendar().locator('[aria-current="date"]').getAttribute('data-date'),'2026-10-08');
  const size=await calendar().boundingBox();assert.ok(size.height<550&&size.width<=420,JSON.stringify({width,size}));
  assert.equal(await calendar().locator('[aria-pressed="true"]').getAttribute('data-date'),'2026-10-08');
  await calendar().locator('[data-date="2026-10-08"]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await calendar().locator('[data-date="2026-10-09"]').evaluate(el=>el===document.activeElement),true);
  await calendar().screenshot({path:path.join(out,`interaction-calendar-${theme}-${width}.png`)});
  const monthFrames=await calendar().getByRole('button',{name:'Próximo mês do calendário',exact:true}).evaluate(async el=>{
   const panel=el.closest('[role="dialog"]');el.click();const frames=[];await new Promise(resolve=>{const start=performance.now(),loop=()=>{const d=panel.querySelector('.finance-calendar__days');frames.push({y:new DOMMatrixReadOnly(getComputedStyle(d).transform).m42,opacity:Number(getComputedStyle(d).opacity)});if(performance.now()-start<260)requestAnimationFrame(loop);else resolve();};requestAnimationFrame(loop);});return frames;
  });assert.ok(monthFrames.some(f=>Math.abs(f.y)>.1)&&monthFrames.every(f=>f.opacity>=.95));
  await calendar().locator('[data-date="2026-11-30"]').click();await calendar().waitFor({state:'hidden'});
  assert.equal(await form().getByRole('button',{name:'Data da compra',exact:true}).getAttribute('value'),'2026-11-30');
  await form().screenshot({path:path.join(out,`interaction-composer-${theme}-${width}.png`)});
  assert.equal(await form().evaluate(el=>el.scrollWidth>el.clientWidth),false);
  await form().getByRole('button',{name:'Fechar nova movimentação',exact:true}).click();await form().waitFor({state:'hidden'});
  const deck=page.locator('.finance-credit-mini-deck');await deck.scrollIntoViewIfNeeded();
  assert.equal(await deck.evaluate(el=>getComputedStyle(el).getPropertyValue('--stack-peek').trim()),'48px');
  const peeks=await deck.locator('[data-depth="1"]').evaluate(el=>{const r=el.getBoundingClientRect(),bank=el.querySelector('.finance-physical-card__top strong').getBoundingClientRect();return{hit:el.contains(document.elementFromPoint(bank.left+10,bank.top+bank.height/2)),height:r.height};});assert.equal(peeks.hit,true,'Rear institution remains identifiable');
  await deck.screenshot({path:path.join(out,`interaction-deck-${theme}-${width}.png`)});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
 // Same editor and confirmation, including owner-only actions and preserved date.
 let menu=await options('Título muito longo da entrada para testar truncamento sem cobrir valor');await menu.getByRole('button',{name:'Editar',exact:true}).click();
 const editor=page.getByRole('dialog',{name:'Editar movimentação',exact:true});await editor.getByLabel('O que foi?').waitFor();assert.equal(await editor.getByLabel('Valor em reais').inputValue(),'999999,99');
 await editor.getByLabel('O que foi?').fill('Entrada editada');await editor.getByRole('button',{name:'Salvar alterações',exact:true}).click();await editor.waitFor({state:'hidden'});
 assert.equal(await scalar("select occurred_at::text value from public.finance_transactions where title='Entrada editada'"),'2026-10-04');
 menu=await options('Excluir com confirmação');await menu.getByRole('button',{name:'Excluir',exact:true}).click();
 let confirm=page.getByRole('dialog',{name:'Excluir movimentação',exact:true});await confirm.getByRole('button',{name:'Cancelar',exact:true}).click();await confirm.waitFor({state:'hidden'});
 assert.equal(Number(await scalar("select count(*) value from public.finance_transactions where title='Excluir com confirmação'")),1);
 menu=await options('Excluir com confirmação');await menu.getByRole('button',{name:'Excluir',exact:true}).click();await confirm.getByRole('button',{name:'Excluir',exact:true}).click();await confirm.waitFor({state:'hidden'});
 assert.equal(Number(await scalar("select count(*) value from public.finance_transactions where title='Excluir com confirmação'")),0);
 for(const count of [1,2,3]){
  await db.query('update public.finance_credit_cards set is_active=(id=any($1::uuid[]))',[cards.slice(0,count).map(c=>c.id)]);await reload();
  const deck=page.locator('.finance-credit-mini-deck');assert.equal(await deck.locator('[data-card-id]:not([aria-hidden="true"])').count(),count);
  await deckGestures(page,deck,{preview:true,count,requests});
 }
 await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();await form().getByRole('radio',{name:'Cartão de crédito',exact:true}).click();await settle();
 await chooseDate(page,'2026-02-28');assert.equal(await form().getByRole('button',{name:'Data da compra',exact:true}).getAttribute('value'),'2026-02-28');
 await chooseDate(page,'2028-02-29');assert.equal(await form().getByRole('button',{name:'Data da compra',exact:true}).getAttribute('value'),'2028-02-29');
 await form().getByRole('button',{name:'Data da compra',exact:true}).click();await page.evaluate(()=>history.back());await calendar().waitFor({state:'hidden'});assert.equal(await form().count(),1);
 await page.evaluate(()=>{Object.defineProperty(window.visualViewport,'height',{configurable:true,value:480});window.visualViewport.dispatchEvent(new Event('resize'));});await settle();const keyboard=await form().boundingBox();assert.ok(keyboard.y>=0&&keyboard.y+keyboard.height<=481);
 await form().getByRole('button',{name:'Fechar nova movimentação',exact:true}).click();await form().waitFor({state:'hidden'});
 await page.emulateMedia({reducedMotion:'reduce'});await reload();await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();await form().getByRole('radio',{name:'Do casal',exact:true}).click();await settle();
 assert.equal(await form().evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.effect.getTiming().duration>0)),false);
 await page.keyboard.press('Escape');await form().waitFor({state:'hidden'});assert.equal(await page.locator('.bottom-sheet-backdrop').count(),0);
 assert.deepEqual(await scalar('select to_jsonb(s) value from public.finance_savings_accounts s'),savingsBefore,'Savings data untouched');
 assert.deepEqual(browserErrors,[]);console.log('PASS: compact movement cards/menu/edit/confirmed delete, hidden savings with intact data, 48px stacks 1/2/3+ and native swipes, coordinated conditional fields/measured height/no requests/draft retention, icon card picker, compact calendar/today/adjacent/month animation/keyboard/29-30-31/leap/no timezone change/native back/keyboard viewport, eight widths/themes and reduced motion.');
};
if(require.main===module){process.env.FINANCE_INTERACTION_UI='1';require('./finance-credit-ui-checks.cjs');}
