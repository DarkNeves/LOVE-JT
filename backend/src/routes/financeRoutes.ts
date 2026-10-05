import { Router } from "express";
import * as financeController from "../controllers/financeController";

const router = Router();
router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.vary("Authorization");
  next();
});
router.get("/categories", financeController.listCategories);
router.get('/savings', financeController.getSavings);
router.post('/savings/movements', financeController.moveSavings);
router.get("/transactions", financeController.listTransactions);
router.post("/transactions", financeController.createTransaction);
router.patch("/transactions/:transactionId", financeController.updateTransaction);
router.delete("/transactions/:transactionId", financeController.deleteTransaction);
router.get("/fixed-expenses/occurrences", financeController.listFixedOccurrences);
router.post("/fixed-expenses", financeController.createFixedExpense);
router.patch("/fixed-expenses/:fixedExpenseId", financeController.editFixedExpense);
router.delete("/fixed-expenses/:fixedExpenseId", financeController.deleteFixedExpense);
router.post("/fixed-expenses/occurrences/:occurrenceId/pay", financeController.payFixedOccurrence);
export default router;
