import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth';
import { FinanceError } from '../domain/finance';
import * as service from '../services/financeCreditService';

function handleError(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof FinanceError) { res.status(error.status).json({ error: error.message }); return; }
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const errors: Record<string, [number, string]> = {
    PVC01: [400, 'Limite disponível insuficiente.'], PVC02: [409, 'Esta tentativa já foi usada para outra operação.'],
    PVC03: [400, 'Cartão arquivado.'], PVC04: [409, 'O ciclo da compra já está fechado.'],
    PVC05: [400, 'O limite não pode ser menor que o valor já utilizado.'],
    PVC06: [409, 'Este cartão possui histórico. Arquive para preservá-lo.'],
    PVC07: [409, 'Esta recorrência já foi cancelada.'],
    PVC08: [400, 'Saldo insuficiente para pagar esta fatura.'],
    PVC09: [409, 'Esta fatura não possui saldo devido.'], PVC10: [409, 'Esta compra já foi estornada.'],
    PVC11: [409, 'A fatura foi atualizada. Tente novamente.'],
    PVS04: [400, 'Não é possível pagar com saldo em outra moeda.'],
    '42501': [403, 'Ação financeira não permitida.'], P0002: [404, 'Cartão não encontrado ou ação não permitida.'],
  };
  const mapped = errors[code] ?? (['23514', '23503', '23502', '22003', '22007', '22008'].includes(code)
    ? [400, 'Dados de cartão inválidos.'] as const : null);
  if (mapped) { res.status(mapped[0]).json({ error: mapped[1] }); return; }
  next(error);
}
export async function listCards(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.listCards(req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function createSharedPurchase(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.status(201).json({ data: await service.createSharedPurchase(req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function createFixed(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.status(201).json({ data: await service.createFixed(req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function listSharedInstallments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.listSharedInstallments(req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function confirmTracking(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.confirmTracking(req.params.trackingId, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function scheduleRecurring(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.scheduleRecurring(req.params.ruleId, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function payInvoice(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.payInvoice(req.params.invoiceId, req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function listInvoices(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.listInvoices(req.params.cardId, req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function getInvoice(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.getInvoice(req.params.invoiceId, req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function refundPurchase(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.refundPurchase(req.params.purchaseId, req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function createCard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.status(201).json({ data: await service.createCard(req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function createPurchase(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.status(201).json({ data: await service.createPurchase(req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function listPurchases(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.listPurchases(req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function diagnosePurchase(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.diagnosePurchase(req.params.purchaseId, req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function getSummary(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.getSummary(req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function getDetails(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.getDetails(req.params.cardId, req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function editCard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.editCard(req.params.cardId, req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function archiveCard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.archiveCard(req.params.cardId, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function deleteCard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { await service.deleteCard(req.params.cardId, req.user?.id ?? ''); res.status(204).send(); }
  catch (error) { handleError(error, res, next); }
}
export async function listInstallments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.listInstallments(req.query, req.user?.id ?? '') }); } catch (error) { handleError(error, res, next); }
}
export async function getFuture(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.getFuture(req.params.cardId, req.query, req.user?.id ?? '') }); } catch (error) { handleError(error, res, next); }
}
export async function listRecurring(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.listRecurring(req.query, req.user?.id ?? '') }); } catch (error) { handleError(error, res, next); }
}
export async function createRecurring(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.status(201).json({ data: await service.createRecurring(req.body, req.user?.id ?? '') }); } catch (error) { handleError(error, res, next); }
}
export async function editRecurring(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.editRecurring(req.params.ruleId, req.body, req.user?.id ?? '') }); } catch (error) { handleError(error, res, next); }
}
export async function cancelRecurring(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.cancelRecurring(req.params.ruleId, req.user?.id ?? '') }); } catch (error) { handleError(error, res, next); }
}
