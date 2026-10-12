// Frame samples against the real Finance UI: motion, measured height and layout regressions.
const assert = require('node:assert/strict');
const path = require('node:path');
module.exports.run = async ({page,home,summary,cache,url}) => {
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto(url); await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
  await home.locator('.finance-credit-mini-deck').waitFor();
  const sheet=()=>page.getByRole('dialog',{name:'Resumo do mês',exact:true});
  const settle=async locator=>locator.evaluate(async el=>{
    await new Promise(r=>setTimeout(r,350));
    await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})));
  });
  const slide=async(button,label,close=false,native=false)=>{
    const frames=await button.evaluate(async(el,{label,close,native})=>{
      const start=performance.now(),frames=[];
      if(native)history.back();else el.click();
      await new Promise(resolve=>{const sample=()=>{
        const panel=[...document.querySelectorAll('[role="dialog"]')].find(e=>e.getAttribute('aria-label')===label);
        const style=panel&&getComputedStyle(panel);
        frames.push({t:performance.now()-start,present:!!panel,y:style?new DOMMatrixReadOnly(style.transform).m42:null,
          opacity:style?Number(style.opacity):null,content:panel?.querySelectorAll('input,.finance-month-list > li,.finance-physical-card').length||0});
        if(performance.now()-start<380)requestAnimationFrame(sample);else resolve();
      };requestAnimationFrame(sample);});return frames;
    },{label,close,native});
    const present=frames.filter(f=>f.present);
    assert.ok(present.length>2,JSON.stringify(frames));
    assert.ok(present.every(f=>f.opacity>=.95),'No opacity-zero flash');
    if(close){
      assert.ok(present.at(-1).y>present[0].y+30,'Exit goes down');
      assert.ok(present.every(f=>f.content>0),'Keep content until the sheet exits');
      assert.equal(frames.at(-1).present,false,'Exit completes without a stuck backdrop');
    }else{
      assert.ok(present[0].t<100,'Opening responds immediately');
      assert.ok(present[0].y>present.at(-1).y+30,'Entrance comes from below');
      assert.ok(Math.abs(present.at(-1).y)<1);
    }
    return frames;
  };
  const heights=[];
  for(const theme of ['light','dark'])for(const width of [320,375,393,768]){
    await page.setViewportSize({width,height:851});await page.evaluate(t=>document.documentElement.dataset.appearance=t,theme);
    await summary.scrollIntoViewIfNeeded();
    const compact=await summary.boundingBox();
    // Compare with the actual previous spacing, using the same text/font/viewport.
    const old=await page.addStyleTag({content:`.finance-month-figures{padding:8px 2px 16px}.finance-month-figures__month{margin-bottom:18px}.finance-month-figures__result{gap:8px}.finance-month-figures__totals{gap:14px;margin-top:24px;padding-top:18px}.finance-month-figures__totals dd{margin-top:7px}.finance-month-figures__hint{margin-top:14px}@media(max-width:340px){.finance-month-figures__totals{grid-template-columns:minmax(0,1fr);gap:16px}}`});
    const before=await summary.boundingBox();await old.evaluate(el=>el.remove());
    heights.push({theme,width,before:before.height,after:compact.height,saved:before.height-compact.height});
    assert.ok(before.height-compact.height>=40,'Summary compacted without changing typography');
    await slide(summary.getByRole('button',{name:'Abrir resumo do mês'}),'Resumo do mês');
    assert.equal(await sheet().locator('.finance-month-figures').evaluate(el=>getComputedStyle(el).animationName),'none','Only the sheet animates during opening');
    for(const [name,key] of [['Entradas','income'],['Despesas','expense'],['Tudo','all']]){
      const frames=await sheet().getByRole('radio',{name,exact:true}).evaluate(async(el)=>{
        const panel=el.closest('[role="dialog"]'),wrapper=panel.querySelector('.finance-month-filter-panel');
        const start=performance.now(),frames=[];el.click();
        await new Promise(resolve=>{const sample=()=>{
          const content=wrapper.firstElementChild,style=content&&getComputedStyle(content),matrix=style&&new DOMMatrixReadOnly(style.transform);
          frames.push({t:performance.now()-start,h:wrapper.getBoundingClientRect().height,key:content?.dataset.summaryFilter,
            x:matrix?.m41||0,y:matrix?.m42||0,opacity:Number(style?.opacity||1),scroll:panel.scrollTop});
          if(performance.now()-start<360)requestAnimationFrame(sample);else resolve();
        };requestAnimationFrame(sample);});return frames;
      });
      assert.equal(frames.at(-1).key,key);
      assert.ok(frames.some(f=>f.y<-.1),'Old content exits upward');
      assert.ok(frames.some(f=>f.key===key&&f.y>.1),'New content enters from below');
      assert.ok(frames.every(f=>Math.abs(f.x)<.1&&f.opacity>=.95),'No lateral slide or deep fade');
      const start=frames[0].h,end=frames.at(-1).h;
      assert.ok(Math.abs(end-start)>20,'Fixture exercises different measured heights');
      assert.ok(frames.some(f=>f.h>Math.min(start,end)+3&&f.h<Math.max(start,end)-3),'Height interpolates instead of snapping');
      assert.ok(frames.filter(f=>f.t>300).every(f=>Math.abs(f.h-end)<1),'Height settles');
      if(key==='income')await sheet().screenshot({path:path.join(cache,'artifacts',`presentation-income-${theme}-${width}.png`)});
    }
    const rows=await sheet().locator('.finance-month-list > li').evaluateAll(rows=>rows.map(el=>{
      const amount=el.querySelector('.finance-transaction__amount'),details=el.querySelector('.finance-transaction__details');
      const a=amount.getBoundingClientRect(),d=details.getBoundingClientRect(),r=el.getBoundingClientRect();
      return {text:amount.textContent,h:r.height,left:a.left,right:a.right,detailsRight:d.right,center:a.top+a.height/2,rowCenter:r.top+r.height/2,
        rightGap:r.right-a.right,amountH:a.height,fontLine:parseFloat(getComputedStyle(amount).lineHeight),overflow:el.scrollWidth>el.clientWidth};
    }));
    for(const row of rows){
      assert.ok(row.left>=row.detailsRight+4,'Value has its own right-hand column');
      assert.ok(Math.abs(row.center-row.rowCenter)<1&&row.rightGap<12,'Value centers vertically in its right-hand column');
      assert.ok(row.h<90&&!row.overflow,JSON.stringify({width,row}));
      if(/9\.999,99|99\.999,99|999\.999,99/.test(row.text))assert.ok(row.amountH<row.fontLine+1,'Requested large values stay on one line');
    }
    assert.ok(rows.some(row=>row.text.includes('999.999,99')));
    const sizes=await sheet().evaluate(el=>{const w=el.querySelector('.finance-month-filter-panel'),c=el.querySelector('.finance-month-filter-content');el.scrollTop=el.scrollHeight;return{height:w.clientHeight,content:c.offsetHeight,last:c.lastElementChild.getBoundingClientRect().bottom,scroll:el.scrollTop,width:el.scrollWidth,client:el.clientWidth};});
    assert.ok(Math.abs(sizes.height-sizes.content)<2&&sizes.scroll>0&&sizes.width<=sizes.client,'Last items fit and scroll stays usable');
    await sheet().evaluate(el=>{el.scrollTop=70;el.querySelector('[role="radio"]:last-child').click();});
    await settle(sheet());
    assert.equal(await sheet().evaluate(el=>el.scrollTop),70,'Long-to-long filter does not reset scroll');
    await sheet().evaluate(el=>{el.scrollTop=0;});
    await sheet().screenshot({path:path.join(cache,'artifacts',`presentation-summary-${theme}-${width}.png`)});
    await slide(sheet().getByRole('button',{name:'Fechar',exact:true}),'Resumo do mês',true);
    const cards=await home.locator('.finance-physical-card').evaluateAll(cards=>cards.map(el=>{
      const b=el.querySelector('.finance-physical-card__bottom'),i=el.querySelector('.finance-physical-card__invoice'),r=el.getBoundingClientRect();
      return{masked:el.textContent.includes('••••'),number:!!el.querySelector('.finance-physical-card__number'),topMoney:/R\$/.test(el.querySelector('.finance-physical-card__top').textContent),inBottom:b.contains(i),belowMiddle:i.getBoundingClientRect().top>=el.querySelector('.finance-physical-card__middle').getBoundingClientRect().bottom-1,overflow:[...el.children].some(c=>{const box=c.getBoundingClientRect();return box.left<r.left-1||box.right>r.right+1||box.bottom>r.bottom+1;})||el.scrollHeight>el.clientHeight+1,ratio:r.width/r.height};
    }));
    assert.ok(cards.every(c=>!c.masked&&!c.number&&!c.topMoney&&c.inBottom&&c.belowMiddle&&!c.overflow&&c.ratio>1.55),JSON.stringify({width,cards}));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  await slide(summary.getByRole('button',{name:'Abrir resumo do mês'}),'Resumo do mês');
  await sheet().evaluate(el=>{
    const buttons=el.querySelectorAll('[role="radio"]');buttons[1].click();
    setTimeout(()=>buttons[2].click(),35);setTimeout(()=>buttons[0].click(),70);
  });
  await settle(sheet());
  assert.equal(await sheet().locator('[data-summary-filter="all"]').count(),1,'Rapid filter changes settle on the latest choice');
  const originalUrl=page.url();await slide(sheet(),'Resumo do mês',true,true);assert.equal(page.url(),originalUrl);
  for(const [name,label,closeLabel] of [['Abrir meus cartões','Cartões','Fechar cartões'],['Adicionar cartão pela tela principal','Adicionar cartão','Fechar cadastro de cartão']]){
    await slide(home.getByRole('button',{name,exact:true}),label);
    const dialog=page.getByRole('dialog',{name:label,exact:true});
    await slide(dialog.getByRole('button',{name:closeLabel,exact:true}),label,true);
  }
  await page.emulateMedia({reducedMotion:'reduce'});await page.reload();await page.getByRole('radio',{name:'Meu: ver minhas finanças'}).click();
  await summary.getByRole('button',{name:'Abrir resumo do mês'}).click();await sheet().getByRole('radio',{name:'Entradas',exact:true}).click();
  await sheet().locator('[data-summary-filter="income"]').waitFor();
  assert.ok(await sheet().evaluate(el=>el.getAnimations({subtree:true}).every(a=>a.effect.getTiming().duration===0)));
  await sheet().getByRole('button',{name:'Fechar',exact:true}).click();await sheet().waitFor({state:'hidden'});
  assert.equal(await page.locator('.finance-credit-backdrop').count(),0);
  assert.notEqual(await page.evaluate(()=>document.body.style.overflow),'hidden');
  console.log('PASS: frame-sampled filter exit/enter, real interpolated height, scroll retention, upward entrance/downward exit with content retained, native history back, wallet/+, reduced motion, right-aligned large values, physical invoice bottom/no number, eight width/theme combinations.');
  console.log('Summary height comparison (px): '+JSON.stringify(heights));
};
if(require.main===module){process.env.FINANCE_GENERAL_UI='1';require('./finance-credit-ui-checks.cjs');}
