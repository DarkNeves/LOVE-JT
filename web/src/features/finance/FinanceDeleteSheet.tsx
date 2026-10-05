import { useEffect, useRef, useState } from 'react';
import { BottomSheet } from '../../components/common/BottomSheet';
import { Modal } from '../../components/common/Modal';
import { Button } from '../../components/common/Button';
import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceDeleteResult, FinanceTransaction, FinanceFixedExpense } from '../../types/domain';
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

export function FinanceFixedOptionsSheet({ definition, userId, onClose, onChoose, onExitComplete }: {
  definition: FinanceFixedExpense | null; userId: string; onClose: () => void;
  onChoose: (action: 'edit' | 'delete', definition: FinanceFixedExpense) => void;
  onExitComplete: () => void;
}) {
  const choose = (action: 'edit' | 'delete') => {
    if (definition?.owner_user_id === userId) onChoose(action, definition);
  };
  return <Modal isOpen={Boolean(definition && definition.owner_user_id === userId)} onClose={onClose}
    onExitComplete={onExitComplete} title="Gasto programado" size="sm" motionPreset="fast"
    className="finance-fixed-delete-modal"
    footer={<><Button type="button" variant="secondary" onClick={() => choose('edit')}>Editar</Button>
      <Button type="button" variant="danger" onClick={() => choose('delete')}>Excluir</Button></>}>
    {definition ? <p><strong>{definition.title}</strong> · {formatFinanceCents(BigInt(definition.amount_cents))}</p> : null}
  </Modal>;
}

export function FinanceFixedDeleteSheet({ definition, userId, onClose, onDeleted }: {
  definition: FinanceFixedExpense | null; userId: string; onClose: () => void;
  onDeleted: (definition: FinanceFixedExpense) => void;
}) {
  const { finance } = useAppServices();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setError(''); }, [definition?.id]);
  const close = () => { if (!submitting.current) onClose(); };
  const remove = async () => {
    if (!definition || definition.owner_user_id !== userId || submitting.current) return;
    submitting.current = true; setSaving(true); setError('');
    try {
      await finance.removeFixedExpense(definition.id);
      if (mounted.current) onDeleted(definition);
    } catch (reason) {
      if (mounted.current) setError(reason instanceof Error ? reason.message : 'Não foi possível excluir. Tente novamente.');
    } finally { submitting.current = false; if (mounted.current) setSaving(false); }
  };
  return <Modal isOpen={Boolean(definition && definition.owner_user_id === userId)} onClose={close}
    title="Excluir gasto fixo?" description="Deseja excluir este gasto programado?" size="sm" motionPreset="fast"
    className="finance-fixed-delete-modal"
    footer={<><Button type="button" variant="ghost" onClick={close} disabled={saving}>Cancelar</Button>
      <Button type="button" variant="danger" onClick={() => void remove()} isLoading={saving}>Excluir</Button></>}>
    {definition ? <p><strong>{definition.title}</strong> · {formatFinanceCents(BigInt(definition.amount_cents))}</p> : null}
    <p>O gasto sairá de Programados e não gerará novos vencimentos. As movimentações de pagamentos já realizados serão preservadas.</p>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
  </Modal>;
}
