import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth';
import { FinanceError } from '../domain/finance';
import * as service from '../services/financeExpenseChecklistService';
function failure(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof FinanceError) { res.status(error.status).json({ error: error.message }); return; }
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code === '42501') res.status(403).json({ error: 'Acesso à anotação não permitido.' });
  else if (['23514', '23502', '23503', '22003'].includes(code)) res.status(400).json({ error: 'Dados da anotação inválidos.' });
  else next(error);
}
export async function list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.list(req.user?.id ?? '', req.query.month) }); } catch (error) { failure(error, res, next); }
}
export async function create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.status(201).json({ data: await service.create(req.user?.id ?? '', req.body) }); } catch (error) { failure(error, res, next); }
}
export async function edit(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.edit(req.user?.id ?? '', req.params.id, req.body) }); } catch (error) { failure(error, res, next); }
}
export async function status(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await service.status(req.user?.id ?? '', req.params.id, req.body) }); } catch (error) { failure(error, res, next); }
}
export async function remove(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { await service.remove(req.user?.id ?? '', req.params.id); res.status(204).send(); } catch (error) { failure(error, res, next); }
}
