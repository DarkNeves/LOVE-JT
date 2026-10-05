// Offline monthly-query, privacy, exact-total and refresh-race checks. No Supabase writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, dependencies = {}, globals = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Date, Intl, Error, URLSearchParams, queueMicrotask, ...globals,
    require(name) { assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name]; },
  }, { filename: file });
  return exports;
}
const month = load('src/features/finance/financeMonth.ts');
const storeModule = load('src/features/finance/FinanceMonthStore.ts', { './financeMonth': month });
const { createFinanceService } = load('src/services/finance.ts');
const plain = (value) => JSON.parse(JSON.stringify(value));
const selectedMonth = new Date(2026, 9, 1, 12);
const query = { room_id: 'ROOM', view: 'mine', from: '2026-10-01', to: '2026-11-01' };
const row = (id, values = {}) => ({ id, room_id: 'ROOM', owner_user_id: 'self', type: 'expense', scope: 'personal',
  title: id, category_id: null, amount_cents: 10050, currency: 'BRL', occurred_at: '2026-10-04',
  created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z', ...values });
const personal = row('own-personal');
const ownShared = row('own-shared', { scope: 'couple', type: 'income', amount_cents: 20000 });
const partnerPersonal = row('partner-personal', { owner_user_id: 'partner', amount_cents: 99999 });
const partnerShared = row('partner-shared', { owner_user_id: 'partner', scope: 'couple', amount_cents: 5050 });
const november = row('november', { occurred_at: '2026-11-01' });
const september = row('september', { occurred_at: '2026-09-30' });
const otherRoom = row('other-room', { room_id: 'OTHER', scope: 'couple' });
const allRows = [personal, ownShared, partnerPersonal, partnerShared, november, september, otherRoom];

assert.deepEqual(plain(month.financeMonthRange(selectedMonth)), { from: '2026-10-01', to: '2026-11-01' });
assert.deepEqual(plain(month.financeMonthRange(new Date(2026, 11, 1))), { from: '2026-12-01', to: '2027-01-01' });
assert.deepEqual(plain(month.financeMonthRange(new Date(2024, 1, 1))), { from: '2024-02-01', to: '2024-03-01' });
const mine = month.mergeFinanceTransactions(allRows, [], query, 'self');
assert.deepEqual(new Set(mine.map((item) => item.id)), new Set(['own-personal', 'own-shared']));
const couple = month.mergeFinanceTransactions(allRows, [], { ...query, view: 'couple' }, 'self');
assert.deepEqual(new Set(couple.map((item) => item.id)), new Set(['own-shared', 'partner-shared']));
assert.ok(!couple.some((item) => item.scope === 'personal'));
assert.equal(month.financeTotals(mine).income, 20000n);
assert.equal(month.financeTotals(mine).expense, 10050n);
assert.equal(month.financeTotals(mine).balance, 9950n);
const coupleTotals = month.financeTotals(couple);
assert.equal(coupleTotals.balance, 14950n);
assert.equal(coupleTotals.byOwner.get('self').moved, 20000n);
assert.equal(coupleTotals.byOwner.get('partner').moved, 5050n);
const huge = [row('huge1', { type: 'income', amount_cents: Number.MAX_SAFE_INTEGER }),
  row('huge2', { type: 'income', amount_cents: Number.MAX_SAFE_INTEGER }), row('expense', { amount_cents: 1 })];
assert.equal(month.financeTotals(huge).balance, 18014398509481981n, 'Totals remain exact beyond safe-number range');
assert.equal(month.formatFinanceCents(18014398509481981n), 'R$\u00a0180.143.985.094.819,81');
assert.equal(month.formatFinanceCents(-101n), '-R$\u00a01,01');
assert.equal(month.formatFinanceCents(0n), 'R$\u00a00,00');
assert.throws(() => month.financeTotals([row('float', { amount_cents: 10.5 })]));
assert.throws(() => month.financeTotals([row('other-currency', { currency: 'USD' })]));
assert.equal(month.mergeFinanceTransactions(mine, [personal], query, 'self').length, 2, 'Deduplicate saved response');

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function hookFixture() {
  const cells = [], initialized = new Set(), effects = [], cleanups = new Map(), requests = [];
  let cursor = 0, dirty = false, output;
  let props = { roomId: 'ROOM', userId: 'self', view: 'mine', selectedMonth };
  const finance = { listTransactions(input) {
    const response = deferred(); requests.push({ input, response }); return response.promise;
  } };
  const effect = (callback, dependencies) => {
    const index = cursor++;
    if (!cells[index] || dependencies.some((value, i) => value !== cells[index][i])) {
      cells[index] = dependencies;
      effects.push(() => { cleanups.get(index)?.(); cleanups.set(index, callback()); });
    }
  };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!initialized.has(index)) { initialized.add(index); cells[index] = initial; }
      return [cells[index], (value) => { const next = typeof value === 'function' ? value(cells[index]) : value;
        if (next !== cells[index]) { cells[index] = next; dirty = true; } }];
    },
    useRef(initial) { const index = cursor++; return cells[index] ??= { current: initial }; },
    useEffect: effect,
    useCallback(callback, dependencies) {
      const index = cursor++, previous = cells[index];
      if (!previous || dependencies.some((value, i) => value !== previous.dependencies[i])) cells[index] = { callback, dependencies };
      return cells[index].callback;
    },
  };
  const { useFinanceMonth } = load('src/features/finance/useFinanceMonth.ts', {
    react, '../../services/AppServicesProvider': { useAppServices: () => ({ finance }) }, './financeMonth': month,
    './FinanceMonthStore': storeModule,
  });
  function render(runEffects = true) {
    let attempts = 0;
    do {
      assert.ok(attempts++ < 20, 'No render loop'); cursor = 0; dirty = false;
      output = useFinanceMonth(props.roomId, props.userId, props.view, props.selectedMonth);
      if (runEffects) effects.splice(0).forEach((run) => run());
    } while (dirty);
  }
  render();
  return { requests, state: () => output, render,
    change(values, runEffects = true) { props = { ...props, ...values }; render(runEffects); },
    async flush() { for (let i = 0; i < 8; i++) await Promise.resolve(); render(); },
    resolve(index, rows, nextOffset = null) { requests[index].done = true; requests[index].response.resolve({ transactions: rows, next_offset: nextOffset }); },
    unmount() { cleanups.forEach((cleanup) => cleanup?.()); },
  };
}

async function main() {
  // More than a page: all requests use the same month interval and stable backend pagination.
  const manyRows = Array.from({ length: 451 }, (_, index) => row(`row-${index}`, { amount_cents: 1 }));
  const requested = [];
  const service = createFinanceService({ async get(url) {
    const params = new URL(url, 'https://offline.invalid').searchParams;
    requested.push(params);
    const offset = Number(params.get('offset'));
    return { data: { transactions: manyRows.slice(offset, offset + 200), next_offset: offset + 200 < manyRows.length ? offset + 200 : null } };
  } });
  const complete = await month.loadFinanceMonth(service, query, 'self');
  assert.equal(complete.length, 451); assert.equal(month.financeTotals(complete).expense, 451n);
  assert.deepEqual(requested.map((params) => Number(params.get('offset'))), [0, 200, 400]);
  assert.ok(requested.every((params) => params.get('from') === query.from && params.get('to') === query.to
    && params.get('view') === 'mine' && params.get('room_id') === 'ROOM' && params.get('limit') === '200'));
  await assert.rejects(month.loadFinanceMonth({ listTransactions: async () => ({ transactions: [], next_offset: 0 }) }, query, 'self'));

  const pending = (fixture, view, from = query.from) => {
    const index = fixture.requests.findIndex((request) => !request.done && request.input.view === view && request.input.from === from);
    assert.ok(index >= 0, `Pending ${view} ${from}`);
    return index;
  };
  const fixture = hookFixture();
  assert.equal(fixture.requests.length, 2, 'Warm both monthly views in parallel');
  fixture.resolve(pending(fixture, 'mine'), allRows);
  fixture.resolve(pending(fixture, 'couple'), allRows); await fixture.flush();
  assert.equal(fixture.state().ready, true); assert.equal(fixture.state().transactions.length, 2);
  fixture.change({ view: 'couple' }, false);
  assert.equal(fixture.state().ready, true, 'Cached view is ready synchronously before effects');
  assert.equal(fixture.state().transactions.length, 2);
  assert.ok(fixture.state().transactions.every((item) => item.scope === 'couple'));
  fixture.render(); assert.equal(fixture.requests.length, 2, 'Fresh tab switch has no duplicate GET');

  const saved = row('saved', { amount_cents: 99 });
  fixture.state().acceptSaved(saved); fixture.render();
  assert.equal(fixture.state().transactions.length, 2, 'Personal save never enters couple');
  fixture.change({ view: 'mine' }, false);
  assert.equal(fixture.state().ready, true);
  assert.equal(fixture.state().transactions.length, 3, 'Confirmed save appears without waiting for GET');
  assert.equal(month.financeTotals(fixture.state().transactions).expense, 10149n);
  fixture.render(); await fixture.flush();
  assert.equal(fixture.requests.length, 3, 'One background request for affected personal view');
  fixture.state().refresh(); fixture.state().refresh(); fixture.render();
  assert.equal(fixture.requests.length, 3, 'Concurrent refreshes share the pending GET');
  fixture.resolve(pending(fixture, 'mine'), allRows); await fixture.flush();
  assert.ok(fixture.state().transactions.some((item) => item.id === saved.id), 'Stale GET keeps confirmed write');
  fixture.state().refresh(); fixture.render();
  fixture.resolve(pending(fixture, 'mine'), [...allRows, saved]); await fixture.flush();
  assert.equal(fixture.state().transactions.filter((item) => item.id === saved.id).length, 1);
  fixture.state().refresh(); fixture.render();
  const failure = pending(fixture, 'mine'); fixture.requests[failure].done = true;
  fixture.requests[failure].response.reject(new Error('Offline')); await fixture.flush();
  assert.equal(fixture.state().ready, true, 'Failed background refresh retains known totals');
  assert.ok(fixture.state().error); assert.equal(fixture.state().transactions.length, 3);

  const savedShared = row('saved-shared', { scope: 'couple', type: 'income', amount_cents: 123 });
  fixture.state().acceptSaved(savedShared); fixture.render();
  assert.equal(fixture.state().transactions.length, 4);
  fixture.change({ view: 'couple' }, false);
  assert.equal(fixture.state().transactions.length, 3, 'Couple cache updates before switching');
  assert.equal(month.financeTotals(fixture.state().transactions).income, 20123n);
  fixture.render(); await fixture.flush();
  fixture.resolve(pending(fixture, 'mine'), [...allRows, saved, savedShared]); await fixture.flush();
  fixture.resolve(pending(fixture, 'couple'), allRows); await fixture.flush();
  assert.ok(fixture.state().transactions.some((item) => item.id === savedShared.id), 'Acknowledgment in Meu cannot erase confirmed write from a stale Nós GET');

  fixture.change({ selectedMonth: new Date(2026, 10, 1) }, false);
  assert.equal(fixture.state().transactions.length, 0, 'No previous month data while switching');
  fixture.render();
  fixture.change({ selectedMonth }, false);
  assert.equal(fixture.state().ready, true, 'Return to loaded month is instant');
  fixture.render();
  fixture.resolve(pending(fixture, 'couple', '2026-11-01'), [november]);
  fixture.resolve(pending(fixture, 'mine', '2026-11-01'), [november]); await fixture.flush();
  assert.ok(fixture.state().transactions.every((item) => item.occurred_at.startsWith('2026-10')));
  fixture.change({ roomId: 'OTHER', userId: 'another-user' }, false);
  assert.equal(fixture.state().transactions.length, 0, 'Identity change hides private caches synchronously');
  fixture.render(); fixture.state().acceptSaved(saved); fixture.render();
  assert.equal(fixture.state().transactions.length, 0, 'Reject saved response for another identity');
  fixture.unmount();

  const acknowledged = hookFixture();
  acknowledged.resolve(pending(acknowledged, 'mine'), []);
  acknowledged.resolve(pending(acknowledged, 'couple'), []); await acknowledged.flush();
  acknowledged.state().acceptSaved(saved); acknowledged.render(); await acknowledged.flush();
  acknowledged.resolve(pending(acknowledged, 'mine'), [saved]); await acknowledged.flush();
  acknowledged.state().refresh(); acknowledged.render();
  acknowledged.resolve(pending(acknowledged, 'mine'), []); await acknowledged.flush();
  assert.equal(acknowledged.state().transactions.length, 0, 'Acknowledged writes do not override later authoritative reads');
  acknowledged.unmount();

  // StrictMode/concurrent reads reuse the same loader; writes during old GETs queue one new GET.
  const requests = [];
  const store = new storeModule.FinanceMonthStore({ listTransactions(input) {
    const response = deferred(); requests.push({ input, response }); return response.promise;
  } }, 'ROOM', 'self');
  const first = store.ensure(query);
  assert.equal(store.ensure(query), first);
  assert.equal(requests.length, 1);
  store.acceptSaved(saved); await Promise.resolve();
  assert.equal(requests.length, 1);
  requests[0].response.resolve({ transactions: [], next_offset: null }); await first;
  assert.equal(requests.length, 2, 'One revalidation follows a write made during older GET');
  assert.equal(store.read(query).transactions.length, 1);
  requests[1].response.resolve({ transactions: [saved], next_offset: null }); await store.ensure(query);
  assert.equal(store.read(query).transactions.length, 1);
  const deletionRead = store.ensure(query, true);
  store.acceptDeleted(saved);
  assert.equal(store.read(query).transactions.length, 0, 'Delete removes list/totals before refetch');
  requests[2].response.resolve({ transactions: [saved], next_offset: null }); await deletionRead;
  assert.equal(store.read(query).transactions.length, 0, 'Stale GET cannot resurrect deleted movement');
  requests[3].response.resolve({ transactions: [], next_offset: null }); await store.ensure(query);
  assert.equal(store.read(query).transactions.length, 0);
  store.acceptDeleted(partnerShared);
  assert.equal(store.read(query).transactions.length, 0, 'Partner deletion cannot update local state');
  store.deactivate();
  const categoryTotals = month.financeCategoryTotals([
    row('cat-a', { category_id: 'food', amount_cents: 10050 }),
    row('cat-b', { category_id: 'food', amount_cents: 50 }),
    row('cat-c', { category_id: 'health', amount_cents: 9900 }),
    row('cat-income', { category_id: 'food', type: 'income', amount_cents: 999999 }),
  ]);
  assert.equal(categoryTotals[0].categoryId, 'food'); assert.equal(categoryTotals[0].amount, 10100n);
  assert.equal(categoryTotals[0].percent, 50.5); assert.equal(categoryTotals[1].amount, 9900n);
  assert.equal(month.financeCategoryTotals([]).length, 0);
  console.log('Finance month: bounded pagination, Meu/Nós privacy, exact totals, cached instant tabs, deduplicated GETs, confirmed writes and identity changes passed.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
