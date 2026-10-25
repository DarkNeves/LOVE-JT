import type { FinanceService } from '../../services/finance';
import type { FinanceTransaction, ListFinanceTransactionsInput, CreditAnalyticInstallment, FinancePaymentMethod, FinanceTransactionScope } from '../../types/domain';

export type FinanceMonthQuery = Pick<ListFinanceTransactionsInput, 'room_id' | 'view' | 'from' | 'to'>;

export function financeMonthRange(month: Date) {
  const year = month.getFullYear();
  const index = month.getMonth();
  return {
    from: `${year}-${String(index + 1).padStart(2, '0')}-01`,
    to: `${index === 11 ? year + 1 : year}-${String(index === 11 ? 1 : index + 2).padStart(2, '0')}-01`,
  };
}

export function matchesFinanceMonth(row: FinanceTransaction, query: FinanceMonthQuery, userId: string) {
  return row.room_id === query.room_id && row.occurred_at >= query.from && row.occurred_at < query.to
    && (query.view === 'mine' ? financeMovementUser(row) === userId : row.scope === 'couple');
}

/** Explicit payer for expenses; legacy NULL keeps its former attribution without backfill. */
export function financeMovementUser(row: FinanceTransaction) {
  return row.type === 'expense' ? row.payer_user_id ?? row.owner_user_id : row.owner_user_id;
}

export function financeCashTotals(rows: readonly FinanceTransaction[]) {
  return financeTotals(rows.filter(row => row.payment_method !== 'credit_card'));
}

function validateAmount(row: FinanceTransaction) {
  if (!Number.isSafeInteger(row.amount_cents) || row.amount_cents <= 0
    || (row.type !== 'income' && row.type !== 'expense')) {
    throw new Error('O servidor retornou uma movimentação com valor inválido.');
  }
  if (row.currency !== 'BRL') throw new Error('Este mês contém outra moeda; não é possível somar esses valores em reais.');
}

export function mergeFinanceTransactions(
  rows: readonly FinanceTransaction[], additions: readonly FinanceTransaction[], query: FinanceMonthQuery, userId: string,
) {
  const byId = new Map<string, FinanceTransaction>();
  for (const row of [...rows, ...additions]) {
    if (!matchesFinanceMonth(row, query, userId)) { byId.delete(row.id); continue; }
    validateAmount(row);
    byId.set(row.id, row);
  }
  return [...byId.values()].sort((left, right) => right.occurred_at.localeCompare(left.occurred_at)
    || right.id.localeCompare(left.id));
}

/** Exhaust only the selected civil month; no full-history request or partial totals. */
export async function loadFinanceMonth(
  finance: FinanceService, query: FinanceMonthQuery, userId: string, isActive = () => true,
) {
  const rows: FinanceTransaction[] = [];
  let offset = 0;
  while (isActive()) {
    const page = await finance.listTransactions({ ...query, limit: 200, offset });
    if (!isActive()) return null;
    if (!Array.isArray(page.transactions)) throw new Error('Não foi possível ler as movimentações deste mês.');
    rows.push(...page.transactions);
    if (page.next_offset === null) return mergeFinanceTransactions(rows, [], query, userId);
    if (!Number.isSafeInteger(page.next_offset) || page.next_offset <= offset) {
      throw new Error('Não foi possível concluir a leitura deste mês. Tente novamente.');
    }
    offset = page.next_offset;
  }
  return null;
}

export function financeTotals(rows: readonly FinanceTransaction[], installments: readonly CreditAnalyticInstallment[] = []) {
  let income = 0n;
  let expense = 0n;
  const byOwner = new Map<string, { income: bigint; expense: bigint; balance: bigint; moved: bigint }>();
  for (const row of rows) {
    validateAmount(row);
    if (row.credit_purchase_id) continue;
    const cents = BigInt(row.amount_cents);
    const attributedUser = financeMovementUser(row);
    const owner = byOwner.get(attributedUser) ?? { income: 0n, expense: 0n, balance: 0n, moved: 0n };
    if (row.type === 'income') { income += cents; owner.income += cents; }
    else { expense += cents; owner.expense += cents; }
    owner.balance = owner.income - owner.expense;
    owner.moved += cents;
    byOwner.set(attributedUser, owner);
  }
  for (const row of new Map(installments.map(item => [item.installment_id, item])).values()) {
    if (!Number.isSafeInteger(row.amount_cents) || (row.amount_cents <= 0 && !row.adjustment)) throw new Error('Parcela com valor inválido.');
    const cents = BigInt(row.amount_cents), owner = byOwner.get(row.owner_user_id) ?? { income: 0n, expense: 0n, balance: 0n, moved: 0n };
    expense += cents; owner.expense += cents; owner.balance = owner.income - owner.expense; owner.moved += cents;
    byOwner.set(row.owner_user_id, owner);
  }
  return { income, expense, balance: income - expense, byOwner };
}

export interface FinanceAnalyticMovement {
  paymentMethod?: FinancePaymentMethod | null;
  scope?: FinanceTransactionScope;
  id: string; title: string; type: 'income' | 'expense'; amount: bigint;
  date: string; categoryId: string | null; cardId?: string; invoiceId?: string;
  installmentNumber?: number; installmentCount?: number; adjustment?: boolean;
  recurring?: boolean; reversed?: boolean;
}

/** Monthly analytical ledger; cash settlement of a card is already recognized by its installments. */
export function financeAnalyticMovements(rows: readonly FinanceTransaction[], installments: readonly CreditAnalyticInstallment[] = [], creditScope?: FinanceTransactionScope) {
  const movements: FinanceAnalyticMovement[] = [];
  const purchaseScopes = new Map(rows.filter(row => row.credit_purchase_id).map(row => [row.credit_purchase_id!, row.scope]));
  // Shared reads omit refunded. A linked adjustment in this period is also
  // authoritative evidence of a refund, without inspecting titles or fetching history.
  const refundedPurchaseIds = new Set(installments.filter(row => row.adjustment).map(row => row.id));
  for (const row of new Map(rows.map(row => [row.id, row])).values()) {
    if (row.source === 'credit_invoice_payment' || row.credit_purchase_id) continue;
    validateAmount(row);
    movements.push({ id: `cash:${row.id}`, title: row.title, type: row.type, amount: BigInt(row.amount_cents),
      date: row.occurred_at, categoryId: row.category_id ?? null, paymentMethod: row.payment_method, scope: row.scope });
  }
  for (const purchase of new Map(installments.map(row => [row.installment_id, row])).values()) {
    if (!Number.isSafeInteger(purchase.amount_cents) || (purchase.amount_cents <= 0 && !purchase.adjustment)) throw new Error('Parcela com valor inválido.');
    movements.push({ id: `credit:${purchase.installment_id}`, title: purchase.title, type: 'expense',
      amount: BigInt(purchase.amount_cents), date: purchase.competence_date, categoryId: purchase.category_id ?? null,
      cardId: purchase.card_id ?? undefined, invoiceId: purchase.invoice_id, paymentMethod: 'credit_card', scope: creditScope ?? purchaseScopes.get(purchase.id), installmentNumber: purchase.installment_number,
      installmentCount: purchase.installment_count, adjustment: purchase.adjustment, recurring: Boolean(purchase.recurring_rule_id),
      reversed: isFinanceReversedOriginal({ refunded: purchase.refunded || refundedPurchaseIds.has(purchase.id), adjustment: purchase.adjustment }) });
  }
  return movements.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

/** Presentation only: unresolved scope never implies a shared movement. */
export function financeMovementScopeLabel(scope?: FinanceTransactionScope) {
  return scope === 'couple' ? 'Do casal' : null;
}

/** Refund adjustments can also carry refunded=true; only cross out the original. */
export function isFinanceReversedOriginal(row: { refunded?: boolean; adjustment?: boolean }) {
  return row.refunded === true && !row.adjustment;
}

export type FinanceMovementSort = 'newest' | 'oldest' | 'largest' | 'smallest';

/** Sort a copy: civil ISO date, integer magnitude, then deterministic date/ID ties. */
export function sortFinanceMovements(rows: readonly FinanceAnalyticMovement[], order: FinanceMovementSort) {
  return [...rows].sort((a, b) => {
    const dateOrder = b.date.localeCompare(a.date);
    if (order === 'newest' || order === 'oldest') {
      return (order === 'oldest' ? -dateOrder : dateOrder) || b.id.localeCompare(a.id);
    }
    const left = a.amount < 0n ? -a.amount : a.amount;
    const right = b.amount < 0n ? -b.amount : b.amount;
    const amountOrder = left === right ? 0 : left > right ? -1 : 1;
    return (order === 'smallest' ? -amountOrder : amountOrder) || dateOrder || b.id.localeCompare(a.id);
  });
}

export function financeAnalyticTotals(movements: readonly FinanceAnalyticMovement[]) {
  let income = 0n, expense = 0n;
  for (const row of movements) {
    if (row.type === 'income') income += row.amount;
    else expense += row.amount;
  }
  return { income, expense, result: income - expense };
}

export function filterFinanceAnalyticMovements(movements: readonly FinanceAnalyticMovement[], filter: 'all' | 'income' | 'expense') {
  return filter === 'all' ? movements : movements.filter(row => row.type === filter);
}

export function formatFinanceResult(cents: bigint) {
  return `${cents > 0n ? '+ ' : cents < 0n ? '- ' : ''}${formatFinanceCents(cents < 0n ? -cents : cents)}`;
}

export function financeCategoryTotals(rows: readonly FinanceTransaction[], installments: readonly CreditAnalyticInstallment[] = []) {
  const groups = new Map<string | null, bigint>();
  for (const row of financeAnalyticMovements(rows, installments)) {
    if (row.type !== 'expense') continue;
    groups.set(row.categoryId, (groups.get(row.categoryId) ?? 0n) + row.amount);
  }
  // Only the visual percentage is fractional; financial arithmetic stays in integer cents.
  const positiveTotal = [...groups.values()].reduce((sum, amount) => sum + (amount > 0n ? amount : 0n), 0n);
  return [...groups].filter(([, amount]) => amount !== 0n).map(([categoryId, amount]) => ({ categoryId, amount,
    percent: positiveTotal > 0n && amount > 0n ? Number(amount * 10000n / positiveTotal) / 100 : 0 }))
    .sort((a, b) => a.amount === b.amount ? (a.categoryId ?? '').localeCompare(b.categoryId ?? '') : a.amount > b.amount ? -1 : 1);
}

const WHOLE_FORMAT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export function formatFinanceCents(cents: bigint) {
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : ''}R$\u00a0${WHOLE_FORMAT.format(absolute / 100n)},${(absolute % 100n).toString().padStart(2, '0')}`;
}
