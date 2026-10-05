import { CalendarClock, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/common/Button';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceCategory, FinanceFixedExpense, FinanceFixedOccurrence, FinanceFixedPayment } from '../../types/domain';
import { formatDateOnly, localDateInputValue } from '../../utils/date';
import { HomeSection } from '../home/HomeSection';
import { financeCategoryIcon } from './financeCategoryIcons';
import { formatFinanceCents } from './financeMonth';

export function FinanceScheduledCard({ rows, ready, error, userId, categories, onRetry, onPaid, onOpenOptions }: {
  rows: FinanceFixedOccurrence[]; ready: boolean; error: string | null; userId: string;
  categories: ReadonlyMap<string, FinanceCategory>; onRetry: () => void; onPaid: (payment: FinanceFixedPayment) => void;
  onOpenOptions: (definition: FinanceFixedExpense) => void;
}) {
  const { finance } = useAppServices();
  const [today, setToday] = useState(() => localDateInputValue(new Date()));
  const [saving, setSaving] = useState<Set<string>>(() => new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [postponed, setPostponed] = useState<Set<string>>(() => new Set());
  const inFlight = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const updateDate = () => setToday(localDateInputValue(new Date()));
    const timer = window.setInterval(updateDate, 60_000);
    window.addEventListener('focus', updateDate);
    return () => { mounted.current = false; window.clearInterval(timer); window.removeEventListener('focus', updateDate); };
  }, []);

  const pay = async (row: FinanceFixedOccurrence) => {
    if (row.status !== 'pending' || row.owner_user_id !== userId || inFlight.current.has(row.id)) return;
    inFlight.current.add(row.id);
    setSaving(new Set(inFlight.current));
    setErrors(previous => ({ ...previous, [row.id]: '' }));
    try {
      const result = await finance.payFixedOccurrence(row.id, localDateInputValue(new Date()));
      if (mounted.current) onPaid(result);
    } catch (reason) {
      if (mounted.current) setErrors(previous => ({ ...previous,
        [row.id]: reason instanceof Error ? reason.message : 'Não foi possível confirmar o pagamento. Tente novamente.' }));
    } finally {
      inFlight.current.delete(row.id);
      if (mounted.current) setSaving(new Set(inFlight.current));
    }
  };

  const pendingRows = rows.filter(row => row.status === 'pending');
  const paidRows = rows.filter(row => row.status === 'paid');
  const renderOccurrence = (row: FinanceFixedOccurrence) => {
    const category = row.category_id ? categories.get(row.category_id) : undefined;
    const Icon = financeCategoryIcon(category);
    const paid = row.status === 'paid';
    const due = !paid && row.due_at <= today;
    const canPay = !paid && row.owner_user_id === userId && row.month <= `${today.slice(0, 7)}-01`;
    return (
      <li key={row.id} className={`finance-scheduled${due ? ' is-due' : ''}${paid ? ' is-paid' : ''}`}>
        {row.owner_user_id === userId ? <button type="button" className="finance-scheduled__edit-area"
          disabled={saving.has(row.id)} aria-label={`Opções do gasto fixo: ${row.title}`} aria-haspopup="dialog"
          onClick={() => onOpenOptions(row.definition ?? {
            id: row.fixed_expense_id, room_id: row.room_id, owner_user_id: row.owner_user_id,
            scope: row.scope, title: row.title, category_id: row.category_id, amount_cents: row.amount_cents,
            due_day: row.due_day, start_month: row.month,
          })} /> : null}
        <div className="finance-scheduled__summary">
          <span className="finance-scheduled__icon" aria-hidden="true"><Icon size={18} /></span>
          <div className="finance-scheduled__details">
            <strong>{row.title}</strong>
            <small>{paid ? `${category?.name ?? 'Sem categoria'} · ` : null}<time dateTime={row.due_at}>{formatDateOnly(row.due_at, { day: '2-digit', month: 'short' })}</time>
              {paid ? <span className="finance-scheduled__paid"><Check size={12} aria-hidden="true" /> Pago</span> : <> · {row.scope === 'couple' ? 'Do casal' : 'Só eu'}</>}</small>
          </div>
          <div className="finance-scheduled__trailing">
            <span className="finance-scheduled__amount">{formatFinanceCents(BigInt(row.amount_cents))}</span>
          </div>
        </div>
        {canPay ? (
          <div className="finance-scheduled__actions" onClick={event => event.stopPropagation()}>
            <Button type="button" variant="ghost" className="button--compact finance-scheduled__pending" disabled={saving.has(row.id)}
              aria-pressed={postponed.has(row.id)}
              onClick={() => setPostponed(previous => new Set(previous).add(row.id))}>Ainda não</Button>
            <Button type="button" variant="primary" className="button--compact finance-scheduled__pay" isLoading={saving.has(row.id)}
              aria-label={`Já paguei: ${row.title}`} onClick={() => void pay(row)}>Já paguei</Button>
          </div>
        ) : !paid ? <small className="finance-scheduled__note">Pendente</small> : null}
        {errors[row.id] ? <p className="form-error" role="alert">{errors[row.id]}</p> : null}
      </li>
    );
  };
  return (
    <HomeSection title="Programados" icon={CalendarClock} naturalHeight>
      {error ? <ErrorState compact title="Programados indisponíveis" message={error} onRetry={onRetry} /> : null}
      {pendingRows.length ? <ul className="finance-scheduled-list">{pendingRows.map(renderOccurrence)}</ul>
        : paidRows.length ? <p className="finance-scheduled__note">Nenhum gasto pendente neste mês.</p>
        : ready && !error ? (
        <EmptyState compact icon={CalendarClock} title="Nenhum gasto fixo neste mês"
          description="Marque Gasto fixo ao adicionar uma saída. Os valores só entram nos totais quando você confirmar o pagamento." />
      ) : null}
      {paidRows.length ? <details className="finance-scheduled-paid">
        <summary><Check size={14} aria-hidden="true" /><span>Pagos</span><span>{paidRows.length}</span></summary>
        <ul className="finance-scheduled-list">{paidRows.map(renderOccurrence)}</ul>
      </details> : null}
    </HomeSection>
  );
}
