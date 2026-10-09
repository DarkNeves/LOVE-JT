import supabase, { getServiceRoleSupabaseClient } from "../../utils/supabase";
import type {
  CreateFinanceTransactionInput,
  FinanceCategory,
  FinanceTransaction,
  FinanceTransactionPage,
  ListFinanceTransactionsInput,
  UpdateFinanceTransactionInput,
  CreateFinanceFixedExpenseInput,
  FinanceFixedOccurrence,
  FinanceFixedPayment,
  FinanceFixedExpense,
  FinanceDeleteResult,
  UpdateFinanceFixedExpenseInput,
  CreateFinanceSavingsMovementInput, FinanceSavingsSnapshot, FinanceSavingsResult,
} from "../types/finance";

const TRANSACTION_COLUMNS = "id, room_id, owner_user_id, type, scope, title, category_id, amount_cents, currency, occurred_at, notes, created_at, updated_at, source";

export async function getSavings(roomId: string): Promise<FinanceSavingsSnapshot> {
  const { data, error } = await supabase.rpc('get_finance_savings', { p_room_id: roomId });
  if (error) throw error;
  return data as FinanceSavingsSnapshot;
}
export async function moveSavings(input: CreateFinanceSavingsMovementInput): Promise<FinanceSavingsResult> {
  const { data, error } = await supabase.rpc('move_finance_savings', {
    p_room_id: input.room_id, p_month: input.month, p_type: input.type,
    p_amount_cents: input.amount_cents, p_request_id: input.request_id,
  });
  if (error) throw error;
  return data as FinanceSavingsResult;
}

export async function deleteFixedExpense(id: string, userId: string): Promise<boolean> {
  // The authenticated read enforces room membership/RLS before privileged deletion.
  const { data: owned, error: readError } = await supabase.from("finance_fixed_expenses")
    .select("id, room_id").eq("id", id).eq("owner_user_id", userId).maybeSingle();
  if (readError) throw readError;
  if (!owned) return false;
  // Existing FK rules remove schedule occurrences, never their paid transactions.
  const { data, error } = await getServiceRoleSupabaseClient().from("finance_fixed_expenses")
    .delete().eq("id", id).eq("room_id", owned.room_id).eq("owner_user_id", userId).select("id").maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function listCategories(roomId: string): Promise<FinanceCategory[]> {
  const columns = "id, code, name, type, room_id, owner_user_id, scope, sort_order, created_at, updated_at";
  // Parameterized filters keep text room IDs out of PostgREST's OR grammar.
  const results = await Promise.all([
    supabase.from("finance_categories").select(columns).is("room_id", null),
    supabase.from("finance_categories").select(columns).eq("room_id", roomId),
  ]);
  for (const result of results) if (result.error) throw result.error;
  return results.flatMap((result) => (result.data ?? []) as FinanceCategory[])
    .sort((left, right) => left.sort_order - right.sort_order || left.id.localeCompare(right.id));
}

export async function isRoomMember(roomId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_room_member", { p_room_id: roomId });
  if (error) throw error;
  return data === true;
}

export async function listTransactions(input: ListFinanceTransactionsInput, userId: string): Promise<FinanceTransactionPage> {
  let query = supabase.from("finance_transactions").select(TRANSACTION_COLUMNS)
    .eq("room_id", input.room_id).gte("occurred_at", input.from).lt("occurred_at", input.to);
  query = input.view === "mine" ? query.eq("owner_user_id", userId) : query.eq("scope", "couple");
  const { data, error } = await query.order("occurred_at", { ascending: false })
    .order("id", { ascending: false }).range(input.offset, input.offset + input.limit);
  if (error) throw error;
  const rows = (data ?? []) as FinanceTransaction[];
  return {
    transactions: rows.slice(0, input.limit),
    next_offset: rows.length > input.limit ? input.offset + input.limit : null,
  };
}

export async function createTransaction(input: CreateFinanceTransactionInput): Promise<FinanceTransaction> {
  // Input is allowlisted by the service. The database derives owner from auth.uid().
  const { data, error } = await supabase.from("finance_transactions")
    .insert(input).select(TRANSACTION_COLUMNS).single();
  if (error) throw error;
  return data as FinanceTransaction;
}

export async function updateTransaction(id: string, userId: string, input: UpdateFinanceTransactionInput): Promise<FinanceTransaction | null> {
  const { data, error } = await supabase.from("finance_transactions")
    .update(input).eq("id", id).eq("owner_user_id", userId)
    .select(TRANSACTION_COLUMNS).maybeSingle();
  if (error) throw error;
  return data as FinanceTransaction | null;
}

export async function deleteTransaction(id: string): Promise<FinanceDeleteResult> {
  const { data, error } = await supabase.rpc("delete_finance_transaction", { p_transaction_id: id });
  if (error) throw error;
  return data as FinanceDeleteResult;
}

export async function createFixedExpense(input: CreateFinanceFixedExpenseInput): Promise<FinanceFixedOccurrence> {
  const { data, error } = await supabase.rpc("create_finance_fixed_expense", {
    p_room_id: input.room_id, p_scope: input.scope, p_title: input.title, p_category_id: input.category_id ?? null,
    p_amount_cents: input.amount_cents, p_due_day: input.due_day, p_start_month: input.start_month,
  });
  if (error) throw error;
  return data as FinanceFixedOccurrence;
}

export async function listFixedOccurrences(input: { room_id: string; month: string; view: string }): Promise<FinanceFixedOccurrence[]> {
  const { data, error } = await supabase.rpc("list_finance_fixed_occurrences", {
    p_room_id: input.room_id, p_month: input.month, p_view: input.view,
  });
  if (error) throw error;
  return data as FinanceFixedOccurrence[];
}

export async function payFixedOccurrence(id: string, paidOn: string): Promise<FinanceFixedPayment> {
  const { data, error } = await supabase.rpc("pay_finance_fixed_occurrence", { p_occurrence_id: id, p_paid_on: paidOn });
  if (error) throw error;
  return data as FinanceFixedPayment;
}

export async function editFixedExpense(id: string, input: UpdateFinanceFixedExpenseInput): Promise<FinanceFixedExpense> {
  const { data, error } = await supabase.rpc("edit_finance_fixed_expense", {
    p_fixed_expense_id: id, p_scope: input.scope, p_title: input.title, p_category_id: input.category_id ?? null,
    p_amount_cents: input.amount_cents, p_due_day: input.due_day,
  });
  if (error) throw error;
  return data as FinanceFixedExpense;
}
