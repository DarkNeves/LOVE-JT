import { Button } from '../../components/common/Button';
import type { FinanceTransaction } from '../../types/domain';
import { FinanceCreditSheet } from './FinanceCreditSheet';

export function FinanceTransactionOptionsSheet({ row, userId, onChoose, onClose, onExitComplete }: {
  row: FinanceTransaction | null; userId: string; onChoose: (action: 'edit' | 'delete', row: FinanceTransaction) => void;
  onClose: () => void; onExitComplete: () => void;
}) {
  const allowed = Boolean(row && row.owner_user_id === userId && row.source !== 'credit_invoice_payment' && !row.credit_purchase_id);
  return <FinanceCreditSheet isOpen={allowed} title={row?.title ?? 'Movimentação'} ariaLabel="Opções da movimentação"
    onClose={onClose} onExitComplete={onExitComplete} className="finance-transaction-options">
    <div className="finance-transaction-options__actions">
      <Button fullWidth variant="secondary" onClick={() => { if (allowed && row) onChoose('edit', row); }}>Editar</Button>
      <Button fullWidth variant="danger" onClick={() => { if (allowed && row) onChoose('delete', row); }}>Excluir</Button>
      <Button fullWidth variant="ghost" onClick={onClose}>Cancelar</Button>
    </div>
  </FinanceCreditSheet>;
}
