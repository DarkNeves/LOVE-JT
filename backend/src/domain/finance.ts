import type {
  CreateFinanceTransactionInput,
  ListFinanceTransactionsInput,
  UpdateFinanceTransactionInput,
} from "../types/finance";

export class FinanceError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WRITABLE_FIELDS = ["type", "scope", "title", "category_id", "amount_cents", "currency", "occurred_at", "notes", "payer_user_id", "payment_method"];

function invalid(message: string): never {
  throw new FinanceError(400, message);
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("Dados financeiros inválidos.");
  return value as Record<string, unknown>;
}

function allowFields(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some((field) => !allowed.includes(field))) {
    invalid("Campo financeiro desconhecido ou protegido.");
  }
}

export function financeRoomId(value: unknown): string {
  // Room IDs are existing text invite codes, not UUIDs. Parameterize queries.
  if (typeof value !== "string" || !value.trim() || value.length > 200) invalid("Room inválido.");
  return value.trim();
}

export function financeUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) invalid("Identificador financeiro inválido.");
  return value;
}

function dateOnly(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid("Informe uma data no formato YYYY-MM-DD.");
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1000 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    invalid("Data financeira inválida.");
  }
  return value;
}

function transactionFields(input: Record<string, unknown>): UpdateFinanceTransactionInput {
  const result: UpdateFinanceTransactionInput = {};
  if ('payer_user_id' in input || 'payment_method' in input) {
    if (!('payer_user_id' in input) || !('payment_method' in input)) invalid('Informe pagador e forma de pagamento juntos.');
    result.payer_user_id = input.payer_user_id === null ? null : financeUuid(input.payer_user_id);
    if (input.payment_method !== null && input.payment_method !== 'cash' && input.payment_method !== 'credit_card') invalid('Forma de pagamento inválida.');
    result.payment_method = input.payment_method as 'cash' | 'credit_card' | null;
    if ((result.payer_user_id === null) !== (result.payment_method === null)) invalid('Informe pagador e forma de pagamento juntos.');
    if (result.payer_user_id !== null && ((input.type !== undefined && input.type !== 'expense') || (input.scope !== undefined && input.scope !== 'couple'))) {
      invalid('Pagador é permitido somente em saídas do casal.');
    }
  }
  if ("type" in input) {
    if (input.type !== "income" && input.type !== "expense") invalid("Tipo financeiro inválido.");
    result.type = input.type;
  }
  if ("scope" in input) {
    if (input.scope !== "personal" && input.scope !== "couple") invalid("Escopo financeiro inválido.");
    result.scope = input.scope;
  }
  if ("title" in input) {
    if (typeof input.title !== "string") invalid("Título financeiro inválido.");
    const title = input.title.trim();
    if (!title || Array.from(title).length > 160) invalid("O título deve ter de 1 a 160 caracteres.");
    result.title = title;
  }
  if ("category_id" in input) {
    result.category_id = input.category_id === null ? null : financeUuid(input.category_id);
  }
  if ("amount_cents" in input) {
    if (typeof input.amount_cents !== "number" || !Number.isSafeInteger(input.amount_cents) || input.amount_cents <= 0) {
      invalid("O valor em centavos deve ser um inteiro positivo seguro.");
    }
    result.amount_cents = input.amount_cents;
  }
  if ("currency" in input) {
    if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency)) invalid("Moeda inválida.");
    result.currency = input.currency;
  }
  if ("occurred_at" in input) result.occurred_at = dateOnly(input.occurred_at);
  if ("notes" in input) {
    if (input.notes !== null && (typeof input.notes !== "string" || Array.from(input.notes).length > 2000)) {
      invalid("A observação deve ter até 2000 caracteres.");
    }
    result.notes = input.notes as string | null;
  }
  return result;
}

export function parseCreateFinanceTransaction(value: unknown): CreateFinanceTransactionInput {
  const input = record(value);
  allowFields(input, ["room_id", ...WRITABLE_FIELDS]);
  for (const field of ["type", "title", "amount_cents", "occurred_at"]) {
    if (!(field in input)) invalid("Informe tipo, título, valor em centavos e data financeira.");
  }
  const fields = transactionFields(input);
  if (fields.payer_user_id != null && (fields.type !== 'expense' || fields.scope !== 'couple')) invalid('Pagador é permitido somente em saídas do casal.');
  return {
    room_id: financeRoomId(input.room_id),
    type: fields.type!,
    scope: fields.scope ?? "personal",
    title: fields.title!,
    category_id: fields.category_id ?? null,
    amount_cents: fields.amount_cents!,
    currency: fields.currency ?? "BRL",
    occurred_at: fields.occurred_at!,
    notes: fields.notes ?? null,
    ...('payer_user_id' in fields ? { payer_user_id: fields.payer_user_id, payment_method: fields.payment_method } : {}),
  };
}

export function parseUpdateFinanceTransaction(value: unknown): UpdateFinanceTransactionInput {
  const input = record(value);
  allowFields(input, WRITABLE_FIELDS);
  if (!Object.keys(input).length) invalid("Informe ao menos um campo para alterar.");
  return transactionFields(input);
}

function paginationInteger(value: unknown, fallback: number, max: number, min: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d{1,16}$/.test(value)) invalid("Paginação inválida.");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) invalid("Paginação inválida.");
  return parsed;
}

export function parseListFinanceTransactions(value: unknown): ListFinanceTransactionsInput {
  const input = record(value);
  allowFields(input, ["room_id", "view", "from", "to", "limit", "offset"]);
  const from = dateOnly(input.from);
  const to = dateOnly(input.to);
  if (to <= from || (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 > 366) {
    invalid("Informe um intervalo de até 366 dias com fim exclusivo posterior ao início.");
  }
  if (input.view !== "mine" && input.view !== "couple") invalid("Visão financeira inválida.");
  return {
    room_id: financeRoomId(input.room_id),
    view: input.view,
    from,
    to,
    limit: paginationInteger(input.limit, 50, 200, 1),
    offset: paginationInteger(input.offset, 0, Number.MAX_SAFE_INTEGER - 201, 0),
  };
}
