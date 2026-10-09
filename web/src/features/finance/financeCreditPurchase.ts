import type { CreateCreditPurchaseInput, FinanceCategory, FinanceCreditCard } from '../../types/domain';
import { createFinanceEntryInput, FinanceEntryError, type FinanceEntryDraft } from './financeEntry';
import { localDateInputValue } from '../../utils/date';

export function createCreditPurchaseFields(draft: FinanceEntryDraft & { cardId: string; purchaseDate: string; installmentCount?: number },
  roomId: string, userId: string, categories: readonly FinanceCategory[], cards: readonly FinanceCreditCard[]): Omit<CreateCreditPurchaseInput, 'idempotency_key'> {
  const input = createFinanceEntryInput(draft, roomId, categories);
  if (draft.type !== 'expense' || draft.scope !== 'personal') throw new FinanceEntryError('card', 'Compras no cartão são pessoais.');
  if (!input.category_id) throw new FinanceEntryError('category', 'Selecione a categoria da compra.');
  if (!cards.some(card => card.id === draft.cardId && card.is_active && card.owner_user_id === userId && card.room_id === roomId)) {
    throw new FinanceEntryError('card', 'Selecione um cartão ativo.');
  }
  const date = new Date(`${draft.purchaseDate}T12:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.purchaseDate) || !Number.isFinite(date.getTime())
    || date.getFullYear() < 1000 || localDateInputValue(date) !== draft.purchaseDate) throw new FinanceEntryError('date', 'Informe uma data válida para a compra.');
  const count = draft.installmentCount ?? 1;
  if (!Number.isInteger(count) || count < 1 || count > 120 || count > input.amount_cents) throw new FinanceEntryError('amount', 'Informe de 1 a 120 parcelas, com pelo menos um centavo em cada uma.');
  return { card_id: draft.cardId, title: input.title, category_id: input.category_id,
    total_amount_cents: input.amount_cents, purchase_date: draft.purchaseDate, installment_count: count };
}
export function creditInstallmentPreview(total: number, count: number) {
  if (!Number.isSafeInteger(total) || total < count || !Number.isInteger(count) || count < 1 || count > 120) return [];
  const cents = BigInt(total), n = BigInt(count), base = cents / n, remainder = cents % n;
  return [{ count: Number(remainder), amount: base + 1n }, { count: count - Number(remainder), amount: base }].filter(row => row.count > 0);
}

/** Identical validated payloads retain their key after an ambiguous network failure. */
export class CreditPurchaseAttempt {
  private attempts = new Map<string, string>();
  input<T extends object>(fields: T, generate = () => crypto.randomUUID()): T & { idempotency_key: string } {
    const fingerprint = JSON.stringify(fields);
    let key = this.attempts.get(fingerprint);
    if (!key) { key = generate(); this.attempts.set(fingerprint, key); }
    return { ...fields, idempotency_key: key };
  }
}
