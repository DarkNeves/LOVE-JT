import { FinanceError, financeRoomId, parseCreateFinanceTransaction } from "./finance";
import type { CreateFinanceFixedExpenseInput } from "../types/finance";

function fields(value: unknown, allowed: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new FinanceError(400, "Dados de gasto fixo inválidos.");
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new FinanceError(400, "Campo financeiro desconhecido ou protegido.");
  return input;
}

// Reuse existing civil-date, title, cents, scope and category-ID validation.
export function fixedFinanceDate(value: unknown): string {
  return parseCreateFinanceTransaction({ room_id: "validation", type: "expense", title: "validation", amount_cents: 1, occurred_at: value }).occurred_at;
}

export function fixedFinanceMonth(value: unknown) {
  const month = fixedFinanceDate(value);
  if (!month.endsWith("-01")) throw new FinanceError(400, "Informe o primeiro dia do mês programado.");
  return month;
}

export function parseCreateFinanceFixedExpense(value: unknown): CreateFinanceFixedExpenseInput {
  const input = fields(value, ["room_id", "scope", "title", "category_id", "amount_cents", "due_day", "start_month"]);
  if (typeof input.due_day !== "number" || !Number.isInteger(input.due_day) || input.due_day < 1 || input.due_day > 31) {
    throw new FinanceError(400, "Informe um dia de vencimento entre 1 e 31.");
  }
  const start_month = fixedFinanceMonth(input.start_month);
  const parsed = parseCreateFinanceTransaction({
    room_id: input.room_id, type: "expense", title: input.title, amount_cents: input.amount_cents,
    scope: input.scope ?? "personal", category_id: input.category_id ?? null, occurred_at: start_month,
  });
  return { room_id: parsed.room_id, scope: parsed.scope, title: parsed.title,
    category_id: parsed.category_id, amount_cents: parsed.amount_cents, due_day: input.due_day, start_month };
}

export function parseListFinanceFixedOccurrences(value: unknown) {
  const input = fields(value, ["room_id", "month", "view"]);
  if (input.view !== "mine" && input.view !== "couple") throw new FinanceError(400, "Visão financeira inválida.");
  return { room_id: financeRoomId(input.room_id), month: fixedFinanceMonth(input.month), view: input.view };
}

export function parseFinanceFixedPayment(value: unknown) {
  const input = fields(value, ["paid_on"]);
  return { paid_on: fixedFinanceDate(input.paid_on) };
}

export function parseUpdateFinanceFixedExpense(value: unknown) {
  const input = fields(value, ["scope", "title", "category_id", "amount_cents", "due_day"]);
  const { room_id: _room, start_month: _month, ...update } = parseCreateFinanceFixedExpense({ ...input,
    room_id: "validation", start_month: "2000-01-01" });
  return update;
}
