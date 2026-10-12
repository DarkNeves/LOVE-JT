import { FinanceError, financeUuid } from '../domain/finance';
import { parseCreditCardQuery, parseCreateCreditCard, parseCreateCreditPurchase, parseUpdateCreditCard, parseCreditCardDetailsQuery, parseCreditPurchasesQuery } from '../domain/financeCredit';
import * as model from '../models/financeCreditModel';
import { parseInstallmentQuery, parseFutureQuery, parseRecurringQuery, parseCreateRecurring, parseRecurringFields } from '../domain/financeCredit';
import { parseCreditSettlement, parseCreditInvoicePage } from '../domain/financeCredit';
import { parseSharedCreditPurchase, parseCreditFixed } from '../domain/financeCredit';

function requireUser(userId: string) {
  if (!userId) throw new FinanceError(401, 'Autenticação necessária.');
}
export async function createSharedPurchase(input: unknown, userId: string) {
  requireUser(userId); const parsed = parseSharedCreditPurchase(input);
  if (parsed.payer_user_id !== userId) throw new FinanceError(403, 'Escolha seu próprio cartão.');
  return model.createSharedPurchase(parsed);
}
export async function createFixed(input: unknown, userId: string) { requireUser(userId); return model.createFixed(parseCreditFixed(input)); }
export async function listSharedInstallments(input: unknown, userId: string) { requireUser(userId); return model.listSharedInstallments(parseCreditPurchasesQuery(input)); }
export async function confirmTracking(id: unknown, userId: string) { requireUser(userId); return model.confirmTracking(financeUuid(id)); }
export async function scheduleRecurring(id: unknown, userId: string) { requireUser(userId); return model.scheduleRecurring(financeUuid(id)); }
export async function listCards(input: unknown, userId: string) {
  requireUser(userId);
  return model.listCards(parseCreditCardQuery(input).room_id);
}
export async function createCard(input: unknown, userId: string) {
  requireUser(userId);
  return model.createCard(parseCreateCreditCard(input));
}
export async function createPurchase(input: unknown, userId: string) {
  requireUser(userId);
  return model.createPurchase(parseCreateCreditPurchase(input));
}
export async function getSummary(input: unknown, userId: string) {
  requireUser(userId); return model.getSummary(parseCreditCardQuery(input).room_id);
}
export async function getDetails(id: unknown, input: unknown, userId: string) {
  requireUser(userId); const query = parseCreditCardDetailsQuery(input);
  return model.getDetails(financeUuid(id), query.date, userId, query.offset);
}
export async function listPurchases(input: unknown, userId: string) {
  requireUser(userId); return model.listPurchases(parseCreditPurchasesQuery(input), userId);
}
export async function diagnosePurchase(id: unknown, input: unknown, userId: string) {
  requireUser(userId); return model.diagnosePurchase(financeUuid(id), parseCreditPurchasesQuery(input), userId);
}
export async function editCard(id: unknown, input: unknown, userId: string) {
  requireUser(userId); return model.editCard(financeUuid(id), parseUpdateCreditCard(input));
}
export async function archiveCard(id: unknown, userId: string) {
  requireUser(userId); return model.archiveCard(financeUuid(id));
}
export async function deleteCard(id: unknown, userId: string) {
  requireUser(userId); return model.deleteCard(financeUuid(id));
}
export async function listInstallments(input: unknown, userId: string) { requireUser(userId); return model.listInstallments(parseInstallmentQuery(input), userId); }
export async function getFuture(id: unknown, input: unknown, userId: string) {
  requireUser(userId); const query = parseFutureQuery(input); return model.getFuture(financeUuid(id), query.date, query.offset);
}
export async function listRecurring(input: unknown, userId: string) {
  requireUser(userId); const query = parseRecurringQuery(input); return model.listRecurring(query.card_id, userId, query.offset);
}
export async function createRecurring(input: unknown, userId: string) { requireUser(userId); return model.createRecurring(parseCreateRecurring(input)); }
export async function editRecurring(id: unknown, input: unknown, userId: string) { requireUser(userId); return model.editRecurring(financeUuid(id), parseRecurringFields(input)); }
export async function cancelRecurring(id: unknown, userId: string) { requireUser(userId); return model.cancelRecurring(financeUuid(id)); }
export async function payInvoice(id: unknown, input: unknown, userId: string) {
  requireUser(userId); return model.payInvoice(financeUuid(id), parseCreditSettlement(input).idempotency_key);
}
export async function listInvoices(id: unknown, input: unknown, userId: string) {
  requireUser(userId); return model.listInvoices(financeUuid(id), parseCreditInvoicePage(input));
}
export async function getInvoice(id: unknown, input: unknown, userId: string) {
  requireUser(userId); return model.getInvoice(financeUuid(id), parseCreditInvoicePage(input));
}
export async function refundPurchase(id: unknown, input: unknown, userId: string) {
  requireUser(userId); return model.refundPurchase(financeUuid(id), parseCreditSettlement(input).idempotency_key);
}
