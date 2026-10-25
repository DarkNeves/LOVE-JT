/** Individual cents use safe JSON integers, matching Finance. Aggregate cents are strings. */
export interface CreateCreditCardInput {
  room_id: string; name: string; issuer_code: string; color_hex: string | null;
  last4: string | null; brand: string | null; credit_limit_cents: number;
  closing_day: number; due_day: number;
}
export interface CreditCardLimitSummary {
  credit_limit_cents: string; used_limit_cents: string; available_limit_cents: string;
}
export interface FinanceCreditCard extends CreateCreditCardInput {
  current_invoice_cents?: string;
  credit_balance_cents?: string;
  id: string; owner_user_id: string; is_active: boolean; created_at: string; updated_at: string;
  limit: CreditCardLimitSummary;
  has_history: boolean;
}
export type UpdateCreditCardInput = Omit<CreateCreditCardInput, 'room_id'>;
export interface FinanceCreditCardSummary {
  active_count: number; total_outstanding_cents: string; next_due_on: string | null;
  current_invoices_due_cents: string; future_installments_cents: string;
  available_cash_cents: string; as_of: string;
}
export interface FinanceCreditCardDetails {
  analytic_months?: string[];
  /** Charges materialized by this read, even when wallet credit leaves the used limit unchanged. */
  materialized_card?: FinanceCreditCard;
  invoice?: CreditInvoiceBalance | null; available_cash_cents?: string; cash_date?: string;
  card: FinanceCreditCard; cycle: CreditInvoiceCycle; current_invoice_cents: string;
  purchases: CreditInvoicePurchase[]; next_offset: number | null;
}
export interface CreditInvoiceCycle {
  reference_year: number; reference_month: number; closes_on: string; due_on: string;
}
export interface FinanceCreditInvoice extends CreditInvoiceCycle {
  id: string; card_id: string; owner_user_id: string; status: 'open' | 'closed' | 'paid' | 'overdue';
  created_at: string; updated_at: string;
}
export interface CreateCreditPurchaseInput {
  card_id: string; title: string; category_id: string; total_amount_cents: number;
  purchase_date: string; installment_count: number; idempotency_key: string;
}
export interface FinanceCreditPurchase extends CreateCreditPurchaseInput {
  id: string; owner_user_id: string; created_at: string;
  recurring_rule_id?: string | null;
}
export interface FinanceCreditInstallment {
  analytic_competence_date?: string;
  id: string; purchase_id: string; invoice_id: string; installment_number: number;
  amount_cents: number; competence_date: string; created_at: string;
}
export interface CreditPurchaseResult {
  card?: FinanceCreditCard; summary?: FinanceCreditCardSummary;
  purchase: FinanceCreditPurchase; installments: FinanceCreditInstallment[];
  invoices: FinanceCreditInvoice[]; limit: CreditCardLimitSummary;
}
export interface CreditInvoicePurchase {
  analytic_competence_date?: string;
  total_amount_cents?: number; remaining_cents?: string; refunded?: boolean; adjustment?: boolean;
  id: string; installment_id: string; title: string; category_id: string; purchase_date: string;
  amount_cents: number; installment_number: number; installment_count: number;
}
export interface ListCreditPurchasesInput {
  room_id: string; from: string; to: string; limit?: number; offset?: number;
}
export interface FinanceCreditPurchasePage { purchases: FinanceCreditPurchase[]; next_offset: number | null; }
export interface CreditAnalyticInstallment extends CreditInvoicePurchase {
  /** Owner-visible persisted relationship, never derived from analytical month. */
  invoice_id?: string;
  invoice_competence_date?: string;
  card_id: string | null; owner_user_id: string; competence_date: string;
  recurring_rule_id?: string | null;
}
export interface CreditInstallmentPage { installments: CreditAnalyticInstallment[]; next_offset: number | null; materialized_cards: FinanceCreditCard[]; }
export interface CreditFutureMonth {
  competence_date: string; confirmed_cents: string; projected_cents: string; commitments: number;
  invoices: { id: string; closes_on: string; due_on: string; amount_cents: string; commitments: number }[];
  projections: { rule_id: string; title: string; category_id: string; amount_cents: number; purchase_date: string; closes_on: string; due_on: string }[];
}
export interface CreditFuturePage { months: CreditFutureMonth[]; future_installments_cents: string; next_offset: number | null; materialized_card?: FinanceCreditCard; }
export interface CreditRecurringFields { title: string; category_id: string; amount_cents: number; recurrence_day: number; }
export interface CreateCreditRecurringInput extends CreditRecurringFields { card_id: string; starts_on: string; idempotency_key: string; }
export interface CreditRecurringRule extends CreditRecurringFields {
  fixed_scope?: 'personal' | 'couple';
  id: string; room_id: string; owner_user_id: string; card_id: string; starts_on: string; next_month: string;
  effective_month: string; is_active: boolean; cancelled_at: string | null; last_error: 'limit' | 'archived' | 'closed' | 'category' | null;
  created_at: string; updated_at: string;
}
export interface CreditRecurringResult { rule: CreditRecurringRule; result: CreditPurchaseResult; }
export interface CreateSharedCreditPurchaseInput extends CreateCreditPurchaseInput { room_id: string; payer_user_id: string; }
export interface SharedCreditPurchaseResult { result: CreditPurchaseResult; transaction: import('./finance').FinanceTransaction; }
export interface CreateCreditFixedInput extends CreateCreditRecurringInput { room_id: string; scope: 'personal' | 'couple'; }
export interface CreditFixedResult { rule: CreditRecurringRule; occurrence: import('./finance').FinanceFixedOccurrence; result: null; transaction: null; }
export interface CreditFixedConfirmationResult { occurrence: import('./finance').FinanceFixedOccurrence; result: CreditPurchaseResult; transaction: import('./finance').FinanceTransaction | null; created: boolean; }
export interface CreditRecurringPage { rules: CreditRecurringRule[]; next_offset: number | null; materialized_card?: FinanceCreditCard; }
export interface CreditInvoicePayment {
  id: string; room_id: string; owner_user_id: string; card_id: string; invoice_id: string;
  amount_cents: number; paid_at: string; finance_transaction_id: string; created_at: string;
}
export interface CreditRefund {
  id: string; room_id: string; owner_user_id: string; card_id: string; purchase_id: string;
  amount_cents: number; credit_cents: number; refunded_at: string; created_at: string;
}
export interface CreditInvoiceBalance extends FinanceCreditInvoice {
  due_cents: string; original_cents: string; settled_cents: string; payments: CreditInvoicePayment[];
}
export interface CreditSettlementResult {
  balances?: CreditInvoiceBalance[]; refund_invoices?: CreditInvoiceBalance[];
  card: FinanceCreditCard; summary: FinanceCreditCardSummary; invoice: CreditInvoiceBalance | null;
  available_cash_cents: string; payment?: CreditInvoicePayment; refund?: CreditRefund;
  transaction?: import('./finance').FinanceTransaction;
}
export interface CreditInvoicePage { invoices: CreditInvoiceBalance[]; next_offset: number | null; }
export interface CreditInvoiceDetails {
  analytic_months?: string[];
  breakdown: { paid_cents: string; credit_cents: string; refunded_cents: string };
  invoice: CreditInvoiceBalance; purchases: CreditInvoicePurchase[]; next_offset: number | null; available_cash_cents: string;
}
