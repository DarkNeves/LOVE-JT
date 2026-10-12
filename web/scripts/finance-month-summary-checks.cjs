// Analytical monthly contracts, using production helpers and stores; no real financial data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, dependencies = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../src', file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, Date, Intl, Error, queueMicrotask, require(name) {
    assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name];
  }}); return exports;
}
const month = load('features/finance/financeMonth.ts');
const dates = load('utils/date.ts');
const { FinanceCreditStore } = load('features/finance/FinanceCreditStore.ts', { '../../utils/date': dates });
const { FinanceMonthStore } = load('features/finance/FinanceMonthStore.ts', { './financeMonth': month });
const query = { room_id: 'ROOM', view: 'mine', from: '2026-10-01', to: '2026-11-01' };
const transaction = (id, amount_cents, type = 'expense', extra = {}) => ({ id, amount_cents, type,
  room_id: 'ROOM', owner_user_id: 'self', scope: 'personal', currency: 'BRL', title: id,
  category_id: 'health', occurred_at: '2026-10-04', ...extra });
const installment = (id, amount_cents, extra = {}) => ({ id, installment_id: id, amount_cents, title: id,
  card_id: 'card', owner_user_id: 'self', category_id: 'shopping', competence_date: '2026-10-01',
  purchase_date: '2026-09-02', installment_number: 1, installment_count: 1, ...extra });
const cash = [transaction('Salário', 250000, 'income'), transaction('Academia', 10000)];
const purchases = [installment('Mercado', 30000), installment('Celular', 15000, { installment_number: 2, installment_count: 10 }),
  installment('Netflix recorrente materializada', 4000)];
const invoicePayment = transaction('Fatura', 49000, 'expense', { source: 'credit_invoice_payment' });
function totals(rows = cash, credit = purchases) { return month.financeAnalyticTotals(month.financeAnalyticMovements(rows, credit)); }
assert.equal(totals().income, 250000n); assert.equal(totals().expense, 59000n); assert.equal(totals().result, 191000n);
assert.equal(totals([...cash, invoicePayment]).expense, 59000n, 'Settlement does not duplicate recognized purchases');
assert.equal(month.financeTotals([...cash, invoicePayment]).balance, 191000n, 'Cash ledger still includes settlement');
const ledger = month.financeAnalyticMovements([...cash, invoicePayment, cash[0]], [...purchases, purchases[0]]);
assert.equal(ledger.length, 5, 'Rows and installments are deduplicated independently');
assert.ok(ledger.every((row, i) => i === 0 || ledger[i - 1].date >= row.date), 'Chronological order');
assert.equal(month.filterFinanceAnalyticMovements(ledger, 'all').length, 5);
assert.equal(month.filterFinanceAnalyticMovements(ledger, 'income').length, 1);
assert.equal(month.filterFinanceAnalyticMovements(ledger, 'expense').length, 4);
assert.equal(month.financeCategoryTotals([...cash, invoicePayment], purchases).reduce((sum, group) => sum + group.amount, 0n), totals().expense);
const refund = installment('refund:Mercado', -30000, { adjustment: true });
assert.equal(totals(cash, [...purchases, refund]).expense, 29000n);
assert.equal(totals(cash, [...purchases, refund]).result, 221000n);
assert.equal(month.financeCategoryTotals(cash, [...purchases, refund]).reduce((sum, g) => sum + g.amount, 0n), 29000n);
assert.equal(month.formatFinanceResult(-34000n), '- R$\u00a0340,00');
assert.equal(month.formatFinanceResult(191000n), '+ R$\u00a01.910,00');
assert.equal(month.formatFinanceResult(0n), 'R$\u00a00,00');
assert.equal(totals([], purchases).result, -49000n); assert.equal(totals([], []).result, 0n);
assert.throws(() => totals(cash, [installment('invalid', -1)]));
assert.throws(() => totals(cash, [installment('invalid', 1.2)]));
async function main() {
  const card = { id: 'card', room_id: 'ROOM', owner_user_id: 'self', is_active: true,
    limit: { credit_limit_cents: '1000000', used_limit_cents: '0', available_limit_cents: '1000000' } };
  let reads = 0;
  const nextMonth = installment('Celular:3', 15000, { competence_date: '2026-11-01', installment_number: 3, installment_count: 10 });
  const service = {
    async listCreditCards() { return [card]; },
    async listCreditInstallments(input) { reads++; return { installments: input.from === query.from ? purchases : [nextMonth], next_offset: null, materialized_cards: [] }; },
    async getCreditSummary() { return { active_count: 1, total_outstanding_cents: '0', current_invoices_due_cents: '0', future_installments_cents: '0', available_cash_cents: '0', as_of: '2026-10-08' }; },
  };
  const credit = new FinanceCreditStore(service, 'ROOM', 'self');
  await credit.ensureCards(); await Promise.all([credit.ensurePeriod(query.from, query.to), credit.ensurePeriod(query.from, query.to)]);
  assert.equal(reads, 1, 'One bounded monthly aggregate, no per-card reads');
  const november = { from: query.to, to: '2026-12-01' };
  await credit.ensurePeriod(november.from, november.to);
  assert.equal(totals([], credit.readPeriod(november.from, november.to).installments).expense, 15000n);
  assert.equal(totals(cash, credit.readPeriod(query.from, query.to).installments).result, 191000n);
  await credit.ensurePeriod(query.from, query.to); assert.equal(reads, 2, 'Switching back reuses cache');
  const monthly = new FinanceMonthStore({ async listTransactions() { return { transactions: cash, next_offset: null }; } }, 'ROOM', 'self');
  await monthly.ensure(query);
  assert.equal(totals(monthly.read(query).transactions).expense, 59000n);
  const paid = transaction('Fixo pago', 5000);
  monthly.acceptSaved(paid);
  assert.equal(totals(monthly.read(query).transactions).expense, 64000n, 'Paid fixed expense updates totals immediately');
  monthly.acceptSaved(transaction('Entrada nova', 1000, 'income'));
  assert.equal(totals(monthly.read(query).transactions).income, 251000n);
  monthly.acceptSaved(invoicePayment);
  assert.equal(totals(monthly.read(query).transactions).expense, 64000n);
  monthly.deactivate();
  console.log('PASS: monthly example 2500/590/1910, income/expense/result, card competences/materialized recurrence/refund, no invoice duplication, fixed payment, filters/order/deduplication, categories, month cache and instant writes.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
