import { useEffect, useRef, useState } from 'react';
import { BottomSheet } from '../../components/common/BottomSheet';
import { Button } from '../../components/common/Button';
import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceDeleteResult, FinanceTransaction } from '../../types/domain';
import { formatFinanceCents } from './financeMonth';

export function FinanceDeleteSheet({ row, userId, onClose, onDeleted }: {
  row: FinanceTransaction | null; userId: string; onClose: () => void;
  onDeleted: (row: FinanceTransaction, result: FinanceDeleteResult) => void;
}) {
  const { finance } = useAppServices();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setError(''); }, [row?.id]);
  const close = () => { if (!submitting.current) onClose(); };
  const remove = async () => {
    if (!row || row.owner_user_id !== userId || submitting.current) return;
    submitting.current = true; setSaving(true); setError('');
    try {
      const result = await finance.remove(row.id);
      if (mounted.current) onDeleted(row, result);
    } catch (reason) {
      if (mounted.current) setError(reason instanceof Error ? reason.message : 'Não foi possível excluir. Tente novamente.');
    } finally { submitting.current = false; if (mounted.current) setSaving(false); }
  };
  return (
    <BottomSheet isOpen={Boolean(row)} onClose={close} ariaLabel="Excluir movimentação" className="finance-delete-sheet">
      <span className="memory-options-sheet__handle" aria-hidden="true" />
      <h2>Excluir movimentação?</h2>
      {row ? <p><strong>{row.title}</strong> · {formatFinanceCents(BigInt(row.amount_cents))}</p> : null}
      <p>O lançamento será removido dos totais. Se for um pagamento de gasto fixo, a ocorrência voltará a ficar pendente.</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div><Button type="button" variant="ghost" onClick={close} disabled={saving}>Cancelar</Button>
        <Button type="button" variant="danger" onClick={() => void remove()} isLoading={saving}>Excluir</Button></div>
    </BottomSheet>
  );
}
