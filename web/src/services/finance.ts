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
  CreateCreditCardInput, UpdateCreditCardInput, FinanceCreditCard, FinanceCreditCardSummary, FinanceCreditCardDetails,
  CreateCreditPurchaseInput, CreditPurchaseResult, ListCreditPurchasesInput, FinanceCreditPurchasePage,
} from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';
import type { CreditInstallmentPage, CreditFuturePage, CreditRecurringFields, CreateCreditRecurringInput, CreditRecurringRule, CreditRecurringResult, CreditRecurringPage } from '../types/domain';

export function createFinanceService(api: ApiClient) {
  // In-memory, service-instance scoped confirmation channel. No records are
  // broadcast across tabs or persisted here; only successful HTTP writes emit.
  const transactions = new EventTarget();
  return {
    subscribeTransactions(listener: (row: FinanceTransaction) => void) {
      const saved = (event: Event) => listener((event as CustomEvent<FinanceTransaction>).detail);
      transactions.addEventListener('saved', saved);
      return () => transactions.removeEventListener('saved', saved);
    },
    async listExpenseChecklist(month: string) {
      return (await api.get<ApiEnvelope<import('../types/domain').FinanceExpenseChecklistItem[]>>(`/finance/expense-checklist?${new URLSearchParams({ month })}`)).data;
    },
    async createExpenseChecklist(input: import('../types/domain').CreateFinanceExpenseChecklistInput) {
      return (await api.post<ApiEnvelope<import('../types/domain').FinanceExpenseChecklistItem>>('/finance/expense-checklist', input)).data;
    },
    async editExpenseChecklist(id: string, input: import('../types/domain').FinanceExpenseChecklistFields) {
      return (await api.patch<ApiEnvelope<import('../types/domain').FinanceExpenseChecklistItem>>(`/finance/expense-checklist/${encodeURIComponent(id)}`, input)).data;
    },
    async setExpenseChecklistStatus(id: string, status: 'pending' | 'done') {
      return (await api.patch<ApiEnvelope<import('../types/domain').FinanceExpenseChecklistItem>>(`/finance/expense-checklist/${encodeURIComponent(id)}/status`, { status })).data;
    },
    async removeExpenseChecklist(id: string) {
      await api.delete(`/finance/expense-checklist/${encodeURIComponent(id)}`);
    },
    async createSharedCreditPurchase(input: import('../types/domain').CreateSharedCreditPurchaseInput) {
      return (await api.post<ApiEnvelope<import('../types/domain').SharedCreditPurchaseResult>>('/finance/card-shared-purchases', input)).data;
    },
    async createCreditFixed(input: import('../types/domain').CreateCreditFixedInput) {
      return (await api.post<ApiEnvelope<import('../types/domain').CreditFixedResult>>('/finance/card-fixed-schedules', input)).data;
    },
    async confirmCreditTracking(id: string) {
      return (await api.post<ApiEnvelope<import('../types/domain').CreditFixedConfirmationResult>>(`/finance/card-fixed-tracking/${encodeURIComponent(id)}/confirm`)).data;
    },
    async listSharedCreditInstallments(input: ListCreditPurchasesInput) {
      const query = new URLSearchParams({ room_id: input.room_id, from: input.from, to: input.to,
        limit: String(input.limit ?? 200), offset: String(input.offset ?? 0) });
      return (await api.get<ApiEnvelope<CreditInstallmentPage>>(`/finance/card-shared-installments?${query}`)).data;
    },
    async payCreditInvoice(id: string, idempotency_key: string) {
      return (await api.post<ApiEnvelope<import('../types/domain').CreditSettlementResult>>(`/finance/card-invoices/${encodeURIComponent(id)}/pay`, { idempotency_key })).data;
    },
    async listCreditInvoices(id: string, offset = 0) {
      return (await api.get<ApiEnvelope<import('../types/domain').CreditInvoicePage>>(`/finance/cards/${encodeURIComponent(id)}/invoices?offset=${offset}`)).data;
    },
    async getCreditInvoice(id: string, offset = 0) {
      return (await api.get<ApiEnvelope<import('../types/domain').CreditInvoiceDetails>>(`/finance/card-invoices/${encodeURIComponent(id)}?offset=${offset}`)).data;
    },
    async refundCreditPurchase(id: string, idempotency_key: string) {
      return (await api.post<ApiEnvelope<import('../types/domain').CreditSettlementResult>>(`/finance/card-purchases/${encodeURIComponent(id)}/refund`, { idempotency_key })).data;
    },
    async listCreditInstallments(input: ListCreditPurchasesInput & { card_id?: string; basis?: 'invoice' }) {
      const query = new URLSearchParams({ room_id: input.room_id, from: input.from, to: input.to,
        limit: String(input.limit ?? 200), offset: String(input.offset ?? 0) });
      if (input.card_id) query.set('card_id', input.card_id);
      if (input.basis) query.set('basis', input.basis);
      return (await api.get<ApiEnvelope<CreditInstallmentPage>>(`/finance/card-installments?${query}`)).data;
    },
    async getCreditFuture(id: string, date: string, offset = 0) {
      return (await api.get<ApiEnvelope<CreditFuturePage>>(`/finance/cards/${encodeURIComponent(id)}/future?${new URLSearchParams({ date, offset: String(offset) })}`)).data;
    },
    async listCreditRecurring(id: string, offset = 0) {
      return (await api.get<ApiEnvelope<CreditRecurringPage>>(`/finance/card-recurring?${new URLSearchParams({ card_id: id, offset: String(offset) })}`)).data;
    },
    async createCreditRecurring(input: CreateCreditRecurringInput) {
      return (await api.post<ApiEnvelope<CreditRecurringResult>>('/finance/card-recurring', input)).data;
    },
    async editCreditRecurring(id: string, input: CreditRecurringFields) {
      return (await api.patch<ApiEnvelope<CreditRecurringRule>>(`/finance/card-recurring/${encodeURIComponent(id)}`, input)).data;
    },
    async cancelCreditRecurring(id: string) {
      return (await api.post<ApiEnvelope<CreditRecurringRule>>(`/finance/card-recurring/${encodeURIComponent(id)}/cancel`)).data;
    },
    async scheduleCreditRecurring(id: string) {
      return (await api.post<ApiEnvelope<import('../types/domain').CreditFixedResult>>(`/finance/card-recurring/${encodeURIComponent(id)}/schedule`)).data;
    },
    async getCreditSummary(roomId: string) {
      return (await api.get<ApiEnvelope<FinanceCreditCardSummary>>(`/finance/cards/summary?${new URLSearchParams({ room_id: roomId })}`)).data;
    },
    async listCreditCards(roomId: string) {
      return (await api.get<ApiEnvelope<FinanceCreditCard[]>>(`/finance/cards?${new URLSearchParams({ room_id: roomId })}`)).data;
    },
    async getCreditCardDetails(id: string, date: string, offset = 0) {
      return (await api.get<ApiEnvelope<FinanceCreditCardDetails>>(`/finance/cards/${encodeURIComponent(id)}?${new URLSearchParams({ date, offset: String(offset) })}`)).data;
    },
    async createCreditPurchase(input: CreateCreditPurchaseInput) {
      return (await api.post<ApiEnvelope<CreditPurchaseResult>>('/finance/card-purchases', input)).data;
    },
    async listCreditPurchases(input: ListCreditPurchasesInput) {
      const query = new URLSearchParams({ room_id: input.room_id, from: input.from, to: input.to,
        limit: String(input.limit ?? 200), offset: String(input.offset ?? 0) });
      return (await api.get<ApiEnvelope<FinanceCreditPurchasePage>>(`/finance/card-purchases?${query}`)).data;
    },
    async createCreditCard(input: CreateCreditCardInput) {
      return (await api.post<ApiEnvelope<FinanceCreditCard>>('/finance/cards', input)).data;
    },
    async editCreditCard(id: string, input: UpdateCreditCardInput) {
      return (await api.patch<ApiEnvelope<FinanceCreditCard>>(`/finance/cards/${encodeURIComponent(id)}`, input)).data;
    },
    async archiveCreditCard(id: string) {
      return (await api.post<ApiEnvelope<FinanceCreditCard>>(`/finance/cards/${encodeURIComponent(id)}/archive`)).data;
    },
    async removeCreditCard(id: string) {
      await api.delete<void>(`/finance/cards/${encodeURIComponent(id)}`);
    },
    async getSavings(roomId: string) {
      const query = new URLSearchParams({ room_id: roomId });
      const result = await api.get<ApiEnvelope<FinanceSavingsSnapshot>>(`/finance/savings?${query}`);
      return result.data;
    },
    async moveSavings(input: CreateFinanceSavingsMovementInput) {
      const result = await api.post<ApiEnvelope<FinanceSavingsResult>>('/finance/savings/movements', input);
      return result.data;
    },
    async listCategories(roomId: string) {
      const query = new URLSearchParams({ room_id: roomId });
      const result = await api.get<ApiEnvelope<FinanceCategory[]>>(`/finance/categories?${query}`);
      return result.data;
    },
    async listTransactions(input: ListFinanceTransactionsInput) {
      const query = new URLSearchParams({
        room_id: input.room_id,
        view: input.view,
        from: input.from,
        to: input.to,
      });
      if (input.limit !== undefined) query.set('limit', String(input.limit));
      if (input.offset !== undefined) query.set('offset', String(input.offset));
      const result = await api.get<ApiEnvelope<FinanceTransactionPage>>(`/finance/transactions?${query}`);
      return result.data;
    },
    async create(input: CreateFinanceTransactionInput) {
      const result = await api.post<ApiEnvelope<FinanceTransaction>>('/finance/transactions', input);
      transactions.dispatchEvent(new CustomEvent('saved', { detail: result.data }));
      return result.data;
    },
    async update(id: string, input: UpdateFinanceTransactionInput) {
      const result = await api.patch<ApiEnvelope<FinanceTransaction>>(
        `/finance/transactions/${encodeURIComponent(id)}`, input,
      );
      transactions.dispatchEvent(new CustomEvent('saved', { detail: result.data }));
      return result.data;
    },
    async remove(id: string) {
      const result = await api.delete<ApiEnvelope<FinanceDeleteResult>>(`/finance/transactions/${encodeURIComponent(id)}`);
      return result.data;
    },
    async createFixedExpense(input: CreateFinanceFixedExpenseInput) {
      const result = await api.post<ApiEnvelope<FinanceFixedOccurrence>>('/finance/fixed-expenses', input);
      return result.data;
    },
    async listFixedOccurrences(input: { room_id: string; month: string; view: 'mine' | 'couple' }) {
      const query = new URLSearchParams(input);
      const result = await api.get<ApiEnvelope<FinanceFixedOccurrence[]>>(`/finance/fixed-expenses/occurrences?${query}`);
      return result.data;
    },
    async payFixedOccurrence(id: string, paidOn: string) {
      const result = await api.post<ApiEnvelope<FinanceFixedPayment>>(
        `/finance/fixed-expenses/occurrences/${encodeURIComponent(id)}/pay`, { paid_on: paidOn },
      );
      return result.data;
    },
    async editFixedExpense(id: string, input: UpdateFinanceFixedExpenseInput) {
      const result = await api.patch<ApiEnvelope<FinanceFixedExpense>>(`/finance/fixed-expenses/${encodeURIComponent(id)}`, input);
      return result.data;
    },
    async removeFixedExpense(id: string) {
      await api.delete<void>(`/finance/fixed-expenses/${encodeURIComponent(id)}`);
    },
  };
}

export type FinanceService = ReturnType<typeof createFinanceService>;
