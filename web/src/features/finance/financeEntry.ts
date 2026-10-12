import type { CreateFinanceTransactionInput, FinanceCategory, FinanceTransactionScope, FinanceTransactionType, FinancePaymentMethod } from '../../types/domain';
import { localDateInputValue } from '../../utils/date';

// Matches the Stage 1 API/database limit, counted as Unicode characters.
export const FINANCE_TITLE_MAX_LENGTH = 160;

export class FinanceEntryError extends Error {
  constructor(readonly field: 'amount' | 'title' | 'category' | 'room' | 'due_day' | 'card' | 'date' | 'payer', message: string) {
    super(message);
  }
}

export function withFinancePayer(input: CreateFinanceTransactionInput, payerId: string, method: FinancePaymentMethod,
  userId: string, partnerId: string, legacy = false): CreateFinanceTransactionInput {
  if (input.type !== 'expense' || input.scope !== 'couple') return { ...input, payer_user_id: null, payment_method: null };
  if (!payerId && legacy && method === 'cash') return { ...input, payer_user_id: null, payment_method: null };
  if (!payerId || (payerId !== userId && payerId !== partnerId)) throw new FinanceEntryError('payer', 'Selecione quem pagou este gasto.');
  if (method !== 'cash' && method !== 'credit_card') throw new FinanceEntryError('payer', 'Selecione a forma de pagamento.');
  return { ...input, payer_user_id: payerId, payment_method: method };
}

/** Parse decimal text directly into integer cents. Never parse a floating amount. */
export function parseBrlAmount(value: string): number | null {
  const text = value.trim();
  if (!text || text.length > 32) return null;
  if (!/^\d+(?:,\d{0,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split(',');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents <= 0n || cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(cents);
}

export function formatBrlAmount(cents: number): string {
  const exact = BigInt(cents);
  const whole = (exact / 100n).toString();
  return `${whole},${(exact % 100n).toString().padStart(2, '0')}`;
}

/** Allow incomplete editing states, but never letters, signs, dots or excess decimals. */
export function isBrlAmountInput(value: string) {
  return value.length <= 32 && /^\d*(?:,\d{0,2})?$/.test(value);
}

export function compatibleFinanceCategories(
  categories: readonly FinanceCategory[], type: FinanceTransactionType,
  scope: FinanceTransactionScope, roomId: string,
) {
  return categories.filter((category) => (
    (category.type === type || category.type === 'both')
    && (category.room_id === null || (category.room_id === roomId
      && (category.scope === 'couple' || (category.scope === 'personal' && scope === 'personal'))))
  ));
}

export interface FinanceEntryDraft {
  type: FinanceTransactionType;
  scope: FinanceTransactionScope;
  amount: string;
  title: string;
  categoryId: string;
}

export function createFinanceEntryInput(
  draft: FinanceEntryDraft, roomId: string, categories: readonly FinanceCategory[], now = new Date(),
): CreateFinanceTransactionInput {
  if (!roomId.trim()) throw new FinanceEntryError('room', 'Seu espaço compartilhado ainda não está disponível.');
  const amountCents = parseBrlAmount(draft.amount);
  if (amountCents === null) throw new FinanceEntryError('amount', 'Informe um valor maior que zero, com até duas casas decimais e dentro do limite permitido.');
  const title = draft.title.trim();
  if (!title || Array.from(title).length > FINANCE_TITLE_MAX_LENGTH) {
    throw new FinanceEntryError('title', `Informe o que foi, com até ${FINANCE_TITLE_MAX_LENGTH} caracteres.`);
  }
  if (draft.categoryId && !compatibleFinanceCategories(categories, draft.type, draft.scope, roomId)
    .some((category) => category.id === draft.categoryId)) {
    throw new FinanceEntryError('category', 'Selecione uma categoria compatível com esta movimentação.');
  }
  if (!Number.isFinite(now.getTime()) || now.getFullYear() < 1000 || now.getFullYear() > 9999) {
    throw new FinanceEntryError('room', 'Confira a data do dispositivo antes de adicionar.');
  }
  // Explicit allowlist: no owner, audit timestamps or payer can enter this payload.
  return {
    room_id: roomId,
    type: draft.type,
    scope: draft.scope,
    title,
    category_id: draft.categoryId || null,
    amount_cents: amountCents,
    currency: 'BRL',
    occurred_at: localDateInputValue(now),
  };
}
