// Regression for the monthly ledger and visual interactions; integrations have dedicated checks.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {self,partner}=require('./finance-credit-check-helpers.cjs');
const {closeWallet,detail,chooseCard}=require('./finance-credit-ui-navigation.cjs');
const {deckGestures}=require('./finance-credit-deck-ui-gestures.cjs');
module.exports.run=async({page,fixture,requests,browserErrors,cache,url,setUser})=>{
 const {db,scalar,card,purchase,category,identity}=fixture;
 const seed=fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/seeds/finance_uber.sql'),'utf8');
 await db.exec('reset role');await db.exec(seed);await db.exec(seed);await identity(self);
 const uber=await scalar("select id value from public.finance_categories where room_id is null and code='uber'");
 assert.equal(Number(await scalar("select count(*) value from public.finance_categories where room_id is null and code='uber'")),1);
 await assert.rejects(db.query(seed),'Authenticated clients still cannot modify the system catalog');
 await setUser(partner);const secret=await card(2000000,31,5);await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[secret.id,'SEGREDO DO PARCEIRO','nubank','#820AD1','9999',null,2000000,31,5]);await purchase(secret.id,9999,1,'private','2026-10-04');
 await setUser(self);const cards=[await card(2000000,31,5),await card(2000000,31,5),await card(2000000,31,5)];
 const presets=[['Nubank','nubank','#820AD1'],['PicPay','picpay','#21C25E'],['Inter','inter','#F36A13']];
 for(let i=0;i<cards.length;i++)await scalar('select public.edit_finance_credit_card($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[cards[i].id,...presets[i],'1234',null,2000000,31,5]);
 await db.query("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,occurred_at,category_id) values('ROOM','income','personal','Salário',250000,'2026-10-04',null),('ROOM','expense','personal','Uber em saldo',2961,'2026-10-04',$1)",[uber]);
 await purchase(cards[0].id,5000,1,'ledger-market','2026-10-04',category,'Mercado');
 await purchase(cards[0].id,30000,3,'ledger-shoes','2026-09-04',category,'Tênis');
 await scalar('select public.create_finance_credit_recurring($1,$2,$3,$4,$5,$6,$7) value',[cards[0].id,'Netflix',category,3990,'2026-10-01',8,'ledger-netflix']);
 await scalar("select public.create_finance_fixed_expense('ROOM','personal','Internet', $1,5000,5,'2026-10-01') value",[category]);
 await page.emulateMedia({reducedMotion:'no-preference'});await page.goto(url);await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
 const main=()=>page.locator('.finance-movement-list'),summary=()=>page.locator('#finance-month-summary'),sheet=()=>page.getByRole('dialog',{name:'Resumo do mês',exact:true});
 await summary().getByText('+ R$ 2.280,49',{exact:true}).waitFor();
 assert.equal(await main().locator('li').count(),5);
 await main().getByText('Nubank · Recorrente · 01 de out. de 2026',{exact:true}).waitFor();
 await main().getByText('Nubank · 2/3 · 01 de out. de 2026',{exact:true}).waitFor();
 assert.equal(await page.getByText('SEGREDO DO PARCEIRO',{exact:true}).count(),0);
 assert.equal(requests.filter(r=>/^\/finance\/cards\/[^/]+$/.test(r.path)&&r.path!='/finance/cards/summary').length,0,'No individual card reads to populate ledger');
 assert.equal(requests.filter(r=>r.path==='/finance/card-installments').length,1,'One aggregated period request');
 const out=path.join(cache,'artifacts');fs.mkdirSync(out,{recursive:true});
 const centered=async list=>{
  const rows=await list.locator('.finance-transaction').evaluateAll(rows=>rows.map(el=>{
   const r=el.getBoundingClientRect(),i=el.querySelector('.finance-transaction__icon').getBoundingClientRect(),a=el.querySelector('.finance-transaction__amount').getBoundingClientRect(),d=el.querySelector('.finance-transaction__details').getBoundingClientRect();
   return{h:r.height,ic:i.top+i.height/2,ac:a.top+a.height/2,rc:r.top+r.height/2,left:a.left,detailsRight:d.right,overflow:el.scrollWidth>el.clientWidth};
  }));
  assert.ok(rows.every(r=>r.h<100&&Math.abs(r.ic-r.rc)<1&&Math.abs(r.ac-r.rc)<1&&r.left>=r.detailsRight+4&&!r.overflow),JSON.stringify(rows));
 };
 const swipeFrames=async(deck,count)=>{
  await deck.scrollIntoViewIfNeeded();const front=deck.locator('[data-depth="0"]'),id=await front.getAttribute('data-card-id'),box=await front.boundingBox();
  const cdp=await page.context().newCDPSession(page);
  await deck.evaluate((root,id)=>{
   const from=root.querySelector(`[data-card-id="${id}"]`),target=root.querySelector('[data-depth="1"]');window.__deckFrames=[];window.__deckDone=false;
   document.addEventListener('pointerup',()=>{const start=performance.now();const frame=()=>{
    const a=getComputedStyle(from),m=new DOMMatrixReadOnly(a.transform),next=target&&new DOMMatrixReadOnly(getComputedStyle(target).transform);
    window.__deckFrames.push({connected:from===root.querySelector(`[data-card-id="${id}"]`),x:m.m41,y:m.m42,scale:m.m11,opacity:Number(a.opacity),visibility:a.visibility,nextY:next?.m42,phase:root.dataset.motion});
    if(performance.now()-start<400)requestAnimationFrame(frame);else window.__deckDone=true;
   };requestAnimationFrame(frame);},{once:true,capture:true});
  },id);
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=6;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-110*i/6,y}]});await page.waitForTimeout(12);}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForFunction(()=>window.__deckDone);
  const frames=await page.evaluate(()=>window.__deckFrames);await cdp.detach();
  assert.ok(frames.every(f=>f.connected&&f.opacity>=.99),'Stable keys and no fade-zero/remount');
  assert.ok(frames.some(f=>f.x< -20&&f.y< -2),'Outgoing card curves toward the back');
  assert.ok(frames.some(f=>f.nextY< -.1)&&Math.abs(frames.at(-1).nextY)<1,'Incoming card advances gradually');
  for(let i=1;i<frames.length;i++)assert.ok(Math.abs(frames[i].x-frames[i-1].x)<Math.max(70,box.width*.4),'No transform teleport at reorder');
  assert.equal(frames.at(-1).phase,undefined);assert.ok(Math.abs(frames.at(-1).x)<1);
  if(count<4)assert.equal(frames.at(-1).visibility,'visible');
  assert.equal(await deck.locator('[data-card-id]:not([aria-hidden="true"])').count(),Math.min(3,count));
 };
 for(const theme of ['light','dark'])for(const width of [320,375,393,768]){
  await page.setViewportSize({width,height:851});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);await centered(main());
  await main().screenshot({path:path.join(out,`ledger-main-${theme}-${width}.png`)});
  await summary().getByRole('button',{name:'Abrir resumo do mês'}).click();await page.waitForTimeout(300);await centered(sheet().locator('.finance-month-list'));
  assert.deepEqual(await sheet().locator('[data-movement-id]').evaluateAll(rows=>rows.map(r=>r.dataset.movementId)),await main().locator('[data-movement-id]').evaluateAll(rows=>rows.map(r=>r.dataset.movementId)));
  await sheet().screenshot({path:path.join(out,`ledger-summary-${theme}-${width}.png`)});await page.keyboard.press('Escape');await sheet().waitFor({state:'hidden'});
  await main().getByRole('button',{name:'Ver cartão: Mercado',exact:true}).click();await detail(page).getByText('Mercado',{exact:true}).waitFor();
  assert.equal(await page.getByRole('dialog',{name:'Opções da movimentação',exact:true}).count(),0,'Card movements use the existing card detail, not transaction edits');
  const limits=await detail(page).locator('.finance-credit-limits').evaluate(el=>({labels:[...el.querySelectorAll('dt')].map(n=>n.textContent),align:getComputedStyle(el).textAlign,values:[...el.querySelectorAll('dd')].map(n=>n.textContent)}));
  assert.deepEqual(limits.labels,['Limite usado','Limite disponível']);assert.equal(limits.align,'center');assert.deepEqual(limits.values,['R$ 389,90','R$ 19.610,10']);
  assert.equal(await detail(page).getByRole('progressbar',{name:'Limite utilizado'}).getAttribute('aria-valuenow'),'1.94');
  await detail(page).getByText('Limite total R$ 20.000,00',{exact:true}).waitFor();await detail(page).screenshot({path:path.join(out,`ledger-limits-${theme}-${width}.png`)});await closeWallet(page);
  await swipeFrames(page.locator('.finance-credit-mini-deck'),3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
 // Existing scheduled cash payment still materializes exactly one transaction.
 await page.getByRole('button',{name:'Já paguei: Internet',exact:true}).click();await main().getByText('Internet',{exact:true}).waitFor();
 await summary().getByText('+ R$ 2.230,49',{exact:true}).waitFor();
 // Both cash and card composers consume the real seeded category ID.
 const form=()=>page.getByRole('dialog',{name:'Nova movimentação',exact:true});
 const chooseUber=async()=>{await form().getByRole('button',{name:/Categoria/}).click();const categorySheet=page.getByRole('dialog',{name:'Selecionar categoria',exact:true});const option=categorySheet.getByRole('radio',{name:'Uber',exact:true});assert.equal(await option.locator('.lucide-car').count(),1);await option.click();await categorySheet.waitFor({state:'hidden'});};
 await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();await form().getByLabel('Valor em reais').fill('10,00');await form().getByLabel('O que foi?').fill('Uber em dinheiro');await chooseUber();await form().getByRole('button',{name:'Adicionar',exact:true}).click();await form().waitFor({state:'hidden'});
 assert.equal(await scalar("select category_id value from public.finance_transactions where title='Uber em dinheiro'"),uber);
 await page.getByRole('button',{name:'Adicionar movimentação',exact:true}).click();await form().getByLabel('Valor em reais').fill('12,34');await form().getByLabel('O que foi?').fill('Uber no cartão');await chooseUber();await form().getByRole('radio',{name:'Cartão de crédito',exact:true}).click();await chooseCard(page,cards[0].id);await form().getByRole('button',{name:'Adicionar',exact:true}).click();await form().waitFor({state:'hidden'});
 assert.equal(await scalar("select category_id value from public.finance_credit_purchases where title='Uber no cartão'"),uber);await main().getByText('Uber no cartão',{exact:true}).waitFor();assert.equal(await main().locator('li').filter({hasText:'Uber no cartão'}).locator('.lucide-car').count(),1);
 await page.locator('.finance-category-totals').getByText('R$ 51,95',{exact:true}).waitFor();await summary().getByText('+ R$ 2.208,15',{exact:true}).waitFor();
 const before=await main().locator('li').count();await main().getByRole('button',{name:'Ver cartão: Mercado',exact:true}).click();await detail(page).getByRole('button',{name:'Pagar fatura',exact:true}).click();const payment=page.getByRole('dialog',{name:'Pagar fatura',exact:true});await payment.getByRole('button',{name:/Pagar R/}).click();await payment.waitFor({state:'hidden'});await closeWallet(page);
 await summary().getByText('+ R$ 2.208,15',{exact:true}).waitFor();assert.equal(await main().locator('li').count(),before);assert.equal(await main().getByText(/Pagamento de fatura/).count(),0);
 assert.equal(Number(await scalar("select count(*) value from public.finance_transactions where source='credit_invoice_payment'")),1);
 // Five cards keep a maximum of three resting layers, with the same gesture controller.
 cards.push(await card(2000000,31,5),await card(2000000,31,5));
 for(const count of [1,2,5]){
  await db.query('update public.finance_credit_cards set is_active=(id=any($1::uuid[])) where owner_user_id=$2',[cards.slice(0,count).map(c=>c.id),self]);await page.goto(url);await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();const deck=page.locator('.finance-credit-mini-deck');await deck.waitFor();
  await deckGestures(page,deck,{preview:true,count,requests});if(count>1)await swipeFrames(deck,count);
 }
 await page.emulateMedia({reducedMotion:'reduce'});await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();const deck=page.locator('.finance-credit-mini-deck');await deck.waitFor();await deckGestures(page,deck,{preview:true,count:5,requests});assert.deepEqual(browserErrors,[]);
 console.log('PASS: used/available centered in requested order; unified cash/1x/2-3/materialized recurrence ledger and matching summary IDs; owner-only batch recurrence metadata; safe card details; Uber idempotent seed/Car/cash+card/category totals; invoice payment excluded; fixed cash regression; curved 260ms reorder/no remount/no teleport/next advance, incomplete/cancel/keyboard/1-2-3-5 cards/reduced motion; 320/375/393/768 light/dark.');
};
if(require.main===module){process.env.FINANCE_LEDGER_UI='1';require('./finance-credit-ui-checks.cjs');}
