// Offline contracts/cache checks: node web/scripts/finance-fixed-checks.cjs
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
  vm.runInNewContext(code, { exports, Date, Error, Intl, URLSearchParams, queueMicrotask, ...globals,
    require(name) { assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name]; },
  }, { filename: file });
  return exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
const dates = load('src/utils/date.ts');
const entry = load('src/features/finance/financeEntry.ts', { '../../utils/date': dates });
const fixed = load('src/features/finance/financeFixed.ts', { './financeEntry': entry });
const { FinanceFixedStore } = load('src/features/finance/FinanceFixedStore.ts', { './financeFixed': fixed });
const domain = load('../backend/src/domain/finance.ts');
const backend = load('../backend/src/domain/financeFixed.ts', { './finance': domain });
const month = load('src/features/finance/financeMonth.ts');
const { createFinanceService } = load('src/services/finance.ts');
const transaction = { room_id: 'ROOM', type: 'expense', scope: 'personal', title: 'Celular',
  amount_cents: 3500, category_id: null, occurred_at: '2026-10-04', currency: 'BRL' };
const input = fixed.createFixedExpenseInput(transaction, '5');
assert.deepEqual(plain(input), { room_id: 'ROOM', scope: 'personal', title: 'Celular',
  amount_cents: 3500, category_id: null, due_day: 5, start_month: '2026-10-01' });
assert.equal(input.owner_user_id, undefined);
assert.equal(input.occurred_at, undefined);
assert.deepEqual(plain(backend.parseCreateFinanceFixedExpense(input)), plain(input));
for (const day of ['', '0', '32', '-1', '5,5', 'abc', '1.5']) assert.throws(() => fixed.createFixedExpenseInput(transaction, day));
assert.throws(() => fixed.createFixedExpenseInput({ ...transaction, type: 'income' }, '5'));
for (const change of [{ owner_user_id: 'other' }, { type: 'income' }, { due_day: 32 }, { due_day: 1.5 },
  { amount_cents: 0 }, { amount_cents: 35.5 }, { amount_cents: Number.MAX_SAFE_INTEGER + 1 },
  { title: '' }, { title: 'a'.repeat(161) }, { start_month: '2026-10-05' }, { start_month: '2026-02-30' }]) {
  assert.throws(() => backend.parseCreateFinanceFixedExpense({ ...input, ...change }));
}
assert.throws(() => backend.parseFinanceFixedPayment({ paid_on: '2026-10-04', owner_user_id: 'other' }));
assert.throws(() => backend.parseListFinanceFixedOccurrences({ room_id: 'ROOM', view: 'all', month: '2026-10-01' }));
assert.deepEqual(plain(backend.parseFinanceFixedPayment({ paid_on: '2026-10-04' })), { paid_on: '2026-10-04' });
assert.throws(() => backend.parseUpdateFinanceFixedExpense({ scope: 'personal', title: 'test', amount_cents: 1, due_day: 5, owner_user_id: 'other' }));
assert.throws(() => backend.parseUpdateFinanceFixedExpense({ scope: 'personal', title: 'test', amount_cents: 1, due_day: 5, start_month: '2026-10-01' }));

const row = (id, values = {}) => ({ id, fixed_expense_id: id, room_id: 'ROOM', owner_user_id: 'self',
  scope: 'personal', title: 'Celular', amount_cents: 3500, currency: 'BRL', category_id: null, due_day: 5,
  month: '2026-10-01', due_at: '2026-10-05', status: 'pending', transaction_id: null, paid_at: null, ...values });
const own = row('own');
const shared = row('shared', { scope: 'couple' });
const partnerPersonal = row('secret', { owner_user_id: 'partner' });
const partnerShared = row('partner-shared', { owner_user_id: 'partner', scope: 'couple' });
const otherRoom = row('other-room', { room_id: 'OTHER', scope: 'couple' });
const future = row('future', { month: '2026-11-01', due_at: '2026-11-05' });
const candidates = [partnerPersonal, own, otherRoom, shared, partnerShared, future];
assert.deepEqual(plain(fixed.mergeFixedOccurrences(candidates, [], 'ROOM', 'self', own.month, 'mine').map(r => r.id)), ['own', 'shared']);
assert.deepEqual(plain(fixed.mergeFixedOccurrences(candidates, [], 'ROOM', 'self', own.month, 'couple').map(r => r.id)), ['partner-shared', 'shared']);
const paid = { ...shared, status: 'paid', transaction_id: 'real', paid_at: '2026-10-04T12:00:00Z' };
assert.equal(fixed.mergeFixedOccurrences([paid], [shared], 'ROOM', 'self', own.month, 'couple')[0].status, 'paid');
// The totals API receives real movements only, never fixed occurrence records.
assert.equal(month.financeTotals([]).expense, 0n);
assert.equal(month.financeTotals([{ ...transaction, id: 'real', owner_user_id: 'self' }]).expense, 3500n);

async function main() {
  // Exercise the actual cards/confirmation: overdue rows, owner guards and rapid double taps.
  const jsx = (type, props) => ({ type, props });
  const hooks = { useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useRef: current => ({ current }), useEffect() {} };
  const dependencies = { react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'lucide-react': { CalendarClock: 'clock', Check: 'check' },
    '../../components/common/Button': { Button: 'button' },
    '../../components/common/PageStatus': { EmptyState: 'empty', ErrorState: 'error' },
    '../home/HomeSection': { HomeSection: 'section' },
    './financeCategoryIcons': { financeCategoryIcon: () => 'category' },
    '../../utils/date': dates, './financeMonth': month };
  const nodes = (node) => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === 'object'
    ? [node, ...nodes(node.props?.children)] : [];
  let paymentCalls = 0, finishPayment, requested, accepted, deletionCalls = 0, closed = 0;
  dependencies['../../services/AppServicesProvider'] = { useAppServices: () => ({ finance: {
    payFixedOccurrence() { paymentCalls++; return new Promise(resolve => { finishPayment = resolve; }); },
    async removeFixedExpense(id) { assert.equal(id, shared.fixed_expense_id); deletionCalls++; },
  } }) };
  class Today extends Date { constructor(...args) { super(...(args.length ? args : ['2026-10-09T12:00:00'])); } }
  const { FinanceScheduledCard } = load('src/features/finance/FinanceScheduledCard.tsx', dependencies, { Date: Today });
  const props = { ready: true, error: null, userId: 'self', categories: new Map(), onRetry() {},
    onOpenOptions(value) { requested = value; }, onPaid(value) { accepted = value; } };
  let tree = nodes(FinanceScheduledCard({ ...props, rows: [shared, partnerShared] }));
  assert.equal(tree.filter(n => n.type === 'li').length, 2, 'Overdue pending occurrences stay visible');
  const deleteButtons = tree.filter(n => n.props?.['aria-label']?.startsWith('Opções do gasto fixo:'));
  assert.equal(deleteButtons.length, 1, 'Partner schedule has no deletion control');
  deleteButtons[0].props.onClick();
  assert.equal(requested.id, shared.fixed_expense_id, 'Card targets the definition, not the occurrence');
  assert.equal(deletionCalls, 0, 'Tapping a card only requests confirmation');
  const payButton = tree.find(n => n.props?.['aria-label']?.startsWith('Já paguei:'));
  payButton.props.onClick(); payButton.props.onClick();
  assert.equal(paymentCalls, 1, 'Rapid confirmations cannot submit twice');
  finishPayment({ occurrence: paid, transaction: { id: 'real' } });
  await new Promise(setImmediate);
  assert.equal(accepted.occurrence.status, 'paid');
  tree = nodes(FinanceScheduledCard({ ...props, rows: [accepted.occurrence] }));
  assert.equal(tree.find(n => n.type === 'details').props.open, undefined, 'Paid history starts compact/collapsed');
  assert.equal(tree.some(n => n.props?.['aria-label']?.startsWith('Já paguei:')), false, 'Paid rows cannot submit again');
  assert.equal(nodes(FinanceScheduledCard({ ...props, rows: [{ ...shared, id: 'november', month: '2026-11-01', due_at: '2026-11-05' }] }))
    .some(n => n.type === 'details'), false, 'A new month stays pending independently of October');
  const { FinanceFixedDeleteSheet, FinanceFixedOptionsSheet } = load('src/features/finance/FinanceDeleteSheet.tsx', { ...dependencies,
    '../../components/common/BottomSheet': { BottomSheet: 'sheet' }, '../../components/common/Modal': { Modal: 'modal' } });
  const choices = [];
  const optionsProps = { definition: requested, userId: 'self', onClose() {}, onExitComplete() {},
    onChoose(action, definition) { choices.push({ action, definition }); } };
  const options = FinanceFixedOptionsSheet(optionsProps);
  const optionActions = nodes(options.props.footer).filter(n => n.type === 'button');
  assert.deepEqual(optionActions.map(n => n.props.children), ['Editar', 'Excluir']);
  optionActions[0].props.onClick(); optionActions[1].props.onClick();
  assert.equal(choices[0].action, 'edit'); assert.equal(choices[0].definition, requested, 'Edit receives the complete fixed definition');
  assert.equal(choices[1].action, 'delete'); assert.equal(deletionCalls, 0, 'Choosing delete still requires confirmation');
  const partnerOptions = FinanceFixedOptionsSheet({ ...optionsProps, userId: 'partner' });
  assert.equal(partnerOptions.props.isOpen, false);
  nodes(partnerOptions.props.footer).find(n => n.type === 'button').props.onClick(); assert.equal(choices.length, 2, 'Partner cannot edit another owner');
  const confirmationProps = { definition: requested, userId: 'self', onClose() { closed++; }, onDeleted() {} };
  let confirmation = FinanceFixedDeleteSheet(confirmationProps);
  const actions = nodes(confirmation.props.footer).filter(n => n.type === 'button');
  actions[0].props.onClick(); assert.equal(closed, 1); assert.equal(deletionCalls, 0, 'Cancel preserves the schedule');
  actions[1].props.onClick(); actions[1].props.onClick();
  assert.equal(deletionCalls, 1, 'Only confirmed deletion calls the existing service, once');
  await Promise.resolve();
  confirmation = FinanceFixedDeleteSheet({ ...confirmationProps, userId: 'partner' });
  assert.equal(confirmation.props.isOpen, false);
  nodes(confirmation.props.footer).filter(n => n.type === 'button')[1].props.onClick();
  assert.equal(deletionCalls, 1, 'Partner cannot delete even through an invoked handler');
  const requests = [];
  const api = createFinanceService({
    async get(url) { requests.push({ url }); return { data: [] }; },
    async post(url, body) { requests.push({ url, body }); return { data: own }; },
    async delete(url) { requests.push({ url }); },
  });
  await api.createFixedExpense(input);
  await api.listFixedOccurrences({ room_id: 'ROOM & private', month: own.month, view: 'mine' });
  await api.payFixedOccurrence('occurrence/id', '2026-10-04');
  assert.equal(requests[0].url, '/finance/fixed-expenses');
  assert.equal(new URL(`https://test.invalid${requests[1].url}`).searchParams.get('room_id'), 'ROOM & private');
  assert.equal(requests[2].url, '/finance/fixed-expenses/occurrences/occurrence%2Fid/pay');
  assert.deepEqual(plain(requests[2].body), { paid_on: '2026-10-04' });
  await api.removeFixedExpense('fixed/id');
  assert.equal(requests[3].url, '/finance/fixed-expenses/fixed%2Fid');

  const pending = [];
  let count = 0;
  const store = new FinanceFixedStore({ listFixedOccurrences(query) {
    count += 1;
    return new Promise(resolve => pending.push({ query, resolve }));
  } }, 'ROOM', 'self');
  const query = { room_id: 'ROOM', month: own.month, view: 'couple' };
  const initial = store.ensure(query);
  assert.equal(store.ensure(query), initial, 'concurrent readers must share a request');
  assert.equal(count, 1);
  pending[0].resolve([shared]);
  await initial;
  await store.ensure(query);
  assert.equal(count, 1, 'switching to a fresh cached month must not refetch');
  const stale = store.ensure(query, true);
  store.acceptSaved(paid);
  assert.equal(store.read(query).rows[0].status, 'paid', 'payment appears without waiting for GET');
  pending[1].resolve([shared]);
  await stale;
  assert.equal(store.read(query).rows[0].status, 'paid', 'stale pending response cannot undo payment');
  // Resolve the single validation GET and the other view warmed by payment.
  for (const request of pending.slice(2)) request.resolve([paid]);
  await Promise.all([store.ensure(query), store.ensure({ ...query, view: 'mine' })]);
  assert.equal(count, 4, 'one background validation per affected view, no duplicate calls');
  const deletedPaymentRead = store.ensure(query, true);
  store.acceptSaved(shared, false, true);
  assert.equal(store.read(query).rows[0].status, 'pending', 'Deleting a payment reverses its occurrence immediately');
  pending[4].resolve([paid]); await deletedPaymentRead;
  assert.equal(store.read(query).rows[0].status, 'pending', 'An older paid GET cannot undo an explicit reversal');
  for (const request of pending.slice(5)) request.resolve([shared]);
  await Promise.all([store.ensure(query), store.ensure({ ...query, view: 'mine' })]);
  const definition = { ...input, id: shared.fixed_expense_id, owner_user_id: 'self', title: 'Updated',
    amount_cents: 9999, scope: 'personal', due_day: 31 };
  store.acceptEdited(definition);
  assert.equal(store.read(query).rows.length, 0, 'Changing pending scope to personal removes it from Nós immediately');
  const updatedOwn = store.read({ ...query, view: 'mine' }).rows[0];
  assert.equal(updatedOwn.amount_cents, 9999); assert.equal(updatedOwn.title, 'Updated');
  assert.equal(updatedOwn.due_at, '2026-10-31');
  const frozen = fixed.editedFixedOccurrence(paid, definition);
  assert.equal(frozen.amount_cents, paid.amount_cents); assert.equal(frozen.scope, 'couple');
  assert.equal(frozen.status, 'paid');
  assert.equal(fixed.editedFixedOccurrence({ ...shared, month: '2027-02-01' }, definition).due_at, '2027-02-28');

  let listed = [];
  const createdStore = new FinanceFixedStore({ async listFixedOccurrences(query) { listed.push(query); return []; } }, 'ROOM', 'self');
  const futureQuery = { ...query, month: '2026-11-01' };
  await createdStore.ensure(futureQuery);
  createdStore.acceptSaved(shared, true);
  assert.equal(createdStore.read(query).rows.length, 1);
  await createdStore.ensure(futureQuery);
  assert.equal(listed.filter(q => q.month === futureQuery.month).length, 2, 'new definition invalidates cached future months');
  createdStore.deactivate();
  const deleteReads = [];
  const deletedStore = new FinanceFixedStore({ listFixedOccurrences() {
    return new Promise(resolve => deleteReads.push(resolve));
  } }, 'ROOM', 'self');
  const deletionInitial = deletedStore.ensure(query); deleteReads[0]([shared]); await deletionInitial;
  const deletionStale = deletedStore.ensure(query, true);
  deletedStore.acceptDeleted({ ...definition, id: shared.fixed_expense_id, scope: shared.scope });
  assert.equal(deletedStore.read(query).rows.length, 0, 'Confirmed deletion removes the definition immediately');
  deleteReads[1]([shared]); await deletionStale;
  assert.equal(deletedStore.read(query).rows.length, 0, 'Stale GET cannot resurrect deleted schedules');
  deletedStore.deactivate(); deleteReads[2]?.([]);
  let ownedRead = null, privilegedDeletes = 0;
  const chain = { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: ownedRead }; } };
  const model = load('../backend/src/models/financeModel.ts', { '../../utils/supabase': {
    default: { from: () => chain }, getServiceRoleSupabaseClient() {
      privilegedDeletes++;
      return { from: () => ({ ...chain, delete() { return this; } }) };
    },
  } });
  assert.equal(await model.deleteFixedExpense('fixed', 'other'), false);
  assert.equal(privilegedDeletes, 0, 'Unauthorized read never reaches privileged deletion');
  ownedRead = { id: 'fixed', room_id: 'ROOM' };
  assert.equal(await model.deleteFixedExpense('fixed', 'self'), true);
  assert.equal(privilegedDeletes, 1);
  store.deactivate();
  console.log('Fixed finance contracts, privacy, cents, cache and stale-payment checks passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
