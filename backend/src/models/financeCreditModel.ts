import supabase from '../../utils/supabase';
import type { CreditInstallmentPage, CreditAnalyticInstallment, CreditFuturePage, CreditRecurringPage, CreditRecurringFields,
  CreateCreditRecurringInput, CreditRecurringResult, CreditRecurringRule } from '../types/financeCredit';
import type { CreateCreditCardInput, CreateCreditPurchaseInput, FinanceCreditCard, CreditPurchaseResult,
  UpdateCreditCardInput, FinanceCreditCardDetails, FinanceCreditCardSummary, ListCreditPurchasesInput, FinanceCreditPurchase, FinanceCreditPurchasePage, CreditInvoicePurchase } from '../types/financeCredit';

export async function listCards(roomId: string): Promise<FinanceCreditCard[]> {
  const { data, error } = await supabase.rpc('list_finance_credit_cards', { p_room_id: roomId });
  if (error) throw error;
  const cards = data as FinanceCreditCard[];
  if (!cards.length) return cards;
  // Reuse the database's civil clock. Report only each card's current cycle,
  // with the same installment-minus-allocation ledger as finance_credit_remaining.
  const summary = await getSummary(roomId);
  const cycles = new Map(cards.map(card => [card.id, currentCardCycle(summary.as_of, card.closing_day, card.due_day)]));
  const from = summary.as_of.slice(0, 7) + '-01';
  const [year, month] = from.split('-').map(Number);
  const end = new Date(Date.UTC(year, month + 1, 1)).toISOString().slice(0, 10);
  const totals = new Map(cards.map(card => [card.id, 0n]));
  for (let offset = 0; ; offset += 200) {
    const page = await supabase.from('finance_credit_installments')
      .select('id,card_id,amount_cents,invoice:finance_credit_invoices!inner(closes_on,due_on),allocations:finance_credit_allocations(amount_cents)')
      .in('card_id', cards.map(card => card.id)).gte('invoice.closes_on', from).lt('invoice.closes_on', end)
      .order('id').range(offset, offset + 199);
    if (page.error) throw page.error;
    const rows = (page.data ?? []) as unknown as { card_id: string; amount_cents: number;
      invoice: { closes_on: string; due_on: string }; allocations: { amount_cents: number }[] }[];
    for (const row of rows) {
      const cycle = cycles.get(row.card_id);
      if (!cycle || row.invoice.closes_on !== cycle.closes_on || row.invoice.due_on !== cycle.due_on) continue;
      // Never silently sum a capped embedded ledger.
      if (row.allocations.length >= 1000) throw new Error('Não foi possível concluir a leitura da fatura.');
      const remaining = BigInt(row.amount_cents) - row.allocations.reduce((sum, entry) => sum + BigInt(entry.amount_cents), 0n);
      if (remaining < 0n) throw new Error('Fatura inválida.');
      totals.set(row.card_id, totals.get(row.card_id)! + remaining);
    }
    if (rows.length < 200) break;
  }
  return cards.map(card => ({ ...card, current_invoice_cents: totals.get(card.id)!.toString() }));
}

/** Calendar clamp used only to select the existing current invoice, never to rewrite cycles. */
function currentCardCycle(date: string, closingDay: number, dueDay: number) {
  const [year, month, day] = date.split('-').map(Number);
  const clamp = (index: number, value: number) => new Date(Date.UTC(year, index, Math.min(value, new Date(Date.UTC(year, index + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
  let index = month - 1;
  if (day > Number(clamp(index, closingDay).slice(-2))) index++;
  const closes_on = clamp(index, closingDay);
  let due_on = clamp(index, dueDay);
  if (due_on <= closes_on) due_on = clamp(index + 1, dueDay);
  return { closes_on, due_on };
}
export async function createCard(input: CreateCreditCardInput): Promise<FinanceCreditCard> {
  const { data, error } = await supabase.rpc('create_finance_credit_card', {
    p_room_id: input.room_id, p_name: input.name, p_issuer_code: input.issuer_code,
    p_color_hex: input.color_hex, p_last4: input.last4, p_brand: input.brand,
    p_credit_limit_cents: input.credit_limit_cents, p_closing_day: input.closing_day, p_due_day: input.due_day,
  });
  if (error) throw error;
  return { ...data as FinanceCreditCard, current_invoice_cents: '0' };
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
export async function createSharedPurchase(input: import('../types/financeCredit').CreateSharedCreditPurchaseInput): Promise<import('../types/financeCredit').SharedCreditPurchaseResult> {
  const { data, error } = await supabase.rpc('create_finance_shared_credit_purchase', {
    p_room_id: input.room_id, p_payer_user_id: input.payer_user_id, p_card_id: input.card_id, p_title: input.title,
    p_category_id: input.category_id, p_total_amount_cents: input.total_amount_cents, p_purchase_date: input.purchase_date,
    p_installment_count: input.installment_count, p_idempotency_key: input.idempotency_key,
  });
  if (error) throw error; return data;
}
export async function createFixed(input: import('../types/financeCredit').CreateCreditFixedInput): Promise<import('../types/financeCredit').CreditFixedResult> {
  const { data, error } = await supabase.rpc('create_finance_credit_fixed', {
    p_room_id: input.room_id, p_scope: input.scope, p_card_id: input.card_id, p_title: input.title,
    p_category_id: input.category_id, p_amount_cents: input.amount_cents, p_starts_on: input.starts_on,
    p_recurrence_day: input.recurrence_day, p_request_key: input.idempotency_key,
  });
  if (error) throw error; return data;
}
/** One bounded, RLS-protected projection for the installments already on this page. */
async function withInvoiceLinks(rows: CreditAnalyticInstallment[]) {
  const rawId = (row: CreditAnalyticInstallment) => row.installment_id.split(':').slice(-1)[0] ?? '';
  const ids = [...new Set(rows.filter(row => row.card_id).map(rawId)
    .filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))];
  if (!ids.length) return rows;
  const links = await supabase.from('finance_credit_installments').select('id,card_id,invoice_id')
    .in('id', ids).range(0, ids.length - 1);
  if (links.error) throw links.error;
  const byId = new Map((links.data ?? []).map(row => [row.id, row]));
  return rows.map(row => {
    const link = row.card_id ? byId.get(rawId(row)) : undefined;
    return { ...row, invoice_id: link?.card_id === row.card_id ? link?.invoice_id : undefined };
  });
}

export async function listSharedInstallments(query: ListCreditPurchasesInput): Promise<CreditInstallmentPage> {
  const materialized = await supabase.rpc('ensure_room_credit_recurring', { p_room_id: query.room_id });
  if (materialized.error) throw materialized.error;
  const { data, error } = await supabase.rpc('list_finance_shared_credit', {
    p_room_id: query.room_id, p_from: query.from, p_to: query.to, p_limit: query.limit ?? 200, p_offset: query.offset ?? 0,
  });
  if (error) throw error;
  return { ...data, installments: await withInvoiceLinks(data.installments), materialized_cards: materialized.data };
}
export async function confirmTracking(id: string): Promise<import('../types/financeCredit').CreditFixedConfirmationResult> {
  const { data, error } = await supabase.rpc('confirm_finance_credit_tracking', { p_tracking_id: id });
  if (error) throw error; return data;
}
export async function scheduleRecurring(id: string): Promise<import('../types/financeCredit').CreditFixedResult> {
  const { data, error } = await supabase.rpc('schedule_finance_credit_recurring', { p_rule_id: id });
  if (error) throw error; return data;
}
export async function getSummary(roomId: string): Promise<FinanceCreditCardSummary> {
  const { data, error } = await supabase.rpc('get_finance_credit_summary', { p_room_id: roomId });
  if (error) throw error;
  return data as FinanceCreditCardSummary;
}
export async function getDetails(id: string, date: string, userId: string, offset = 0): Promise<FinanceCreditCardDetails> {
  const generated = await ensureRecurring(id);
  const { data, error } = await supabase.rpc('get_finance_credit_card_details', { p_card_id: id, p_date: date });
  if (error) throw error;
  const details = data as FinanceCreditCardDetails;
  if (details.card.owner_user_id !== userId) throw Object.assign(new Error('Card not found'), { code: 'P0002' });
  const materialization = generated ? { materialized_card: details.card } : {};
  if (!details.invoice) return { ...details, ...materialization, purchases: [], next_offset: null };
  const page = await supabase.rpc('get_finance_credit_invoice', { p_invoice_id: details.invoice.id, p_offset: offset });
  if (page.error) throw page.error;
  return { ...details, ...page.data, ...materialization, current_invoice_cents: page.data.invoice.due_cents };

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
export async function listInstallments(query: ListCreditPurchasesInput & { card_id?: string; basis?: 'invoice' }, userId: string): Promise<CreditInstallmentPage> {
  const materialized = await supabase.rpc('ensure_room_credit_recurring', { p_room_id: query.room_id });
  if (materialized.error) throw materialized.error;
  const { data, error } = await supabase.rpc(query.basis === 'invoice' ? 'list_finance_credit_invoice_analytics' : 'list_finance_credit_analytics', {
    p_room_id: query.room_id, p_from: query.from, p_to: query.to, p_card_id: query.card_id ?? null,
    p_limit: query.limit ?? 50, p_offset: query.offset ?? 0,
  });
  if (error) throw error;
  const page = data as Omit<CreditInstallmentPage, 'materialized_cards'>;
  page.installments = await withInvoiceLinks(page.installments);
  const ids = [...new Set(page.installments.map(row => row.id))];
  // Presentation metadata in one bounded owner-only read, never a request per card or movement.
  if (ids.length) {
    const metadata = await supabase.from('finance_credit_purchases').select('id,recurring_rule_id')
      .eq('owner_user_id', userId).in('id', ids).range(0, ids.length - 1);
    if (metadata.error) throw metadata.error;
    const recurring = new Map((metadata.data ?? []).map(row => [row.id, row.recurring_rule_id]));
    return { ...page, installments: page.installments.map(row => ({ ...row, recurring_rule_id: recurring.get(row.id) ?? null })),
      materialized_cards: materialized.data as FinanceCreditCard[] };
  }
  return { ...page, materialized_cards: materialized.data as FinanceCreditCard[] };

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
  const links = rules.length ? await supabase.from('finance_credit_fixed_schedules').select('recurring_rule_id,scope')
    .eq('owner_user_id', userId).in('recurring_rule_id', rules.map(rule => rule.id)).range(0, rules.length - 1) : { data: [], error: null };
  if (links.error) throw links.error;
  const scopes = new Map((links.data ?? []).map(link => [link.recurring_rule_id, link.scope]));
  return { rules: rules.map(rule => ({ ...rule, ...(scopes.has(rule.id) ? { fixed_scope: scopes.get(rule.id) as 'personal' | 'couple' } : {}) })),
    next_offset: (data?.length ?? 0) > 50 ? offset + 50 : null, ...(generated ? { materialized_card: await materializedCard(id) } : {}) };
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
/** Explicit owner-only diagnosis. Reads the existing ledgers without materializing rules. */
export async function diagnosePurchase(id: string, query: ListCreditPurchasesInput, userId: string) {
  const purchaseRead = await supabase.from('finance_credit_purchases')
    .select('id,card_id,purchase_date,card:finance_credit_cards!finance_credit_purchases_card_id_owner_user_id_fkey!inner(room_id,closing_day,due_day)')
    .eq('id', id).eq('owner_user_id', userId).eq('card.room_id', query.room_id).maybeSingle();
  if (purchaseRead.error) throw purchaseRead.error;
  if (!purchaseRead.data) throw Object.assign(new Error('Purchase not found'), { code: 'P0002' });
  const purchase = purchaseRead.data as unknown as { id: string; card_id: string; purchase_date: string;
    card: { closing_day: number; due_day: number } };
  const installmentRead = await supabase.from('finance_credit_installments')
    .select('id,invoice_id,competence_date,amount_cents').eq('purchase_id', id).eq('card_id', purchase.card_id)
    .order('installment_number').range(0, 119);
  if (installmentRead.error) throw installmentRead.error;
  const installments = installmentRead.data ?? [];
  const invoices = new Map<string, import('../types/financeCredit').CreditInvoiceBalance>();
  const needed = new Set(installments.map(row => row.invoice_id));
  // Batches use the authoritative effective status/settlement RPC; no request per installment.
  for (let offset = 0; needed.size; ) {
    const page = await supabase.rpc('list_finance_credit_invoices', { p_card_id: purchase.card_id, p_offset: offset });
    if (page.error) throw page.error;
    for (const invoice of page.data.invoices as import('../types/financeCredit').CreditInvoiceBalance[]) {
      if (needed.delete(invoice.id)) invoices.set(invoice.id, invoice);
    }
    if (page.data.next_offset == null) break;
    offset = page.data.next_offset;
  }
  if (needed.size) throw new Error('Incomplete invoice read');
  const included = new Map<string, string>();
  // Same room-wide monthly RPC used by Meu, without selecting a front card or issuer.
  for (let offset = 0; ; ) {
    const page = await supabase.rpc('list_finance_credit_analytics', { p_room_id: query.room_id,
      p_from: query.from, p_to: query.to, p_card_id: null, p_limit: 200, p_offset: offset });
    if (page.error) throw page.error;
    for (const row of page.data.installments as CreditAnalyticInstallment[]) {
      if (row.id === id && !row.adjustment) included.set(row.installment_id, row.competence_date);
    }
    if (page.data.next_offset == null) break;
    offset = page.data.next_offset;
  }
  return { card_id: purchase.card_id, purchase_id: id, purchase_date: purchase.purchase_date,
    closing_day: purchase.card.closing_day, due_day: purchase.card.due_day,
    // Current card settings are explanatory only; persisted invoice dates remain authoritative.
    card_days_source: 'current_card_settings', queried_from: query.from, queried_to: query.to,
    installments: installments.map(row => {
      const invoice = invoices.get(row.invoice_id)!;
      return { installment_id: row.id, invoice_reference: `${invoice.reference_year}-${String(invoice.reference_month).padStart(2, '0')}`,
        closes_on: invoice.closes_on, due_on: invoice.due_on, competence_date: row.competence_date,
        invoice_competence_date: row.competence_date, analytic_competence_date: included.get(row.id) ?? null,
        status: invoice.status, amount_cents: row.amount_cents, included_in_month_read: included.has(row.id) };
    }) };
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
