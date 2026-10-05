import {
  FinanceError,
  financeRoomId,
  financeUuid,
  parseCreateFinanceTransaction,
  parseListFinanceTransactions,
  parseUpdateFinanceTransaction,
} from "../domain/finance";
import * as financeModel from "../models/financeModel";
import { parseFinanceSavingsMovement, parseFinanceSavingsQuery } from '../domain/financeSavings';
import { parseCreateFinanceFixedExpense, parseFinanceFixedPayment, parseListFinanceFixedOccurrences, parseUpdateFinanceFixedExpense } from "../domain/financeFixed";

// userId is supplied only by the existing auth middleware, never request data.
function requireUser(userId: string) {
  if (!userId) throw new FinanceError(401, "Autenticação necessária.");
}

export async function getSavings(input: unknown, userId: string) {
  requireUser(userId);
  return financeModel.getSavings(parseFinanceSavingsQuery(input).room_id);
}
export async function moveSavings(input: unknown, userId: string) {
  requireUser(userId);
  return financeModel.moveSavings(parseFinanceSavingsMovement(input));
}

export async function listCategories(roomId: unknown, userId: string) {
  requireUser(userId);
  return financeModel.listCategories(financeRoomId(roomId));
}

export async function listTransactions(input: unknown, userId: string) {
  requireUser(userId);
  return financeModel.listTransactions(parseListFinanceTransactions(input), userId);
}

export async function createTransaction(input: unknown, userId: string) {
  requireUser(userId);
  const transaction = parseCreateFinanceTransaction(input);
  if (!await financeModel.isRoomMember(transaction.room_id)) {
    throw new FinanceError(403, "Você não pertence a este casal.");
  }
  return financeModel.createTransaction(transaction);
}

export async function updateTransaction(id: unknown, input: unknown, userId: string) {
  requireUser(userId);
  const transaction = await financeModel.updateTransaction(
    financeUuid(id), userId, parseUpdateFinanceTransaction(input),
  );
  if (!transaction) throw new FinanceError(404, "Movimentação não encontrada.");
  return transaction;
}

export async function deleteTransaction(id: unknown, userId: string) {
  requireUser(userId);
  return financeModel.deleteTransaction(financeUuid(id));
}

export async function createFixedExpense(input: unknown, userId: string) {
  requireUser(userId);
  return financeModel.createFixedExpense(parseCreateFinanceFixedExpense(input));
}

export async function listFixedOccurrences(input: unknown, userId: string) {
  requireUser(userId);
  return financeModel.listFixedOccurrences(parseListFinanceFixedOccurrences(input));
}

export async function payFixedOccurrence(id: unknown, input: unknown, userId: string) {
  requireUser(userId);
  return financeModel.payFixedOccurrence(financeUuid(id), parseFinanceFixedPayment(input).paid_on);
}

export async function editFixedExpense(id: unknown, input: unknown, userId: string) {
  requireUser(userId);
  return financeModel.editFixedExpense(financeUuid(id), parseUpdateFinanceFixedExpense(input));
}

export async function deleteFixedExpense(id: unknown, userId: string) {
  requireUser(userId);
  if (!await financeModel.deleteFixedExpense(financeUuid(id), userId)) {
    throw new FinanceError(404, "Gasto fixo não encontrado ou ação não permitida.");
  }
}
