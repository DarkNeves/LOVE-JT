import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { FinanceError } from "../domain/finance";
import * as financeService from "../services/financeService";

function handleError(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof FinanceError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  const savingsErrors: Record<string, string> = {
    PVS01: 'Saldo disponível insuficiente para guardar esse valor.',
    PVS02: 'Você não tem esse valor guardado na Caixinha.',
    PVS03: 'Essa tentativa já foi usada com outro valor. Abra uma nova operação.',
    PVS04: 'Não é possível guardar usando um mês com valores em outra moeda.',
  };
  if (savingsErrors[String(code)]) {
    res.status(400).json({ error: savingsErrors[String(code)] }); return;
  }
  if (code === "42501") {
    res.status(403).json({ error: "Ação financeira não permitida." });
  } else if (code === "P0002") {
    res.status(404).json({ error: "Registro financeiro não encontrado ou ação não permitida." });
  } else if (["23503", "23514", "23502", "22003", "22007", "22008"].includes(String(code))) {
    // Do not expose constraint details or identifiers from private rows.
    res.status(400).json({ error: "Dados financeiros inválidos." });
  } else {
    next(error);
  }
}

export async function getSavings(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await financeService.getSavings(req.query, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}
export async function moveSavings(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await financeService.moveSavings(req.body, req.user?.id ?? '') }); }
  catch (error) { handleError(error, res, next); }
}

export async function deleteFixedExpense(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await financeService.deleteFixedExpense(req.params.fixedExpenseId, req.user?.id ?? "");
    res.status(204).send();
  } catch (error) { handleError(error, res, next); }
}

export async function listCategories(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json({ data: await financeService.listCategories(req.query.room_id, req.user?.id ?? "") });
  } catch (error) { handleError(error, res, next); }
}

export async function listTransactions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json({ data: await financeService.listTransactions(req.query, req.user?.id ?? "") });
  } catch (error) { handleError(error, res, next); }
}

export async function createTransaction(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json({ data: await financeService.createTransaction(req.body, req.user?.id ?? "") });
  } catch (error) { handleError(error, res, next); }
}

export async function updateTransaction(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json({ data: await financeService.updateTransaction(req.params.transactionId, req.body, req.user?.id ?? "") });
  } catch (error) { handleError(error, res, next); }
}

export async function deleteTransaction(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json({ data: await financeService.deleteTransaction(req.params.transactionId, req.user?.id ?? "") });
  } catch (error) { handleError(error, res, next); }
}

export async function createFixedExpense(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.status(201).json({ data: await financeService.createFixedExpense(req.body, req.user?.id ?? "") }); }
  catch (error) { handleError(error, res, next); }
}

export async function listFixedOccurrences(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await financeService.listFixedOccurrences(req.query, req.user?.id ?? "") }); }
  catch (error) { handleError(error, res, next); }
}

export async function payFixedOccurrence(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await financeService.payFixedOccurrence(req.params.occurrenceId, req.body, req.user?.id ?? "") }); }
  catch (error) { handleError(error, res, next); }
}

export async function editFixedExpense(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try { res.json({ data: await financeService.editFixedExpense(req.params.fixedExpenseId, req.body, req.user?.id ?? "") }); }
  catch (error) { handleError(error, res, next); }
}
