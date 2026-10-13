// Local viewport/platform simulations. These do not emulate a physical OS keyboard or WebKit engine.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {self}=require('./finance-credit-check-helpers.cjs');
module.exports.run=async({page,fixture,browserErrors,url,cache,loadWeb,controllers})=>{
 const {db,identity,card,purchase,scalar,category}=fixture;const out=path.join(cache,'artifacts');fs.mkdirSync(out,{recursive:true});
 const dates=loadWeb('src/utils/date.ts');const months=loadWeb('src/features/finance/financeChecklistMonth.ts',{'../../utils/date':dates});
 assert.equal(months.currentChecklistMonth(new Date('2026-11-01T03:59:59Z')),'2026-10-01');assert.equal(months.currentChecklistMonth(new Date('2026-11-01T04:00:00Z')),'2026-11-01');
 assert.equal(months.shiftChecklistMonth('2026-12-01',1),'2027-01-01');assert.equal(months.shiftChecklistMonth('2026-01-01',-1),'2025-12-01');assert.equal(months.checklistMonthLabel('2026-10-01'),'outubro de 2026');
 const viewport=loadWeb('src/features/finance/financeSheetViewport.ts',{'react':{}});
 assert.deepEqual(JSON.parse(JSON.stringify(viewport.financeViewportMetrics(812,500,12,812,true))),{maxHeight:460,marginBottom:300,keyboardOpen:true});
 assert.deepEqual(JSON.parse(JSON.stringify(viewport.financeViewportMetrics(500,500,0,812,true))),{maxHeight:460,marginBottom:0,keyboardOpen:true});
 assert.equal(viewport.financeViewportMetrics(812,812,0,812,true).keyboardOpen,false);
 assert.equal(viewport.financeViewportMetrics(812,500,0,812,true,59).maxHeight,441);
 await identity(self);const credit=await card();const one=await purchase(credit.id,20000,1,'round-single','2026-10-06',category,'Compra 1x');await purchase(credit.id,30100,3,'round-installments','2026-10-07',category,'Parcelada');
 await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[credit.id,'Assinatura recorrente',category,1690,'2026-10-08',8,'round-recurring']);
 await scalar('select public.create_finance_shared_credit_purchase($1,$2,$3,$4,$5,$6,$7,$8,$9) value',['ROOM',self,credit.id,'Compartilhada',category,1199,'2026-10-05',1,'round-shared']);
 await scalar('select public.refund_finance_credit_purchase($1,$2) value',[one.purchase.id,'round-refund']);
 await db.query("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,currency,occurred_at) select 'ROOM',case when s%2=0 then 'income' else 'expense' end,'personal','Movimento '||s,1000+s,'BRL',date '2026-10-08' from generate_series(1,15) s");
 await db.exec('reset role');await db.query("insert into public.finance_transactions(room_id,owner_user_id,type,scope,title,amount_cents,currency,occurred_at,source) values('ROOM',$1,'expense','personal','Pagamento de fatura',1000,'BRL','2026-10-08','credit_invoice_payment')",[self]);await identity(self);
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await page.locator('#finance-movements [data-movement-id]').first().waitFor();
 const raw=(await db.query("select to_jsonb(t) data from public.finance_transactions t where occurred_at>='2026-10-01' and occurred_at<'2026-11-01' and coalesce(payer_user_id,owner_user_id)=$1",[self])).rows.map(r=>r.data);
 let period;await controllers.listInstallments({query:{room_id:'ROOM',from:'2026-10-01',to:'2026-11-01',limit:'200',offset:'0'},user:{id:self}}, {json(payload){period=payload.data;},status(){return this;}},e=>{throw e;});
 const movements=loadWeb('src/features/finance/financeMonth.ts').financeAnalyticMovements(raw,period.installments);assert.ok(movements.length>5);
 const preview=page.locator('#finance-movements');assert.equal(await preview.locator('[data-movement-id]').count(),5);
 await preview.getByRole('button',{name:'Ver todos',exact:true}).click();const full=page.getByRole('dialog',{name:'Movimentações',exact:true});await full.waitFor();
 const ids=await full.locator('[data-movement-id]').evaluateAll(es=>es.map(e=>e.dataset.movementId));assert.deepEqual(ids,Array.from(movements,m=>m.id));assert.equal(new Set(ids).size,ids.length);assert.equal(await full.getByText('Pagamento de fatura',{exact:true}).count(),0);
 for(const title of ['Compra 1x','Parcelada','Assinatura recorrente','Compartilhada'])assert.ok(await full.getByText(title,{exact:true}).count()>=1);
 assert.ok((await full.innerText()).includes('Estorno'));assert.ok((await full.innerText()).includes('Recorrente'));assert.ok((await full.innerText()).includes('1/3'));
 await full.getByRole('button',{name:'Opções da movimentação: Movimento 1',exact:true}).click();await full.waitFor({state:'hidden'});
 const options=page.getByRole('dialog',{name:'Opções da movimentação',exact:true});await options.waitFor();await options.getByRole('button',{name:'Cancelar',exact:true}).click();await options.waitFor({state:'hidden'});
 await preview.getByRole('button',{name:'Ver todos',exact:true}).click();await full.waitFor();await page.goBack();await full.waitFor({state:'hidden'});assert.ok(page.url().includes('/app/finance'));
 const summary=page.locator('#finance-month-summary');const summaryText=await summary.innerText();
 // Measure spacing savings against the previous spacing, keeping exactly the same typography/data.
 await page.evaluate(()=>document.fonts.ready);const compact=await summary.evaluate(e=>e.offsetHeight);
 const legacy=await page.addStyleTag({content:'#finance-month-summary .finance-month-figures{padding:4px 2px 8px} #finance-month-summary .finance-month-figures__month{margin-bottom:10px} #finance-month-summary .finance-month-figures__totals{margin-top:14px;padding-top:12px} #finance-month-summary .finance-month-figures__hint{margin-top:8px}'});
 await page.waitForTimeout(100);const previousHeight=await summary.evaluate(e=>e.offsetHeight);const spacing=await summary.evaluate(e=>({figure:getComputedStyle(e.querySelector('.finance-month-figures')).padding,month:getComputedStyle(e.querySelector('.finance-month-figures__month')).marginBottom,totals:getComputedStyle(e.querySelector('.finance-month-figures__totals')).marginTop}));await legacy.evaluate(e=>e.remove());assert.ok(previousHeight-compact>=20,`${compact} vs ${previousHeight}: ${JSON.stringify(spacing)}`);
 const setPlatform=async platform=>page.evaluate(p=>Object.defineProperty(navigator,'userAgent',{configurable:true,value:p==='ios'?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15':'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'}),platform);
 const keyboard=async(platform,height,offset=0)=>{
  if(platform==='android')await page.setViewportSize({width:393,height});
  else await page.evaluate(({height,offset})=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>height});Object.defineProperty(visualViewport,'offsetTop',{configurable:true,get:()=>offset});visualViewport.dispatchEvent(new Event('resize'));},{height,offset});
 };
 const restore=async platform=>{
  if(platform==='android')await page.setViewportSize({width:393,height:812});
  else await page.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;visualViewport.dispatchEvent(new Event('resize'));});
 };
 const gap=async dialog=>dialog.evaluate(e=>{const cta=e.querySelector('button[type=submit]'),body=e.querySelector('.bottom-sheet__body'),r=cta.getBoundingClientRect();return{gap:visualViewport.height+visualViewport.offsetTop-r.bottom,top:r.top,bottom:r.bottom,scroll:body.scrollHeight>body.clientHeight,padding:getComputedStyle(body).paddingBottom,inline:e.style.getPropertyValue('--finance-sheet-bottom-padding'),inherited:getComputedStyle(body).getPropertyValue('--finance-sheet-bottom-padding'),height:e.style.height,margin:e.style.marginBottom};});
 const close=async dialog=>{await dialog.getByRole('button',{name:/^Fechar/}).first().click();await dialog.waitFor({state:'hidden'});};
 await page.setViewportSize({width:393,height:812});
 const cdp=await page.context().newCDPSession(page);let safeInsetsSupported=true;
 for(const platform of ['android','ios']){
  try{await cdp.send('Emulation.setSafeAreaInsets',{insets:{top:platform==='ios'?59:0,bottom:platform==='ios'?34:24,left:0,right:0}});}catch{safeInsetsSupported=false;}
  await setPlatform(platform);await page.emulateMedia({reducedMotion:'reduce'});
  for(const kind of ['checklist','transaction','fixed','card','edit']){
   let dialog,input;
   if(kind==='checklist'){await page.getByRole('button',{name:'Adicionar conta anotada',exact:true}).click();dialog=page.getByRole('dialog',{name:'Adicionar conta anotada',exact:true});input=dialog.getByRole('textbox',{name:'Valor',exact:true});}
   else if(kind==='card'){await page.getByRole('button',{name:'Adicionar cartão pela tela principal',exact:true}).click();dialog=page.getByRole('dialog',{name:'Adicionar cartão',exact:true});input=dialog.getByRole('textbox',{name:'Limite (R$)',exact:true});}
   else if(kind==='edit'){
    await preview.getByRole('button',{name:/^Opções da movimentação:/}).first().click();await page.getByRole('dialog').getByRole('button',{name:'Editar',exact:true}).click();dialog=page.getByRole('dialog',{name:'Editar movimentação',exact:true});input=dialog.getByRole('textbox',{name:'Valor em reais',exact:true});
   }else{await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();dialog=page.getByRole('dialog',{name:'Nova movimentação',exact:true});if(kind==='fixed')await dialog.getByRole('switch',{name:'Gasto fixo',exact:true}).click();input=dialog.getByRole('textbox',{name:'Valor em reais',exact:true});}
   await input.focus();await keyboard(platform,500,platform==='ios'?12:0);await page.waitForFunction(()=>document.querySelector('[role=dialog].bottom-sheet')?.style.getPropertyValue('--finance-sheet-bottom-padding')==='12px');
   await page.waitForTimeout(50);let geometry=await gap(dialog);assert.ok(geometry.gap>=-1&&geometry.gap<=25,`${platform}/${kind}: ${JSON.stringify(geometry)}`);assert.equal(geometry.padding,'12px',`${platform}/${kind}: ${JSON.stringify(geometry)}`);assert.ok(geometry.height);
   if(kind==='fixed')await dialog.getByRole('textbox',{name:'Dia do vencimento mensal',exact:true}).focus();
   else if(kind==='card')await dialog.getByRole('textbox',{name:'Vence dia',exact:true}).focus();
   else await dialog.getByRole('textbox').filter({visible:true}).last().focus();
   await page.waitForTimeout(35);geometry=await gap(dialog);assert.ok(geometry.gap>=-1&&geometry.gap<=25);
   if(kind==='card'||kind==='fixed'){assert.ok(geometry.scroll);const positions=await dialog.evaluate(e=>({input:document.activeElement.getBoundingClientRect().bottom,cta:e.querySelector('button[type=submit]').getBoundingClientRect().top}));assert.ok(positions.input<=positions.cta-4,JSON.stringify(positions));}
   await dialog.screenshot({path:path.join(out,`keyboard-${platform}-${kind}.png`)});
   await restore(platform);await page.waitForFunction(()=>!document.querySelector('[role=dialog].bottom-sheet')?.style.height);await close(dialog);
  }
  // Real AppShell global + and finance handoff; assert duration/easing for the detected platform.
  await page.emulateMedia({reducedMotion:'no-preference'});await page.getByRole('button',{name:'Adicionar',exact:true}).click();const quick=page.getByRole('dialog',{name:'Criar juntos',exact:true});await quick.waitFor();
  const css=await quick.evaluate(e=>({duration:getComputedStyle(e).animationDuration,ease:getComputedStyle(e).animationTimingFunction}));assert.equal(css.duration,platform==='ios'?'0.3s':'0.36s');if(platform==='ios')assert.equal(css.ease,'cubic-bezier(0.24, 0.68, 0.22, 1)');
  await quick.getByRole('button',{name:/Lançar gasto ou entrada/}).click();const compose=page.getByRole('dialog',{name:'Nova movimentação',exact:true});await compose.waitFor();await page.waitForTimeout(330);assert.equal(await quick.count(),0);await compose.getByRole('textbox',{name:'Valor em reais',exact:true}).focus();await keyboard(platform,500,platform==='ios'?24:0);await page.waitForTimeout(40);assert.ok((await gap(compose)).gap<=25);await restore(platform);await close(compose);
 }
 if(safeInsetsSupported)await cdp.send('Emulation.setSafeAreaInsets',{insets:{top:0,bottom:0,left:0,right:0}});
 // The summary has one transform entrance: no animated height, blur or internal translate.
 for(const theme of ['light','dark'])for(const width of [320,375,393,768]){
  await page.setViewportSize({width,height:812});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);await page.emulateMedia({reducedMotion:'no-preference'});
  await summary.getByRole('button',{name:'Abrir resumo do mês',exact:true}).click();const detail=page.getByRole('dialog',{name:'Resumo do mês',exact:true});await detail.waitFor();
  const samples=await detail.evaluate(e=>new Promise(resolve=>{const frames=[];const start=performance.now();function sample(t){const r=e.getBoundingClientRect(),p=e.querySelector('.finance-month-filter-panel');frames.push({time:t-start,height:r.height,y:r.y,inner:p.style.height,transform:getComputedStyle(p.firstElementChild).transform});if(t-start<360)requestAnimationFrame(sample);else resolve(frames);}requestAnimationFrame(sample);}));
  assert.ok(samples.length>=5);assert.ok(samples.every(s=>!s.inner&&s.transform==='none'));assert.ok(Math.max(...samples.map(s=>s.height))-Math.min(...samples.map(s=>s.height))<1,'Sheet height does not animate');
  assert.equal(await detail.evaluate(e=>getComputedStyle(e.parentElement).backdropFilter),'none');assert.equal(await detail.evaluate(e=>e.scrollWidth>e.clientWidth),false);assert.equal(await summary.evaluate(e=>e.scrollWidth>e.clientWidth),false);
  await detail.getByRole('radio',{name:'Despesas',exact:true}).click();await detail.locator('[data-summary-filter=expense]').waitFor();assert.equal(await detail.locator('.finance-month-filter-panel').evaluate(e=>e.style.height),'');await detail.screenshot({path:path.join(out,`summary-${theme}-${width}.png`)});
  await page.goBack();await detail.waitFor({state:'hidden'});await summary.screenshot({path:path.join(out,`summary-card-${theme}-${width}.png`)});
 }
 await page.emulateMedia({reducedMotion:'reduce'});await summary.getByRole('button',{name:'Abrir resumo do mês',exact:true}).click();const reduced=page.getByRole('dialog',{name:'Resumo do mês',exact:true});await reduced.waitFor();assert.equal(await reduced.evaluate(e=>getComputedStyle(e).transform),'none');await close(reduced);
 assert.equal(await summary.innerText(),summaryText);await page.getByRole('radio',{name:'Nós: ver finanças do casal'}).click();assert.equal(await page.locator('#finance-expense-checklist').count(),0);
 await page.getByRole('button',{name:'Próximo mês',exact:true}).click();await page.getByRole('button',{name:'Próximo mês',exact:true}).click();await page.locator('#finance-movements').getByText('Nenhuma movimentação do casal neste mês',{exact:true}).waitFor();assert.equal(await page.locator('#finance-movements').getByRole('button',{name:'Ver todos',exact:true}).count(),0);
 await db.query("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,currency,occurred_at) values('ROOM','income','personal','Entrada grande',$1,'BRL','2026-10-08'),('ROOM','expense','personal','Saída grande',$1,'BRL','2026-10-08')",[Number.MAX_SAFE_INTEGER]);
 await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();await summary.getByText(/90\.071\.992/).first().waitFor();
 for(const theme of ['light','dark'])for(const width of [320,375,393,768]){await page.setViewportSize({width,height:812});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);assert.equal(await summary.evaluate(e=>e.scrollWidth>e.clientWidth),false);assert.equal(await summary.locator('.finance-month-figures__totals').evaluate(e=>e.scrollWidth>e.clientWidth),false);assert.ok(await summary.locator('.finance-month-figures__totals dd').evaluateAll(es=>es.every(e=>{const range=document.createRange();range.selectNodeContents(e);return range.getClientRects().length===1;})),'Large amounts remain on one readable line');await summary.screenshot({path:path.join(out,`summary-large-${theme}-${width}.png`)});}
 assert.deepEqual(browserErrors,[]);console.log(`PASS: civil month/timezone; 5-row preview + complete ${ids.length}-source ledger/order/dedup/refund/recurring/shared/1x/installment/no invoice expense/native back; simulated Android resize+iOS overlay/pan keyboards for add/edit/fixed/card/checklist, CTA gap<=25px/scroll/restore/safe padding/insets=${safeInsetsSupported}; real AppShell global + iOS300ms/Android360ms + finance handoff; summary no height/blur/double transform/native back/reduced motion, spacing shrank ${Math.round(previousHeight-compact)}px, 320/375/393/768 light/dark + maximum financial values.`);
};
if(require.main===module){process.env.FINANCE_ROUND_UI='1';require('./finance-credit-ui-checks.cjs');}
