import type { FinanceService } from '../../services/finance';
import type { FinanceTransaction, ListFinanceTransactionsInput, CreditAnalyticInstallment } from '../../types/domain';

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
    && (query.view === 'mine' ? row.owner_user_id === userId : row.scope === 'couple');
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
    if (!matchesFinanceMonth(row, query, userId)) continue;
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

export function financeTotals(rows: readonly FinanceTransaction[]) {
  let income = 0n;
  let expense = 0n;
  const byOwner = new Map<string, { income: bigint; expense: bigint; balance: bigint; moved: bigint }>();
  for (const row of rows) {
    validateAmount(row);
    const cents = BigInt(row.amount_cents);
    const owner = byOwner.get(row.owner_user_id) ?? { income: 0n, expense: 0n, balance: 0n, moved: 0n };
    if (row.type === 'income') { income += cents; owner.income += cents; }
    else { expense += cents; owner.expense += cents; }
    owner.balance = owner.income - owner.expense;
    owner.moved += cents;
    byOwner.set(row.owner_user_id, owner);
  }
  return { income, expense, balance: income - expense, byOwner };
}

export function financeCategoryTotals(rows: readonly FinanceTransaction[], installments: readonly CreditAnalyticInstallment[] = []) {
  const groups = new Map<string | null, bigint>();
  let total = 0n;
  for (const row of new Map(rows.map(row => [row.id, row])).values()) {
    if (row.type !== 'expense' || row.source === 'credit_invoice_payment') continue;
    validateAmount(row);
    const amount = BigInt(row.amount_cents);
    const category = row.category_id ?? null;
    groups.set(category, (groups.get(category) ?? 0n) + amount);
    total += amount;
  }
  for (const purchase of new Map(installments.map(row => [row.installment_id, row])).values()) {
    if (!Number.isSafeInteger(purchase.amount_cents) || (purchase.amount_cents <= 0 && !purchase.adjustment)) throw new Error('Parcela com valor inválido.');
    const amount = BigInt(purchase.amount_cents);
    groups.set(purchase.category_id, (groups.get(purchase.category_id) ?? 0n) + amount);
    total += amount;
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
