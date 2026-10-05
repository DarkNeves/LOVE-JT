import type { CreateFinanceFixedExpenseInput, CreateFinanceTransactionInput, FinanceFixedExpense, FinanceFixedOccurrence } from '../../types/domain';
import { FinanceEntryError } from './financeEntry';

export function createFixedExpenseInput(input: CreateFinanceTransactionInput, day: string): CreateFinanceFixedExpenseInput {
  if (input.type !== 'expense' || !/^\d{1,2}$/.test(day) || Number(day) < 1 || Number(day) > 31) {
    throw new FinanceEntryError('due_day', 'Informe um dia do mês entre 1 e 31.');
  }
  return { room_id: input.room_id, scope: input.scope, title: input.title, category_id: input.category_id,
    amount_cents: input.amount_cents, due_day: Number(day), start_month: `${input.occurred_at.slice(0, 7)}-01` };
}

export function mergeFixedOccurrences(rows: readonly FinanceFixedOccurrence[], additions: readonly FinanceFixedOccurrence[],
  roomId: string, userId: string, month: string, view: 'mine' | 'couple') {
  const byId = new Map<string, FinanceFixedOccurrence>();
  for (const row of [...rows, ...additions]) {
    if (row.room_id !== roomId || row.month !== month || (view === 'mine' ? row.owner_user_id !== userId : row.scope !== 'couple')) continue;
    if (!Number.isSafeInteger(row.amount_cents) || row.amount_cents <= 0 || row.currency !== 'BRL'
      || (row.status !== 'pending' && row.status !== 'paid')) throw new Error('O servidor retornou um gasto programado inválido.');
    const previous = byId.get(row.id);
    // A stale GET must never regress a confirmed payment to pending.
    if (previous?.status === 'paid' && row.status !== 'paid') continue;
    byId.set(row.id, row);
  }
  return [...byId.values()].sort((a, b) => a.due_at.localeCompare(b.due_at) || a.id.localeCompare(b.id));
}

export function editedFixedOccurrence(row: FinanceFixedOccurrence, definition: FinanceFixedExpense): FinanceFixedOccurrence {
  if (row.status === 'paid') return { ...row, definition };
  const [year, month] = row.month.split('-').map(Number);
  const day = Math.min(definition.due_day, new Date(year, month, 0, 12).getDate());
  return { ...row, definition, title: definition.title, amount_cents: definition.amount_cents,
    category_id: definition.category_id, scope: definition.scope, due_day: definition.due_day,
    due_at: `${row.month.slice(0, 7)}-${String(day).padStart(2, '0')}` };
}
