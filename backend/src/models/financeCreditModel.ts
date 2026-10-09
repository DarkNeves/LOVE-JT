import supabase from '../../utils/supabase';
import type { CreditInstallmentPage, CreditAnalyticInstallment, CreditFuturePage, CreditRecurringPage, CreditRecurringFields,
  CreateCreditRecurringInput, CreditRecurringResult, CreditRecurringRule } from '../types/financeCredit';
import type { CreateCreditCardInput, CreateCreditPurchaseInput, FinanceCreditCard, CreditPurchaseResult,
  UpdateCreditCardInput, FinanceCreditCardDetails, FinanceCreditCardSummary, ListCreditPurchasesInput, FinanceCreditPurchase, FinanceCreditPurchasePage, CreditInvoicePurchase } from '../types/financeCredit';

export async function listCards(roomId: string): Promise<FinanceCreditCard[]> {
  const { data, error } = await supabase.rpc('list_finance_credit_cards', { p_room_id: roomId });
  if (error) throw error;
  return data as FinanceCreditCard[];
}
export async function createCard(input: CreateCreditCardInput): Promise<FinanceCreditCard> {
  const { data, error } = await supabase.rpc('create_finance_credit_card', {
    p_room_id: input.room_id, p_name: input.name, p_issuer_code: input.issuer_code,
    p_color_hex: input.color_hex, p_last4: input.last4, p_brand: input.brand,
    p_credit_limit_cents: input.credit_limit_cents, p_closing_day: input.closing_day, p_due_day: input.due_day,
  });
  if (error) throw error;
  return data as FinanceCreditCard;
}
export async function createPurchase(input: CreateCreditPurchaseInput): Promise<CreditPurchaseResult> {
  const { data, error } = await supabase.rpc('create_finance_credit_purchase', {
    p_card_id: input.card_id, p_title: input.title, p_category_id: input.category_id,
    p_total_amount_cents: input.total_amount_cents, p_purchase_date: input.purchase_date,
    p_installment_count: input.installment_count, p_idempotency_key: input.idempotency_key,
  });
  if (error) throw error;
  return data as CreditPurchaseResult;
}
export async function getSummary(roomId: string): Promise<FinanceCreditCardSummary> {
  const { data, error } = await supabase.rpc('get_finance_credit_summary', { p_room_id: roomId });
  if (error) throw error;
  return data as FinanceCreditCardSummary;
}
export async function getDetails(id: string, date: string, userId: string, offset = 0): Promise<FinanceCreditCardDetails> {
  await ensureRecurring(id);
  const { data, error } = await supabase.rpc('get_finance_credit_card_details', { p_card_id: id, p_date: date });
  if (error) throw error;
  const details = data as FinanceCreditCardDetails;
  if (details.card.owner_user_id !== userId) throw Object.assign(new Error('Card not found'), { code: 'P0002' });
  if (!details.invoice) return { ...details, purchases: [], next_offset: null };
  const page = await supabase.rpc('get_finance_credit_invoice', { p_invoice_id: details.invoice.id, p_offset: offset });
  if (page.error) throw page.error;
  return { ...details, ...page.data, current_invoice_cents: page.data.invoice.due_cents };

}
async function ensureRecurring(id: string) {
  const { data, error } = await supabase.rpc('ensure_finance_credit_recurring', { p_card_id: id });
  if (error) throw error;
  return Number(data);
}
async function materializedCard(id: string): Promise<FinanceCreditCard> {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(value => value.type === type)?.value;
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  const { data, error } = await supabase.rpc('get_finance_credit_card_details', { p_card_id: id, p_date: date });
  if (error) throw error; return (data as FinanceCreditCardDetails).card;
}
export async function listInstallments(query: ListCreditPurchasesInput & { card_id?: string }, userId: string): Promise<CreditInstallmentPage> {
  const materialized = await supabase.rpc('ensure_room_credit_recurring', { p_room_id: query.room_id });
  if (materialized.error) throw materialized.error;
  const { data, error } = await supabase.rpc('list_finance_credit_analytics', {
    p_room_id: query.room_id, p_from: query.from, p_to: query.to, p_card_id: query.card_id ?? null,
    p_limit: query.limit ?? 50, p_offset: query.offset ?? 0,
  });
  if (error) throw error;
  return { ...data, materialized_cards: materialized.data as FinanceCreditCard[] };

}
export async function getFuture(id: string, date: string, offset: number): Promise<CreditFuturePage> {
  const generated = await ensureRecurring(id);
  const { data, error } = await supabase.rpc('get_finance_credit_future', { p_card_id: id, p_date: date, p_offset: offset, p_horizon: 3 });
  if (error) throw error; return { ...data as CreditFuturePage, ...(generated ? { materialized_card: await materializedCard(id) } : {}) };
}
export async function listRecurring(id: string, userId: string, offset: number): Promise<CreditRecurringPage> {
  const generated = await ensureRecurring(id);
  const { data, error } = await supabase.from('finance_credit_recurring_rules').select('*')
    .eq('card_id', id).eq('owner_user_id', userId).order('is_active', { ascending: false }).order('id').range(offset, offset + 50);
  if (error) throw error;
  const rules = (data ?? []).slice(0, 50).map(({ initial_input: _input, request_key: _key, ...rule }) => rule as CreditRecurringRule);
  return { rules, next_offset: (data?.length ?? 0) > 50 ? offset + 50 : null, ...(generated ? { materialized_card: await materializedCard(id) } : {}) };
}
export async function createRecurring(input: CreateCreditRecurringInput): Promise<CreditRecurringResult> {
  const { data, error } = await supabase.rpc('create_finance_credit_recurring', { p_card_id: input.card_id, p_title: input.title,
    p_category_id: input.category_id, p_amount_cents: input.amount_cents, p_starts_on: input.starts_on,
    p_recurrence_day: input.recurrence_day, p_request_key: input.idempotency_key });
  if (error) throw error; return data as CreditRecurringResult;
}
export async function editRecurring(id: string, input: CreditRecurringFields): Promise<CreditRecurringRule> {
  const { data, error } = await supabase.rpc('edit_finance_credit_recurring', { p_rule_id: id, p_title: input.title,
    p_category_id: input.category_id, p_amount_cents: input.amount_cents, p_recurrence_day: input.recurrence_day });
  if (error) throw error; return data as CreditRecurringRule;
}
export async function cancelRecurring(id: string): Promise<CreditRecurringRule> {
  const { data, error } = await supabase.rpc('cancel_finance_credit_recurring', { p_rule_id: id });
  if (error) throw error; return data as CreditRecurringRule;
}
export async function listPurchases(query: ListCreditPurchasesInput, userId: string): Promise<FinanceCreditPurchasePage> {
  const limit = query.limit ?? 50, offset = query.offset ?? 0;
  const { data, error } = await supabase.from('finance_credit_purchases')
    .select('id,card_id,owner_user_id,title,category_id,total_amount_cents,purchase_date,installment_count,idempotency_key,created_at,card:finance_credit_cards!finance_credit_purchases_card_id_owner_user_id_fkey!inner(room_id)')
    .eq('owner_user_id', userId).eq('card.room_id', query.room_id)
    .gte('purchase_date', query.from).lt('purchase_date', query.to)
    .order('purchase_date', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit);
  if (error) throw error;
  const purchases = (data ?? []).slice(0, limit).map(({ card: _card, ...purchase }) => purchase as FinanceCreditPurchase);
  return { purchases, next_offset: (data?.length ?? 0) > limit ? offset + limit : null };
}
export async function editCard(id: string, input: UpdateCreditCardInput): Promise<FinanceCreditCard> {
  const { data, error } = await supabase.rpc('edit_finance_credit_card', {
    p_card_id: id, p_name: input.name, p_issuer_code: input.issuer_code, p_color_hex: input.color_hex,
    p_last4: input.last4, p_brand: input.brand, p_credit_limit_cents: input.credit_limit_cents,
    p_closing_day: input.closing_day, p_due_day: input.due_day,
  });
  if (error) throw error;
  return data as FinanceCreditCard;
}
export async function archiveCard(id: string): Promise<FinanceCreditCard> {
  const { data, error } = await supabase.rpc('archive_finance_credit_card', { p_card_id: id });
  if (error) throw error;
  return data as FinanceCreditCard;
}
export async function deleteCard(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_finance_credit_card', { p_card_id: id });
  if (error) throw error;
}

export async function payInvoice(id: string, key: string): Promise<import('../types/financeCredit').CreditSettlementResult> {
  const { data, error } = await supabase.rpc('pay_finance_credit_invoice', { p_invoice_id: id, p_idempotency_key: key });
  if (error) throw error; return data;
}
export async function listInvoices(id: string, offset: number): Promise<import('../types/financeCredit').CreditInvoicePage> {
  const { data, error } = await supabase.rpc('list_finance_credit_invoices', { p_card_id: id, p_offset: offset });
  if (error) throw error;
  // The applied RPC is bounded at 50; expose small pages without changing it.
  return { invoices: data.invoices.slice(0, 6), next_offset: data.invoices.length > 6 || data.next_offset != null ? offset + 6 : null };
}
export async function getInvoice(id: string, offset: number, attempt = 0): Promise<import('../types/financeCredit').CreditInvoiceDetails> {
  const { data, error } = await supabase.rpc('get_finance_credit_invoice', { p_invoice_id: id, p_offset: offset });
  if (error) throw error;
  // Reporting only: preserve the authoritative effective due returned by the RPC.
  // Read allocations for this authorized invoice, never other invoices/history.
  const totals = { payment: 0n, credit: 0n, refund: 0n };
  for (let start = 0; ; start += 200) {
    const ledger = await supabase.from('finance_credit_allocations')
      .select('id,kind,amount_cents,installment:finance_credit_installments!inner(invoice_id)')
      .eq('installment.invoice_id', id).order('id').range(start, start + 199);
    if (ledger.error) throw ledger.error;
    for (const row of ledger.data ?? []) totals[row.kind as keyof typeof totals] += BigInt(row.amount_cents);
    if ((ledger.data?.length ?? 0) < 200) break;
  }
  if (totals.payment + totals.credit + totals.refund !== BigInt(data.invoice.settled_cents)) {
    // A settlement may commit between the two reads. Never display mixed snapshots.
    if (attempt === 0) return getInvoice(id, offset, 1);
    throw Object.assign(new Error('Invoice changed during read'), { code: 'PVC11' });
  }
  return { ...data, breakdown: { paid_cents: totals.payment.toString(), credit_cents: totals.credit.toString(), refunded_cents: totals.refund.toString() } };
}
export async function refundPurchase(id: string, key: string): Promise<import('../types/financeCredit').CreditSettlementResult> {
  const { data, error } = await supabase.rpc('refund_finance_credit_purchase', { p_purchase_id: id, p_idempotency_key: key });
  if (error) throw error; return data;
}
