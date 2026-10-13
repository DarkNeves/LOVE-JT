import type { CreditInvoiceBalance } from '../../types/domain';

const labels = { open: 'Aberta', closed: 'Fechada', paid: 'Paga', overdue: 'Vencida' };
export function FinanceCreditStatus({ status }: { status: CreditInvoiceBalance['status'] }) {
  return <span className={`finance-credit-status finance-credit-status--${status}`}>{labels[status]}</span>;
}
export function FinanceCreditSkeleton({ kind = 'rows', label }: { kind?: 'summary' | 'card' | 'detail' | 'rows'; label: string }) {
  return <div className={`finance-credit-skeleton finance-credit-skeleton--${kind}`} role="status" aria-label={label}>
    <span /><span /><span />
  </div>;
}
export { useFinanceSheetViewport as useCreditSheetViewport } from './financeSheetViewport';
