// Offline contract/form checks. No browser, server or writes to a real account.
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
  vm.runInNewContext(code, { exports, Date, URLSearchParams, EventTarget,
    CustomEvent: globalThis.CustomEvent ?? class extends Event {
      constructor(type, init = {}) { super(type); this.detail = init.detail; }
    }, ...globals, require(name) {
    assert.ok(name in dependencies, `Unexpected import: ${name}`);
    return dependencies[name];
  } }, { filename: file });
  return exports;
}

const dates = load('src/utils/date.ts');
const entry = load('src/features/finance/financeEntry.ts', { '../../utils/date': dates });
const fixedEntry = load('src/features/finance/financeFixed.ts', { './financeEntry': entry });
const creditEntry = load('src/features/finance/financeCreditPurchase.ts', { './financeEntry': entry, '../../utils/date': dates });
const month = load('src/features/finance/financeMonth.ts');
const backend = load('../backend/src/domain/finance.ts');
const { createFinanceService } = load('src/services/finance.ts');
const plain = (value) => JSON.parse(JSON.stringify(value));
const roomId = 'LOVE JT';
const categories = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Ambas', type: 'both', room_id: null, scope: null },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Despesa', type: 'expense', room_id: null, scope: null },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Entrada', type: 'income', room_id: null, scope: null },
  { id: '44444444-4444-4444-8444-444444444444', name: 'Pessoal', type: 'both', room_id: roomId, scope: 'personal' },
  { id: '55555555-5555-4555-8555-555555555555', name: 'Compartilhada', type: 'both', room_id: roomId, scope: 'couple' },
  { id: '66666666-6666-4666-8666-666666666666', name: 'Outro room', type: 'both', room_id: 'OTHER', scope: 'couple' },
];

for (const [text, cents] of [
  ['100,50', 10050], ['100', 10000], ['0,01', 1], ['0,1', 10], [' 100,50 ', 10050],
  ['1234,56', 123456], ['100,', 10000],
  ['90071992547409,91', Number.MAX_SAFE_INTEGER],
]) {
  assert.equal(entry.parseBrlAmount(text), cents, text);
  assert.equal(entry.parseBrlAmount(entry.formatBrlAmount(cents)), cents, `Roundtrip ${text}`);
}
for (const text of ['', ' ', '0', '0,00', '-1', '-100,50', '+1', '1e3', '100,501', '1,2,3',
  '1.23.456', '1.234,56', '100.50', 'NaN', 'Infinity', '100 reais', '90071992547409,92', '9'.repeat(33)]) {
  assert.equal(entry.parseBrlAmount(text), null, `Invalid amount: ${text}`);
}
for (const text of ['', ',', '100,', '100,50', '0,01']) assert.equal(entry.isBrlAmountInput(text), true);
for (const text of ['a', '100x', '100.50', '-10', '+10', '100,501', '1,2,3', ' 100', '1e3']) {
  assert.equal(entry.isBrlAmountInput(text), false, `Cannot enter ${text}`);
}

const draft = { type: 'expense', scope: 'personal', amount: '100,50', title: ' Conta de energia ', categoryId: categories[1].id };
const localNow = new Date(2026, 9, 4, 23, 30);
const expected = {
  room_id: roomId, type: 'expense', scope: 'personal', title: 'Conta de energia',
  category_id: categories[1].id, amount_cents: 10050, currency: 'BRL', occurred_at: '2026-10-04',
};
assert.deepEqual(plain(entry.createFinanceEntryInput({ ...draft, owner_user_id: 'forged' }, roomId, categories, localNow)), expected);
assert.deepEqual(plain(backend.parseCreateFinanceTransaction(expected)), { ...expected, notes: null });
assert.equal(entry.createFinanceEntryInput(draft, roomId, categories, new Date(2026, 9, 4, 0, 30)).occurred_at, '2026-10-04');
assert.throws(() => backend.parseCreateFinanceTransaction({ ...expected, owner_user_id: 'forged' }));
assert.equal(entry.createFinanceEntryInput({ ...draft, title: '🙂'.repeat(160) }, roomId, categories, localNow).title.length, 320);
for (const title of ['', '   ', 'a'.repeat(161), '🙂'.repeat(161)]) {
  assert.throws(() => entry.createFinanceEntryInput({ ...draft, title }, roomId, categories, localNow));
}
for (const type of ['expense', 'income']) {
  for (const scope of ['personal', 'couple']) {
    const compatible = entry.compatibleFinanceCategories(categories, type, scope, roomId);
    assert.ok(compatible.some((category) => category.id === categories[0].id), 'Both types');
    assert.ok(compatible.every((category) => category.type === type || category.type === 'both'));
    assert.ok(compatible.every((category) => category.room_id === null || category.room_id === roomId));
    if (scope === 'couple') assert.ok(compatible.every((category) => category.scope !== 'personal'));
    const input = entry.createFinanceEntryInput({ ...draft, type, scope, categoryId: categories[0].id }, roomId, categories, localNow);
    assert.equal(backend.parseCreateFinanceTransaction(input).scope, scope);
    assert.equal(input.type, type);
  }
}
assert.throws(() => entry.createFinanceEntryInput({ ...draft, type: 'income' }, roomId, categories, localNow));
assert.throws(() => entry.createFinanceEntryInput({ ...draft, scope: 'couple', categoryId: categories[3].id }, roomId, categories, localNow));
assert.equal(entry.createFinanceEntryInput({ ...draft, categoryId: '' }, roomId, categories, localNow).category_id, null);
assert.throws(() => entry.createFinanceEntryInput(draft, '', categories, localNow));

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function sheetFixture({ categoryFailure = false, viewport, finePointer = false, pageCategories = false, editingFixed, autoFocusAmount } = {}) {
  const cells = [];
  const initialized = new Set();
  const effects = [];
  const cleanups = new Map();
  const writes = [];
  const reads = [];
  let cursor = 0, dirty = false, output, isOpen = true, saved = 0, fixedSaved = 0, fixedEdited = 0, closed = 0, savedRecord = null;
  let failCategories = categoryFailure;
  const write = deferred();
  const finance = createFinanceService({
    async get(url) {
      reads.push(url);
      if (failCategories) throw new Error('Offline');
      return { data: categories };
    },
    post(url, body) { writes.push({ url, body }); return write.promise; },
    patch(url, body) { writes.push({ url, body }); return write.promise; },
  });
  const effect = (callback, dependencies) => {
    const index = cursor++;
    if (!cells[index] || dependencies.some((value, i) => value !== cells[index][i])) {
      cells[index] = dependencies;
      effects.push(() => { cleanups.get(index)?.(); cleanups.set(index, callback()); });
    }
  };
  const memo = (factory, dependencies) => {
    const index = cursor++;
    const previous = cells[index];
    if (previous && dependencies.every((value, i) => value === previous.dependencies[i])) return previous.value;
    const value = factory();
    cells[index] = { dependencies, value };
    return value;
  };
  const react = {
    lazy: () => 'lazy-composer', Suspense: 'suspense',
    useState(initial) {
      const index = cursor++;
      if (!initialized.has(index)) { cells[index] = initial; initialized.add(index); }
      return [cells[index], (value) => {
        const next = typeof value === 'function' ? value(cells[index]) : value;
        if (next !== cells[index]) { cells[index] = next; dirty = true; }
      }];
    },
    useRef(initial) { const index = cursor++; return cells[index] ??= { current: initial }; },
    useId() { return `field-${cursor++}`; },
    useEffect: effect,
    useMemo: memo,
    useCallback: (callback, dependencies) => memo(() => callback, dependencies),
  };
  const jsx = (type, props) => ({ type, props });
  class ApiError extends Error {}
  const sessionCache = load('src/utils/sessionDataCache.ts');
  const categoryHook = load('src/features/finance/useFinanceCategories.ts', {
    react, '../../services/AppServicesProvider': { useAppServices: () => ({ finance }) },
    '../../utils/sessionDataCache': sessionCache,
  });
  const { FinanceTransactionSheet } = load('src/features/finance/FinanceTransactionSheet.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'lucide-react': { X: 'icon', ChevronDown: 'icon' },
    '../../components/common/BottomSheet': { BottomSheet: 'sheet' },
    '../../components/common/Button': { Button: 'button' },
    '../../services/AppServicesProvider': { useAppServices: () => ({ finance }) },
    '../../services/http': { ApiError }, '../../utils/radioKeyboard': { handleRadioGroupKeyDown() {} }, './financeEntry': entry,
    './FinanceCategorySheet': { FinanceCategorySheet: 'category-sheet' },
    './FinanceCreditSheet': { FinanceCreditSheet: 'credit-sheet' },
    './financeSheetViewport': { useFinanceTransactionViewport: () => ({
      backdropRef: { current: null }, backdropStyle: { paddingBottom: 0 },
      sheetStyle: { maxHeight: 760, marginBottom: 0 },
    }) },
    './FinanceConditionalFields': { FinanceConditionalFields: 'conditional-fields' },
    './FinanceDateField': { FinanceDateField: 'date-field' }, './financeInteraction.css': {},
    './FinanceCreditPickers': { FinanceCreditCardPicker: 'card-picker', FinanceCreditInstallmentPicker: 'installment-picker' },
    './useFinanceCategories': categoryHook,
    './financeFixed': fixedEntry,
    './financeCreditPurchase': creditEntry, '../../utils/date': dates, './financeMonth': month, './financeCredit.css': {},
  }, { window: { innerHeight: 800, visualViewport: viewport, matchMedia: () => ({ matches: finePointer }) } });
  function visit(node, callback) {
    if (!node || typeof node !== 'object' || !node.props) return;
    callback(node);
    const children = Array.isArray(node.props.children) ? node.props.children.flat() : [node.props.children];
    children.forEach((child) => visit(child, callback));
    visit(node.props.header, callback);
    visit(node.props.footer, callback);
  }
  function render() {
    let attempts = 0;
    do {
      assert.ok(attempts++ < 20, 'No render loop');
      cursor = 0; dirty = false;
      if (pageCategories) categoryHook.useFinanceCategories(roomId, 'self');
      output = FinanceTransactionSheet({ isOpen, roomId, userId: 'self', onClose: () => { closed++; isOpen = false; dirty = true; },
        onSaved: (record) => { saved++; savedRecord = record; isOpen = false; dirty = true; },
        onFixedSaved: (record) => { fixedSaved++; savedRecord = record; isOpen = false; dirty = true; }, editingFixed, autoFocusAmount,
        onFixedEdited: (record) => { fixedEdited++; savedRecord = record; isOpen = false; dirty = true; } });
      visit(output, (node) => { if (node.props.ref) node.props.ref.current = { focus() {} }; });
      effects.splice(0).forEach((run) => run());
    } while (dirty);
  }
  const find = (predicate) => { let found; visit(output, (node) => { if (predicate(node)) found = node; }); assert.ok(found, 'Control exists'); return found; };
  const field = (placeholder) => find((node) => node.type === 'input' && node.props.placeholder === placeholder);
  render();
  return {
    reads, writes, write, render,
    async flush() { for (let i = 0; i < 16; i++) await Promise.resolve(); render(); },
    change(placeholder, value) { field(placeholder).props.onChange({ target: { value } }); render(); },
    classify(label, value) { find((node) => node.props.label === label).props.onChange(value); render(); },
    fixed(value) { const toggle = find(node => node.props.role === 'switch'); if (toggle.props['aria-checked'] !== value) toggle.props.onClick(); render(); },
    category(value) {
      find((node) => node.props.className === 'finance-entry-category-trigger').props.onClick(); render();
      find((node) => node.type === 'category-sheet').props.onSelect(value); render();
    },
    categoryValue: () => find((node) => node.type === 'category-sheet').props.selectedId,
    field, find,
    submit() { return find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} }); },
    close() { find((node) => node.type === 'sheet').props.onClose(); render(); },
    reopen() { isOpen = true; render(); },
    retry() { failCategories = false; find((node) => node.type === 'button' && node.props.children === 'Tentar novamente').props.onClick(); render(); },
    saved: () => saved, fixedSaved: () => fixedSaved, fixedEdited: () => fixedEdited, closed: () => closed, open: () => isOpen,
    savedRecord: () => savedRecord,
    style: () => find((node) => node.type === 'sheet').props.style,
    unmount() { cleanups.forEach((cleanup) => cleanup?.()); },
  };
}

async function main() {
  const failed = sheetFixture();
  await failed.flush();
  assert.equal(failed.reads[0], '/finance/categories?room_id=LOVE+JT');
  assert.equal(failed.find((node) => node.props.label === 'Escopo da movimentação').props.value, 'personal');
  failed.change('0,00', '100,50');
  failed.change('0,00', '100,50x');
  assert.equal(failed.field('0,00').props.value, '100,50', 'Letters are refused while editing');
  failed.change('0,00', '100.50');
  assert.equal(failed.field('0,00').props.value, '100,50', 'Only comma is accepted');
  failed.change('Ex.: Conta de energia', 'Conta de energia');
  failed.category(categories[1].id);
  const pending = failed.submit();
  const duplicate = failed.submit();
  failed.render();
  assert.equal(failed.writes.length, 1, 'Double submit blocked synchronously');
  assert.equal(failed.writes[0].url, '/finance/transactions');
  assert.equal(failed.writes[0].body.amount_cents, 10050);
  assert.ok(!('owner_user_id' in failed.writes[0].body));
  assert.equal(failed.field('0,00').props.disabled, true);
  failed.close();
  assert.equal(failed.closed(), 0, 'Cannot dismiss while saving');
  failed.write.reject(new Error('Offline'));
  await Promise.all([pending, duplicate]); await failed.flush();
  assert.equal(failed.saved(), 0); assert.equal(failed.open(), true);
  assert.equal(failed.field('0,00').props.value, '100,50');
  assert.equal(failed.field('Ex.: Conta de energia').props.value, 'Conta de energia');
  assert.equal(failed.categoryValue(), categories[1].id);
  assert.ok(failed.find((node) => node.props.role === 'alert').props.children.includes('Tente novamente'));
  failed.unmount();

  const success = sheetFixture({ pageCategories: true }); await success.flush();
  success.change('0,00', '0,00'); success.change('Ex.: Conta de energia', 'Teste');
  await success.submit(); success.render();
  assert.equal(success.writes.length, 0, 'Zero cannot reach API');
  success.change('0,00', '100,50');
  success.category(categories[1].id);
  success.classify('Tipo de movimentação', 'income');
  assert.equal(success.categoryValue(), '', 'Incompatible category cleared');
  success.category(categories[0].id);
  success.classify('Escopo da movimentação', 'couple');
  const saving = success.submit(); success.render();
  assert.equal(success.open(), true, 'Keep open before response');
  const sent = success.writes[0].body;
  assert.equal(sent.type, 'income'); assert.equal(sent.scope, 'couple');
  assert.equal(sent.occurred_at, dates.localDateInputValue(new Date()));
  backend.parseCreateFinanceTransaction(sent);
  success.write.resolve({ data: { ...sent, id: 'saved-record' } });
  await saving; await success.flush();
  assert.equal(success.saved(), 1); assert.equal(success.open(), false, 'Close only on success');
  assert.equal(success.reads.length, 1, 'Page and sheet share catalog; saving never reloads categories');
  assert.equal(success.savedRecord().id, 'saved-record', 'Use the backend-returned record directly');
  success.reopen(); await success.flush();
  assert.equal(success.reads.length, 1, 'Reopening reuses the loaded category catalog');
  success.unmount();

  const expense = sheetFixture(); await expense.flush();
  expense.change('0,00', '23,99'); expense.change('Ex.: Conta de energia', 'Despesa pessoal');
  const expenseSave = expense.submit();
  assert.equal(expense.writes[0].body.type, 'expense');
  assert.equal(expense.writes[0].body.scope, 'personal');
  assert.equal(expense.writes[0].body.amount_cents, 2399);
  expense.write.resolve({ data: { ...expense.writes[0].body, id: 'saved-expense' } });
  await expenseSave; await expense.flush();
  assert.equal(expense.saved(), 1);
  expense.unmount();

  const fixed = sheetFixture({ pageCategories: true }); await fixed.flush();
  fixed.change('0,00', '35,00'); fixed.change('Ex.: Conta de energia', 'Plano do celular');
  fixed.classify('Escopo da movimentação', 'couple'); fixed.fixed(true);
  fixed.change('Ex.: 5', '0'); await fixed.submit(); fixed.render();
  assert.equal(fixed.writes.length, 0, 'Invalid due day cannot reach API');
  fixed.change('Ex.: 5', '5'); fixed.change('Ex.: 5', '5a');
  assert.equal(fixed.field('Ex.: 5').props.value, '5', 'Due day refuses letters');
  const fixedSave = fixed.submit(); const repeatedFixedSave = fixed.submit(); fixed.render();
  assert.equal(fixed.writes.length, 1, 'Fixed submit is also guarded synchronously');
  assert.equal(fixed.writes[0].url, '/finance/fixed-expenses');
  assert.equal(fixed.writes[0].body.amount_cents, 3500);
  assert.equal(fixed.writes[0].body.scope, 'couple');
  assert.equal(fixed.writes[0].body.due_day, 5);
  assert.ok(!('owner_user_id' in fixed.writes[0].body) && !('occurred_at' in fixed.writes[0].body));
  fixed.write.resolve({ data: { ...fixed.writes[0].body, id: 'scheduled-only', status: 'pending' } });
  await Promise.all([fixedSave, repeatedFixedSave]); await fixed.flush();
  assert.equal(fixed.saved(), 0, 'Scheduling must never invoke the real movement callback');
  assert.equal(fixed.fixedSaved(), 1); assert.equal(fixed.open(), false);
  assert.equal(fixed.reads.length, 1, 'Fixed save does not reload categories');
  fixed.unmount();

  const failedFixed = sheetFixture(); await failedFixed.flush();
  failedFixed.change('0,00', '35,00'); failedFixed.change('Ex.: Conta de energia', 'Celular');
  failedFixed.fixed(true); failedFixed.change('Ex.: 5', '31');
  const failedFixedSave = failedFixed.submit(); failedFixed.write.reject(new Error('Offline'));
  await failedFixedSave; await failedFixed.flush();
  assert.equal(failedFixed.open(), true); assert.equal(failedFixed.fixedSaved(), 0);
  assert.equal(failedFixed.field('Ex.: 5').props.value, '31');
  assert.equal(failedFixed.field('0,00').props.value, '35,00');
  assert.equal(failedFixed.field('Ex.: Conta de energia').props.value, 'Celular');
  failedFixed.classify('Tipo de movimentação', 'income');
  const incomeSave = failedFixed.submit();
  // The settled failure is reused by the fixture; inspect the endpoint before it rejects.
  assert.equal(failedFixed.writes[1].url, '/finance/transactions', 'Income cannot accidentally inherit a fixed expense');
  await incomeSave;
  failedFixed.unmount();

  const editing = sheetFixture({ editingFixed: { id: 'fixed-id', room_id: roomId, owner_user_id: 'self',
    scope: 'personal', title: 'Original', amount_cents: 3500, category_id: null, due_day: 5, start_month: '2026-10-01' } });
  await editing.flush();
  assert.equal(editing.field('0,00').props.value, '35,00');
  assert.equal(editing.field('Ex.: Conta de energia').props.value, 'Original');
  assert.equal(editing.field('Ex.: 5').props.value, '5');
  editing.change('0,00', '50,99'); editing.change('Ex.: Conta de energia', 'Editado'); editing.change('Ex.: 5', '31');
  const editSave = editing.submit(); const duplicateEdit = editing.submit(); editing.render();
  assert.equal(editing.writes.length, 1); assert.equal(editing.writes[0].url, '/finance/fixed-expenses/fixed-id');
  assert.equal(editing.writes[0].body.amount_cents, 5099); assert.equal(editing.writes[0].body.due_day, 31);
  for (const key of ['owner_user_id', 'room_id', 'start_month', 'occurred_at']) assert.ok(!(key in editing.writes[0].body));
  editing.write.resolve({ data: { ...editing.writes[0].body, id: 'fixed-id' } });
  await Promise.all([editSave, duplicateEdit]); await editing.flush();
  assert.equal(editing.fixedEdited(), 1); assert.equal(editing.fixedSaved(), 0); assert.equal(editing.saved(), 0);
  assert.equal(editing.open(), false); editing.unmount();

  const retry = sheetFixture({ categoryFailure: true }); await retry.flush();
  retry.change('0,00', '50,25'); retry.change('Ex.: Conta de energia', 'Preservado');
  await retry.submit(); assert.equal(retry.writes.length, 0);
  retry.retry(); await retry.flush();
  assert.equal(retry.reads.length, 2);
  assert.equal(retry.field('0,00').props.value, '50,25');
  assert.equal(retry.field('Ex.: Conta de energia').props.value, 'Preservado');
  retry.unmount();

  const listeners = new Map();
  const viewport = { height: 800, offsetTop: 0,
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); },
  };
  const mobile = sheetFixture({ viewport }); await mobile.flush();
  assert.equal(mobile.style().marginBottom, 0);
  assert.equal(mobile.field('0,00').props['data-dialog-initial-focus'], undefined);
  assert.equal(mobile.field('0,00').props.autoFocus, false);
  assert.equal(mobile.find(node => node.props['aria-label'] === 'Fechar nova movimentação').props['data-dialog-initial-focus'], '');
  assert.equal(mobile.field('0,00').props.inputMode, 'decimal');
  const neutral = sheetFixture({ autoFocusAmount: false }); await neutral.flush();
  assert.equal(neutral.field('0,00').props.autoFocus, false);
  assert.equal(neutral.field('0,00').props['data-dialog-initial-focus'], undefined, 'Dialog focus must not reopen the keyboard');
  neutral.unmount();
  // Actual shared viewport/keyboard behavior is exercised in finance-round-ui-checks.
  mobile.unmount(); assert.equal(listeners.size, 0);
  const desktop = sheetFixture({ finePointer: true }); await desktop.flush();
  assert.equal(desktop.field('0,00').props['data-dialog-initial-focus'], undefined);
  desktop.unmount();
  console.log('Finance entry: integer BRL, dates, API contract, categories, scopes, duplicate submit, error retention and success passed.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
