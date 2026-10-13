import { FinanceError, financeUuid } from '../domain/finance';
import * as model from '../models/financeExpenseChecklistModel';
import type { FinanceExpenseChecklistFields } from '../types/financeExpenseChecklist';
function owner(userId: string) { if (!userId) throw new FinanceError(401, 'Entre para acessar suas contas anotadas.'); return userId; }
function body(value: unknown, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FinanceError(400, 'Dados da anotação inválidos.');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new FinanceError(400, 'Campo da anotação desconhecido ou protegido.');
  return input;
}
function fields(input: Record<string, unknown>): FinanceExpenseChecklistFields {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (Array.from(title).length < 2 || Array.from(title).length > 160) throw new FinanceError(400, 'Informe um título de 2 a 160 caracteres.');
  if (typeof input.amount_cents !== 'number' || !Number.isSafeInteger(input.amount_cents) || input.amount_cents <= 0) throw new FinanceError(400, 'Informe um valor positivo em centavos.');
  return { title, amount_cents: input.amount_cents };
}
function month(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])-01$/.test(value)) throw new FinanceError(400, 'Informe uma competência mensal válida.');
  return value;
}
export function list(userId: string, competenceMonth: unknown) { return model.list(owner(userId), month(competenceMonth)); }
export function create(userId: string, value: unknown) {
  owner(userId); const input = body(value, ['id', 'title', 'amount_cents', 'competence_month']);
  return model.create(userId, { id: financeUuid(input.id), competence_month: month(input.competence_month), ...fields(input) });
}
export function edit(userId: string, id: unknown, value: unknown) {
  owner(userId); return model.update(userId, financeUuid(id), fields(body(value, ['title', 'amount_cents'])));
}
export function status(userId: string, id: unknown, value: unknown) {
  owner(userId); const input = body(value, ['status']);
  if (input.status !== 'pending' && input.status !== 'done') throw new FinanceError(400, 'Status da anotação inválido.');
  return model.update(userId, financeUuid(id), { status: input.status });
}
export function remove(userId: string, id: unknown) { return model.remove(owner(userId), financeUuid(id)); }
