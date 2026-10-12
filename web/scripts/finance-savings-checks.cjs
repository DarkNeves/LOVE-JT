// Real Finance modules with mocked transport/React, no server or real account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const jsx = (type, props) => ({ type, props }), runtime = { jsx, jsxs: jsx, Fragment: 'fragment' };
const icons = new Proxy({}, { get: (_, key) => String(key) });
function load(file, dependencies = {}, globals = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Date, Error, Intl, URLSearchParams, ...globals, require(name) {
    if (name === 'react/jsx-runtime') return runtime; if (name === 'lucide-react') return icons;
    assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name];
  } }); return exports;
}
const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === 'object'
  ? [node, ...nodes(node.props?.children)] : [];
function fixture() {
  let cursor = 0, dirty = false; const cells = [], effects = [];
  const react = { useCallback: fn => { cursor++; return fn; }, useMemo: fn => { cursor++; return fn(); },
    useId: () => `field-${cursor++}`, useRef: value => cells[cursor++] ??= { current: value },
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
      return [cells[i], value => { const next = typeof value === 'function' ? value(cells[i]) : value;
        if (next !== cells[i]) { cells[i] = next; dirty = true; } }]; },
    useEffect(fn, deps) { const i = cursor++, prev = cells[i];
      if (!prev || deps.some((v,j) => v !== prev.deps[j])) { prev?.cleanup?.(); const cell = cells[i] = { deps }; effects.push(() => { cell.cleanup = fn(); }); } },
  }; react.useLayoutEffect = react.useEffect;
  const globals = { crypto: { randomUUID }, window: { setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {}, addEventListener() {}, removeEventListener() {} },
    document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } };
  return { react, globals, render(fn, props) { let output, attempts = 0;
    do { assert.ok(++attempts < 15); dirty = false; cursor = 0; output = fn(props); effects.splice(0).forEach(run => run()); } while (dirty); return output; } };
}
const dates = load('src/utils/date.ts');
const entry = load('src/features/finance/financeEntry.ts', { '../../utils/date': dates });
const month = load('src/features/finance/financeMonth.ts');
const domain = load('../backend/src/domain/finance.ts');
const savingsDomain = load('../backend/src/domain/financeSavings.ts', { './finance': domain });
const savings = load('src/features/finance/FinanceSavingsStore.ts');
const account = { id: 'account', room_id: 'ROOM', owner_user_id: 'self', name: 'Caixinha' };
const snapshot = (balance, version = '1') => ({ account, balance_cents: String(balance), version, history: [] });
const movement = (type, cents) => ({ id: randomUUID(), savings_account_id: account.id, room_id: 'ROOM', owner_user_id: 'self',
  type, amount_cents: cents, occurred_at: '2026-10-05T12:00:00Z' });
const input = { room_id: 'ROOM', month: '2026-10-01', type: 'deposit', amount_cents: 10050, request_id: randomUUID() };
assert.equal(savingsDomain.parseFinanceSavingsMovement(input).amount_cents, 10050);
for (const change of [{ amount_cents: 1.5 }, { amount_cents: 0 }, { amount_cents: -1 }, { amount_cents: Number.MAX_SAFE_INTEGER + 1 },
  { amount_cents: '100' }, { type: 'expense' }, { owner_user_id: 'partner' }, { savings_account_id: 'other' },
  { month: '2026-13-01' }, { month: '2026-10-05' }, { request_id: 'bad' }]) {
  assert.throws(() => savingsDomain.parseFinanceSavingsMovement({ ...input, ...change }));
}
assert.throws(() => savingsDomain.parseFinanceSavingsQuery({ room_id: 'ROOM', owner_user_id: 'partner' }));
assert.equal(savings.availableFinanceBalance(100000n, 'mine', snapshot(20000)), 80000n);
assert.equal(savings.availableFinanceBalance(100000n, 'mine', snapshot(15000)), 85000n);
assert.equal(savings.availableFinanceBalance(100000n, 'couple', snapshot(20000)), 100000n);
assert.equal(savings.availableFinanceBalance(100000n, 'mine', null), undefined, 'Never show an undiscounted amount before private savings load');
assert.equal(savings.availableFinanceBalance(20000000000000000n, 'mine', snapshot('18014398509481982')), 1985601490518018n);

async function main() {
  const calls = [];
  const { createFinanceService } = load('src/services/finance.ts');
  const api = createFinanceService({ async get(url) { calls.push({ url }); return { data: snapshot(0) }; },
    async post(url, body) { calls.push({ url, body }); return { data: { snapshot: snapshot(10050), movement: movement('deposit',10050) } }; } });
  await api.getSavings('ROOM & secret'); await api.moveSavings(input);
  assert.equal(new URL(`https://test.invalid${calls[0].url}`).searchParams.get('room_id'), 'ROOM & secret');
  assert.equal(calls[1].url, '/finance/savings/movements'); assert.equal(calls[1].body.request_id, input.request_id);
  let finish, reads = 0;
  const store = new savings.FinanceSavingsStore({ getSavings() { reads++; return new Promise(resolve => { finish = resolve; }); } }, 'ROOM', 'self');
  const pending = store.ensure(); assert.equal(store.ensure(), pending); assert.equal(reads, 1);
  store.accept(snapshot(20000, '2')); finish(snapshot(0, '0')); await pending;
  assert.equal(store.read().snapshot.balance_cents, '20000', 'An old GET cannot undo a saved transfer');
  await store.ensure(); assert.equal(reads, 1, 'Successful transfer updates a warm cache without refetch');
  assert.throws(() => store.accept({ ...snapshot(1), account: { ...account, owner_user_id: 'partner' } }));

  const pageFixture = fixture(); let pageReads = 0;
  const finance = { async getSavings() { pageReads++; return snapshot(20000); } };
  const provider = { useAppServices: () => ({ finance }) };
  const hook = load('src/features/finance/useFinanceSavings.ts', { react: pageFixture.react,
    '../../services/AppServicesProvider': provider, './FinanceSavingsStore': savings }, pageFixture.globals);
  const grossRows = [{ id: 'income', room_id: 'ROOM', owner_user_id: 'self', type: 'income', scope: 'couple',
    amount_cents: 100000, currency: 'BRL', occurred_at: '2026-10-05' }];
  const pageDeps = { react: pageFixture.react,
    './financeInteraction.css': {},
    '../../components/common/nativeDialogHistory': { hasDialogHistory: () => false },
    'react-router-dom': { useLocation: () => ({ key: 'finance', pathname: '/app/finance', search: '', state: null }), useNavigate: () => () => {} },
    '../auth/SessionBootstrapProvider': { useSessionBootstrap: () => ({ userId: 'self', room: { room_id: 'ROOM' } }) },
    './financeMonth': month, './FinanceSavingsStore': savings, './useFinanceSavings': hook,
    './useFinanceCreditCards': { useFinanceCreditCards: () => ({ cards: [], archivedCards: [], summary: null, summaryError: null, store: {
      readPeriod: () => ({ installments: [], ready: true, error: null }), ensurePeriod: async () => {},
      readSharedPeriod: () => ({ installments: [], ready: true, error: null }), ensureSharedPeriod: async () => {}, refreshSharedPeriods: () => {},
      refreshCash: () => {},
    } }) },
    './FinanceCreditSummaryCard': { FinanceCreditSummaryCard: 'FinanceCreditSummaryCard' },
    './FinanceMonthSummary': { FinanceMonthSummary: 'FinanceMonthSummary' },
    './FinanceTransactionOptionsSheet': { FinanceTransactionOptionsSheet: 'FinanceTransactionOptionsSheet' },
    './useFinanceMonth': { useFinanceMonth: () => ({ ready: true, transactions: grossRows }) },
    './useFinanceFixed': { useFinanceFixed: () => ({ rows: [], ready: true }) },
    './useFinanceCategories': { useFinanceCategories: () => ({ categories: [] }) },
    '../../utils/date': dates, '../../utils/radioKeyboard': {},
  };
  for (const [file, symbol] of [['../../components/common/Button','Button'], ['../../components/common/PageHeader','PageHeader'],
    ['../../components/common/PageStatus','EmptyState'], ['../../components/motion/LoveMotion','PageTransition'], ['../home/HomeSection','HomeSection'],
    ['./FinanceTransactionSheet','FinanceTransactionSheet'], ['./FinanceToast','FinanceToast'], ['./FinanceScheduledCard','FinanceScheduledCard'],
    ['./FinanceCategoryTotalsCard','FinanceCategoryTotalsCard'], ['./FinanceDeleteSheet','FinanceDeleteSheet'], ['./FinanceSavingsCard','FinanceSavingsCard'],
    ['./financeCategoryIcons','financeCategoryIcon'], ['./openFinanceComposer','openFinanceComposer']]) {
    pageDeps[file] = new Proxy({}, { get: (_, key) => key === symbol ? symbol : String(key) });
  }
  pageDeps['./financeCategoryIcons'] = { financeCategoryIcon: () => 'category' };
  pageDeps['./openFinanceComposer'] = { openFinanceComposer: open => open() };
  const { FinancePage } = load('src/features/finance/FinancePage.tsx', pageDeps, pageFixture.globals);
  let tree = pageFixture.render(FinancePage);
  assert.equal(nodes(tree).some(n => n.type === 'FinanceSavingsCard'), false); assert.equal(pageReads, 0, 'Nós does not query private savings');
  assert.equal(nodes(tree).some(n => n.type === 'FinanceCreditSummaryCard'), false, 'Nós has no personal cards');
  const summary = output => month.financeAnalyticTotals(nodes(output).find(n => n.type === 'FinanceMonthSummary').props.movements);
  assert.equal(summary(tree).result, 100000n);
  nodes(tree).find(n => n.props?.['aria-label'] === 'Meu: ver minhas finanças').props.onClick();
  pageFixture.render(FinancePage); await new Promise(setImmediate); tree = pageFixture.render(FinancePage);
  assert.equal(nodes(tree).some(n => n.type === 'FinanceSavingsCard'), false, 'Savings card is temporarily hidden in Meu too');
  assert.ok(nodes(tree).some(n => n.type === 'FinanceCreditSummaryCard'), 'Meu contains the compact card summary');
  assert.equal(pageReads, 1, 'Savings store still loads for unchanged cash calculations');
  assert.equal(summary(tree).income, 100000n); assert.equal(summary(tree).expense, 0n);
  assert.equal(month.financeCategoryTotals(grossRows).length, 0);
  assert.equal(savings.availableFinanceBalance(100000n,'mine',snapshot(15000,'2')),85000n,'Hidden savings still participates in existing available-cash calculations');
  assert.equal(summary(tree).result, 100000n, 'Savings transfers never change the monthly result');
  assert.equal(pageReads, 1, 'Withdrawal is reflected immediately, without GET');
  const definition = { id: 'scheduled', owner_user_id: 'self', room_id: 'ROOM', title: 'Internet', amount_cents: 10000, due_day: 5 };
  const pageNode = type => nodes(tree).find(n => n.type === type);
  pageNode('FinanceScheduledCard').props.onOpenOptions(definition); tree = pageFixture.render(FinancePage);
  assert.equal(pageNode('FinanceFixedOptionsSheet').props.definition, definition);
  pageNode('FinanceFixedOptionsSheet').props.onChoose('edit', definition); tree = pageFixture.render(FinancePage);
  assert.equal(pageNode('FinanceTransactionSheet').props.isOpen, false, 'Editor waits for option popup exit');
  pageNode('FinanceFixedOptionsSheet').props.onExitComplete(); tree = pageFixture.render(FinancePage);
  assert.equal(pageNode('FinanceTransactionSheet').props.editingFixed, definition);
  assert.equal(pageNode('FinanceTransactionSheet').props.autoFocusAmount, false, 'Only Programados enters without keyboard');
  pageNode('FinanceTransactionSheet').props.onClose(); tree = pageFixture.render(FinancePage);
  pageNode('PageHeader').props.action.props.onClick(); tree = pageFixture.render(FinancePage);
  assert.equal(pageNode('FinanceTransactionSheet').props.autoFocusAmount, true, 'Normal composer retains amount autofocus');
  pageNode('FinanceTransactionSheet').props.onClose(); tree = pageFixture.render(FinancePage);
  pageNode('FinanceScheduledCard').props.onOpenOptions(definition); tree = pageFixture.render(FinancePage);
  pageNode('FinanceFixedOptionsSheet').props.onChoose('delete', definition); tree = pageFixture.render(FinancePage);
  assert.equal(pageNode('FinanceFixedDeleteSheet').props.definition, null);
  pageNode('FinanceFixedOptionsSheet').props.onExitComplete(); tree = pageFixture.render(FinancePage);
  assert.equal(pageNode('FinanceFixedDeleteSheet').props.definition, definition, 'Delete opens existing confirmation, not a backend operation');

  const formFixture = fixture(), writes = [], saved = [];
  const { FinanceSavingsCard } = load('src/features/finance/FinanceSavingsCard.tsx', { react: formFixture.react,
    'framer-motion': { AnimatePresence: 'presence', motion: { div: 'motion.div' }, useReducedMotion: () => false },
    '../../components/common/BottomSheet': { BottomSheet: 'sheet' }, '../../components/common/Button': { Button: 'button' },
    '../../services/AppServicesProvider': { useAppServices: () => ({ finance: { moveSavings(body) {
      return new Promise((resolve,reject) => writes.push({ body, resolve, reject })); } } }) },
    './financeEntry': entry, './financeMonth': month }, formFixture.globals);
  const props = { roomId: 'ROOM', month: '2026-10-01', snapshot: snapshot(0,'0'), available: 100000n, onSaved: r => saved.push(r), onRetry() {}, error: null };
  const render = () => formFixture.render(FinanceSavingsCard, props);
  tree = render(); nodes(tree).find(n => n.type === 'button' && n.props.children === 'Guardar dinheiro').props.onClick(); tree = render();
  assert.equal(nodes(tree).find(n => n.type === 'presence').props.mode, 'wait', 'Internal views exit before the next enters');
  assert.equal(nodes(tree).find(n => n.type === 'motion.div' && n.props.exit).props.exit.transition.duration, 0.08);
  const amountField = output => nodes(output).find(n => n.type === 'input');
  amountField(tree).props.onChange({ target: { value: '100,50' } }); tree = render();
  amountField(tree).props.onChange({ target: { value: '100x' } }); tree = render();
  assert.equal(amountField(tree).props.value, '100,50', 'Letters do not enter the monetary field');
  let form = nodes(tree).find(n => n.type === 'form');
  const first = form.props.onSubmit({ preventDefault() {} }), second = form.props.onSubmit({ preventDefault() {} });
  assert.equal(writes.length, 1); assert.equal(writes[0].body.amount_cents, 10050);
  nodes(tree).find(n => n.type === 'sheet').props.onClose(); tree = render();
  assert.equal(nodes(tree).find(n => n.type === 'sheet').props.isOpen, true, 'Native/backdrop close cannot interrupt a transfer');
  writes[0].reject(new Error('Offline')); await Promise.all([first,second]); tree = render();
  props.available = 0n; tree = render(); // Lost response may have already reduced server availability.
  const retry = nodes(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(writes[1].body.request_id, writes[0].body.request_id, 'A lost-response retry reuses the same operation key');
  const result = { snapshot: snapshot(10050), movement: movement('deposit',10050) };
  writes[1].resolve(result); await retry; assert.equal(saved.length, 1);
  props.snapshot = result.snapshot; props.available = 89950n; tree = render();
  assert.equal(nodes(tree).some(n => n.type === 'form'), false, 'Successful deposit returns through the same animated overview');
  nodes(tree).find(n => n.type === 'button' && n.props.children === 'Retirar').props.onClick(); tree = render();
  amountField(tree).props.onChange({ target: { value: '1000,00' } }); tree = render();
  await nodes(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} }); assert.equal(writes.length, 2, 'Withdrawal cannot exceed savings');
  amountField(tree).props.onChange({ target: { value: '50,00' } }); tree = render();
  const withdrawal = nodes(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(writes[2].body.type, 'withdrawal'); writes[2].resolve({ snapshot: snapshot(5050,'2'), movement: movement('withdrawal',5000) });
  await withdrawal; assert.equal(saved.length, 2);
  tree = render(); assert.equal(nodes(tree).some(n => n.type === 'form'), false, 'Successful withdrawal uses the animated overview too');
  console.log('PASS: savings contracts, exact amounts, stale/cache protection, Meu-only UI, unchanged totals/categories, immediate updates, duplicate submit and lost-response retry');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
