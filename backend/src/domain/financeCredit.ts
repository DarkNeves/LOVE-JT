import { FinanceError, financeRoomId, financeUuid, parseCreateFinanceTransaction, parseListFinanceTransactions } from './finance';
import type { CreateCreditCardInput, CreateCreditPurchaseInput, UpdateCreditCardInput, CreditRecurringFields, CreateCreditRecurringInput } from '../types/financeCredit';

function record(value: unknown, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FinanceError(400, 'Dados de cartão inválidos.');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new FinanceError(400, 'Campo de cartão desconhecido ou protegido.');
  return input;
}
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || Array.from(value.trim()).length > max) {
    throw new FinanceError(400, `Informe um texto de 1 a ${max} caracteres.`);
  }
  return value.trim();
}
function integer(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new FinanceError(400, 'Informe um inteiro positivo válido.');
  }
  return value;
}
export function parseCreditCardQuery(value: unknown) {
  const input = record(value, ['room_id']);
  return { room_id: financeRoomId(input.room_id) };
}
export function parseCreditSettlement(value: unknown) {
  const input = record(value, ['idempotency_key']);
  return { idempotency_key: text(input.idempotency_key, 200) };
}
export function parseCreditInvoicePage(value: unknown) {
  const input = record(value, ['offset']);
  return parseCreditCardDetailsQuery({ date: '2000-01-01', offset: input.offset }).offset;
}
export function parseCreateCreditCard(value: unknown): CreateCreditCardInput {
  const input = record(value, ['room_id', 'name', 'issuer_code', 'color_hex', 'last4', 'brand', 'credit_limit_cents', 'closing_day', 'due_day']);
  if (input.last4 != null && (typeof input.last4 !== 'string' || !/^\d{4}$/.test(input.last4))) throw new FinanceError(400, 'Informe quatro dígitos finais.');
  if (input.color_hex != null && (typeof input.color_hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(input.color_hex))) throw new FinanceError(400, 'Cor inválida.');
  return { room_id: financeRoomId(input.room_id), name: text(input.name, 160), issuer_code: text(input.issuer_code, 50),
    color_hex: input.color_hex as string ?? null, last4: input.last4 as string ?? null,
    brand: input.brand == null ? null : text(input.brand, 50), credit_limit_cents: integer(input.credit_limit_cents, Number.MAX_SAFE_INTEGER),
    closing_day: integer(input.closing_day, 31), due_day: integer(input.due_day, 31) };
}
export function parseCreateCreditPurchase(value: unknown): CreateCreditPurchaseInput {
  const input = record(value, ['card_id', 'title', 'category_id', 'total_amount_cents', 'purchase_date', 'installment_count', 'idempotency_key']);
  // Reuse existing title, date, UUID and safe cents validation without creating a cash transaction.
  const validated = parseCreateFinanceTransaction({ room_id: 'validation', type: 'expense', title: input.title,
    amount_cents: input.total_amount_cents, occurred_at: input.purchase_date, category_id: input.category_id });
  const count = integer(input.installment_count, 120);
  if (count > validated.amount_cents) throw new FinanceError(400, 'Cada parcela precisa ter ao menos um centavo.');
  return { card_id: financeUuid(input.card_id), category_id: financeUuid(input.category_id), title: validated.title,
    total_amount_cents: validated.amount_cents, purchase_date: validated.occurred_at,
    installment_count: count, idempotency_key: text(input.idempotency_key, 200) };
}
export function parseUpdateCreditCard(value: unknown): UpdateCreditCardInput {
  const input = record(value, ['name', 'issuer_code', 'color_hex', 'last4', 'brand', 'credit_limit_cents', 'closing_day', 'due_day']);
  const { room_id: _room, ...result } = parseCreateCreditCard({ ...input, room_id: 'validation' });
  return result;
}
export function parseCreditCardDetailsQuery(value: unknown) {
  const input = record(value, ['date', 'offset']);
  const validated = parseCreateFinanceTransaction({ room_id: 'validation', type: 'expense', title: 'validation', amount_cents: 1, occurred_at: input.date });
  const offset = parseListFinanceTransactions({ room_id: 'validation', view: 'mine', from: '2000-01-01', to: '2000-02-01', offset: input.offset }).offset!;
  return { date: validated.occurred_at, offset };
}
export function parseCreditPurchasesQuery(value: unknown) {
  const input = record(value, ['room_id', 'from', 'to', 'limit', 'offset']);
  const { view: _view, ...query } = parseListFinanceTransactions({ ...input, view: 'mine' });
  return query;
}
export function parseRecurringFields(value: unknown): CreditRecurringFields {
  const input = record(value, ['title', 'category_id', 'amount_cents', 'recurrence_day']);
  const purchase = parseCreateCreditPurchase({ card_id: '11111111-1111-4111-8111-111111111111', title: input.title,
    category_id: input.category_id, total_amount_cents: input.amount_cents, purchase_date: '2000-01-01', installment_count: 1, idempotency_key: 'validation' });
  return { title: purchase.title, category_id: purchase.category_id, amount_cents: purchase.total_amount_cents, recurrence_day: integer(input.recurrence_day, 31) };
}
export function parseCreateRecurring(value: unknown): CreateCreditRecurringInput {
  const input = record(value, ['card_id', 'title', 'category_id', 'amount_cents', 'recurrence_day', 'starts_on', 'idempotency_key']);
  const fields = parseRecurringFields({ title: input.title, category_id: input.category_id, amount_cents: input.amount_cents, recurrence_day: input.recurrence_day });
  const { date } = parseCreditCardDetailsQuery({ date: input.starts_on });
  return { ...fields, card_id: financeUuid(input.card_id), starts_on: date, idempotency_key: text(input.idempotency_key, 200) };
}
export function parseFutureQuery(value: unknown) {
  const input = record(value, ['date', 'offset']);
  const query = parseCreditCardDetailsQuery(input);
  if (query.offset > 117) throw new FinanceError(400, 'Horizonte máximo de 120 meses.');
  return query;
}
export function parseRecurringQuery(value: unknown) {
  const input = record(value, ['card_id', 'offset']); return { card_id: financeUuid(input.card_id),
    offset: parseCreditCardDetailsQuery({ date: '2000-01-01', offset: input.offset }).offset };
}
export function parseInstallmentQuery(value: unknown) {
  const input = record(value, ['room_id', 'from', 'to', 'limit', 'offset', 'card_id', 'basis']);
  const { card_id, basis, ...period } = input;
  if (basis != null && basis !== 'invoice') throw new FinanceError(400, 'Critério de fatura inválido.');
  return { ...parseCreditPurchasesQuery(period), card_id: card_id == null ? undefined : financeUuid(card_id), basis: basis as 'invoice' | undefined };
}

export function parseSharedCreditPurchase(value: unknown): import('../types/financeCredit').CreateSharedCreditPurchaseInput {
  const input = record(value, ['room_id', 'payer_user_id', 'card_id', 'title', 'category_id', 'total_amount_cents', 'purchase_date', 'installment_count', 'idempotency_key']);
  const { room_id, payer_user_id, ...purchase } = input;
  return { ...parseCreateCreditPurchase(purchase), room_id: financeRoomId(room_id), payer_user_id: financeUuid(payer_user_id) };
}
export function parseCreditFixed(value: unknown): import('../types/financeCredit').CreateCreditFixedInput {
  const input = record(value, ['room_id', 'scope', 'card_id', 'title', 'category_id', 'amount_cents', 'starts_on', 'recurrence_day', 'idempotency_key']);
  const { room_id, scope, ...recurring } = input;
  if (scope !== 'personal' && scope !== 'couple') throw new FinanceError(400, 'Escopo inválido.');
  return { ...parseCreateRecurring(recurring), room_id: financeRoomId(room_id), scope };
}
