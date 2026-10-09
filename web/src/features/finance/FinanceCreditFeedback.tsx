import { useEffect, useState } from 'react';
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
export function useCreditSheetViewport(open: boolean) {
  const [style, setStyle] = useState<{ maxHeight: number; marginBottom: number }>();
  useEffect(() => {
    if (!open || !window.visualViewport) return;
    const view = window.visualViewport;
    const resize = () => setStyle({ maxHeight: Math.max(120, view.height - 40), marginBottom: Math.max(0, window.innerHeight - view.height - view.offsetTop) });
    resize(); view.addEventListener('resize', resize); view.addEventListener('scroll', resize);
    return () => { view.removeEventListener('resize', resize); view.removeEventListener('scroll', resize); };
  }, [open]);
  return style;
}
