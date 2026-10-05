import { FinanceError, financeRoomId, financeUuid } from './finance';
import type { CreateFinanceSavingsMovementInput } from '../types/finance';

function inputRecord(value: unknown, fields: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FinanceError(400, 'Dados da Caixinha inválidos.');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !fields.includes(key))) throw new FinanceError(400, 'Campo da Caixinha desconhecido ou protegido.');
  return input;
}
export function parseFinanceSavingsQuery(value: unknown) {
  const input = inputRecord(value, ['room_id']);
  return { room_id: financeRoomId(input.room_id) };
}
export function parseFinanceSavingsMovement(value: unknown): CreateFinanceSavingsMovementInput {
  const input = inputRecord(value, ['room_id', 'month', 'type', 'amount_cents', 'request_id']);
  if (typeof input.month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])-01$/.test(input.month)) {
    throw new FinanceError(400, 'Mês financeiro inválido.');
  }
  if (input.type !== 'deposit' && input.type !== 'withdrawal') throw new FinanceError(400, 'Tipo de transferência inválido.');
  if (typeof input.amount_cents !== 'number' || !Number.isSafeInteger(input.amount_cents) || input.amount_cents <= 0) {
    throw new FinanceError(400, 'Informe um valor positivo válido em centavos.');
  }
  return { room_id: financeRoomId(input.room_id), month: input.month, type: input.type,
    amount_cents: input.amount_cents, request_id: financeUuid(input.request_id) };
}
