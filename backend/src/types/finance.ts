export type FinanceTransactionType = "income" | "expense";
export type FinanceTransactionScope = "personal" | "couple";
export type FinancePaymentMethod = "cash" | "credit_card";
export type FinanceCategoryType = FinanceTransactionType | "both";

export interface FinanceCategory {
  id: string;
  code: string;
  name: string;
  type: FinanceCategoryType;
  room_id: string | null;
  owner_user_id: string | null;
  scope: FinanceTransactionScope | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface FinanceTransaction {
  credit_purchase_id?: string | null;
  payer_user_id?: string | null;
  payment_method?: FinancePaymentMethod | null;
  source?: 'manual' | 'credit_invoice_payment';
  id: string;
  room_id: string;
  owner_user_id: string;
  type: FinanceTransactionType;
  scope: FinanceTransactionScope;
  title: string;
  category_id: string | null;
  /** Positive safe integer; type determines the financial sign. */
  amount_cents: number;
  currency: string;
  /** Financial calendar day (YYYY-MM-DD), not a timestamp. */
  occurred_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateFinanceTransactionInput {
  payer_user_id?: string | null;
  payment_method?: FinancePaymentMethod | null;
  room_id: string;
  type: FinanceTransactionType;
  scope: FinanceTransactionScope;
  title: string;
  category_id?: string | null;
  amount_cents: number;
  currency?: string;
  occurred_at: string;
  notes?: string | null;
}

export type UpdateFinanceTransactionInput = Partial<Omit<CreateFinanceTransactionInput, "room_id">>;

export interface ListFinanceTransactionsInput {
  room_id: string;
  /** mine includes owned couple transactions; couple includes only shared rows. */
  view: "mine" | "couple";
  /** Inclusive from, exclusive to, both calendar dates. */
  from: string;
  to: string;
  limit: number;
  offset: number;
}

export interface FinanceTransactionPage {
  transactions: FinanceTransaction[];
  next_offset: number | null;
}

export interface CreateFinanceFixedExpenseInput extends Pick<CreateFinanceTransactionInput,
  "room_id" | "scope" | "title" | "category_id" | "amount_cents"> {
  due_day: number;
  start_month: string;
}

export interface FinanceFixedOccurrence extends Omit<CreateFinanceFixedExpenseInput, "start_month"> {
  payment_method?: FinancePaymentMethod;
  credit_purchase_id?: string | null;
  is_active?: boolean;
  credit_recurring_rule_id?: string;
  card_name?: string | null;
  tracking_status?: 'pending' | 'confirmed';
  definition?: FinanceFixedExpense | null;
  id: string;
  fixed_expense_id: string;
  owner_user_id: string;
  month: string;
  due_at: string;
  currency: string;
  status: "pending" | "paid";
  transaction_id: string | null;
  paid_at: string | null;
}

export interface FinanceFixedPayment {
  occurrence: FinanceFixedOccurrence;
  transaction: FinanceTransaction;
}

export interface FinanceFixedExpense extends CreateFinanceFixedExpenseInput { id: string; owner_user_id: string; credit_recurring_rule?: import('./financeCredit').CreditRecurringRule; }
export type UpdateFinanceFixedExpenseInput = Omit<CreateFinanceFixedExpenseInput, "room_id" | "start_month">;
export interface FinanceDeleteResult { occurrence: FinanceFixedOccurrence | null; }
export type FinanceSavingsMovementType = 'deposit' | 'withdrawal';
export interface FinanceSavingsAccount {
  id: string; room_id: string; owner_user_id: string; name: string; created_at: string; updated_at: string;
}
export interface FinanceSavingsMovement {
  id: string; savings_account_id: string; room_id: string; owner_user_id: string;
  type: FinanceSavingsMovementType; amount_cents: number; request_id: string; balance_month: string;
  occurred_at: string; created_at: string;
}
export interface FinanceSavingsSnapshot {
  account: FinanceSavingsAccount | null;
  /** Aggregate cents/version are strings to preserve precision beyond JSON's safe integer range. */
  balance_cents: string; version: string; history: FinanceSavingsMovement[];
}
export interface CreateFinanceSavingsMovementInput {
  room_id: string; month: string; type: FinanceSavingsMovementType; amount_cents: number; request_id: string;
}
export interface FinanceSavingsResult { snapshot: FinanceSavingsSnapshot; movement: FinanceSavingsMovement; }
