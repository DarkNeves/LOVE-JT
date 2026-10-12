const assert = require('node:assert/strict');

exports.deckGestures = async (page, deck, { preview, count, requests, snapshot }) => {
  const front = () => deck.locator('.finance-credit-card-stack__card[data-depth="0"]');
  const selected = () => front().getAttribute('data-card-id');
  const settle = () => deck.evaluate(async e => {
    await new Promise(resolve => { const check = () => !e.dataset.motion ? resolve() : requestAnimationFrame(check); check(); });
    await Promise.all(e.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{})));
  });
  const cdp = await page.context().newCDPSession(page);
  const drag = async (dx, dy = 0, { cancel = false, inspect = false } = {}) => {
    await front().scrollIntoViewIfNeeded();
    const box = await front().boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    const before = await front().boundingBox();
    if (inspect) await page.evaluate(() => { window.deckPointerTrace = []; for (const type of ['pointerdown','pointermove','pointercancel','pointerup']) document.addEventListener(type, event => window.deckPointerTrace.push({type, x:event.clientX, y:event.clientY, primary:event.isPrimary, button:event.button, target:event.target.closest('button')?.dataset.cardId}), {once:true}); });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 6, y: y + dy * i / 6 }] });
      await page.waitForTimeout(12);
    }
    if (inspect && count > 1) {
      const during = await front().boundingBox();
      assert.ok(Math.abs(during.x - before.x) > 20, 'Front card follows the actual touch: '+JSON.stringify(await deck.evaluate(e=>({before:window.deckPointerTrace,motion:e.dataset.motion,vars:e.getAttribute('style'),transform:getComputedStyle(e.querySelector('[data-depth="0"]')).transform,media:matchMedia('(prefers-reduced-motion: reduce)').matches})))+' '+JSON.stringify({box,before,during}));
      assert.equal(await deck.getAttribute('data-motion'), 'dragging');
      const target = await deck.locator('[data-drag-target]').evaluate(e => ({ opacity: +getComputedStyle(e).opacity, transform: getComputedStyle(e).transform }));
      assert.equal(target.opacity, 1, 'Next card remains visible without a flash');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Drag does not overflow the page');
      if (snapshot) await deck.screenshot({ path: snapshot });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
    await settle();
  };
  const initial = await selected(), ids = await deck.locator('.finance-credit-card-stack__card').evaluateAll(rows => rows.map(e => e.dataset.cardId));
  const cardRequests = () => requests.filter(r => r.path.startsWith('/finance/card')).length;
  const beforeRequests = cardRequests();
  await drag(-110, 0, { inspect: count > 1 && !await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches) });
  assert.equal(await selected(), count === 1 ? initial : ids[(ids.indexOf(initial) + 1) % count], 'Swipe left selects next');
  await drag(110); assert.equal(await selected(), initial, 'Swipe right selects previous');
  await drag(-28); assert.equal(await selected(), initial, 'Incomplete drag snaps back');
  await drag(-110, 0, { cancel: true }); assert.equal(await selected(), initial, 'Cancelled gesture preserves selection');
  if (count > 1) {
    const seen = new Set([initial]);
    for (let i = 0; i < count; i++) { await drag(-110); seen.add(await selected()); }
    assert.equal(seen.size, count, 'All cards are reachable, including beyond the three layers');
    assert.equal(await selected(), initial, 'Navigation wraps around');
    await front().focus(); await page.keyboard.press('ArrowLeft'); await settle(); await page.keyboard.press('ArrowRight'); await settle();
    assert.equal(await selected(), initial, 'Keyboard navigation also selects without opening');
  }
  // Native touch scrolling, not a synthetic wheel or scroll assignment.
  await front().scrollIntoViewIfNeeded();
  const scroll = () => deck.evaluate(e => {
    let total = window.scrollY; for (let p = e.parentElement; p; p = p.parentElement) total += p.scrollTop; return total;
  });
  const canScroll = await deck.evaluate(e => {
    for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 20) return p.scrollHeight - p.clientHeight - p.scrollTop > 40;
    if (e.closest('[role="dialog"]') || getComputedStyle(document.body).overflowY === 'hidden') return false;
    return document.documentElement.scrollHeight - innerHeight - window.scrollY > 40;
  });
  const beforeScroll = await scroll(); await drag(4, -100); await page.waitForTimeout(160);
  assert.equal(await selected(), initial, 'Vertical drag never changes the card');
  if (canScroll) assert.ok(await scroll() > beforeScroll + 10, 'Vertical touch scroll remains available');
  assert.equal(cardRequests(), beforeRequests, 'Swipes use cached cards and make no credit requests');
  assert.equal(await page.getByRole('dialog', { name: 'Detalhes do cartão', exact: true }).count(), 0);
  if (preview) {
    await deck.locator('[data-depth="1"]').count().then(async n => {
      if (n) { await deck.locator('[data-depth="1"]').click({ force: true, position: { x: 35, y: 20 } }); await settle(); }
    });
    assert.equal(await page.getByRole('dialog', { name: 'Detalhes do cartão', exact: true }).count(), 0, 'Rear taps never open details');
    await front().click();const details=page.getByRole('dialog', { name: 'Detalhes do cartão', exact: true });await details.waitFor();
    assert.equal(await page.getByRole('dialog', { name: 'Cartões', exact: true }).count(), 0, 'Front opens details without a wallet');
    await details.getByRole('button',{name:'Fechar detalhes do cartão',exact:true}).click();await details.waitFor({state:'hidden'});
  }
  await cdp.detach();
};
