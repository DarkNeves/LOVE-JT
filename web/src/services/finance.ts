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
} from '../types/domain';
import type { ApiClient, ApiEnvelope } from './http';

export function createFinanceService(api: ApiClient) {
  return {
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
      return result.data;
    },
    async update(id: string, input: UpdateFinanceTransactionInput) {
      const result = await api.patch<ApiEnvelope<FinanceTransaction>>(
        `/finance/transactions/${encodeURIComponent(id)}`, input,
      );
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
