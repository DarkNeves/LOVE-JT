import { CreditCard, ChevronRight } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import type { FinanceCreditCardSummary, CreditRecurringRule } from '../../types/domain';
import { FinanceCreditStore } from './FinanceCreditStore';
import { formatFinanceCents } from './financeMonth';
import { formatDateOnly } from '../../utils/date';
import { FinanceCreditSkeleton } from './FinanceCreditFeedback';
import './financeCredit.css';

const FinanceCreditArea = lazy(() => import('./FinanceCreditArea'));
export function FinanceCreditSummaryCard({ summary, error, store, availableBalance, onToast, onAddPurchase, onEditRecurring, onCash }: {
  summary: FinanceCreditCardSummary | null; error: string | null; store: FinanceCreditStore; onToast: (message: string) => void;
  availableBalance?: bigint;
  onAddPurchase: (cardId: string) => void;
  onEditRecurring: (rule: CreditRecurringRule) => void;
  onCash: (result: import('../../types/domain').CreditSettlementResult) => void;
}) {
  const [open, setOpen] = useState(false), [visited, setVisited] = useState(false);
  const show = () => { setVisited(true); setOpen(true); };
  const currentDue = BigInt(summary?.current_invoices_due_cents ?? '0');
  const hasDebt = currentDue > 0n;
  const hasFutureDebt = BigInt(summary?.future_installments_cents ?? '0') > 0n;
  const after = summary ? (availableBalance ?? BigInt(summary.available_cash_cents ?? '0')) - currentDue : null;
  const overdue = summary?.next_due_on && summary.as_of && summary.next_due_on < summary.as_of;
  return <>
    <section className="finance-credit-summary" aria-label="Cartões pessoais">
      <button type="button" className="finance-credit-summary__button" aria-haspopup="dialog" aria-label="Abrir meus cartões" onClick={show}>
        <span className="finance-credit-summary__icon"><CreditCard size={22} aria-hidden="true" /></span>
        <span className="finance-credit-summary__text"><strong>Cartões</strong>
          {!summary && !error ? <FinanceCreditSkeleton kind="summary" label="Carregando resumo dos cartões" /> : <span>{!summary ? '—' : summary.active_count || hasDebt || hasFutureDebt ? `${formatFinanceCents(currentDue)} em faturas` : 'Nenhum cartão cadastrado.'}</span>}
          {summary ? <small>{summary.active_count ? `${summary.active_count} ${summary.active_count === 1 ? 'cartão ativo' : 'cartões ativos'}` : hasDebt || hasFutureDebt ? 'Cartões arquivados' : 'Adicionar cartão'}
            {summary.next_due_on ? ` · ${overdue ? 'Vencida em' : 'Próximo vencimento'} ${formatDateOnly(summary.next_due_on, { day: '2-digit', month: 'short' })}` : ''}</small> : null}
        </span><ChevronRight size={18} aria-hidden="true" />
      </button>
      {hasDebt && after !== null ? <dl aria-label="Saldo disponível atual após as faturas atuais" className={`finance-credit-after finance-summary__balance${after < 0n ? ' is-negative' : ''}`}><dt>Após compromissos</dt><dd>{formatFinanceCents(after)}</dd></dl> : null}
      {error ? <p className="form-error" role="alert">{error} <button type="button" onClick={() => void store.ensureSummary(true)}>Tentar novamente</button></p> : null}
    </section>
    {visited ? <Suspense fallback={open ? <FinanceCreditSkeleton kind="card" label="Abrindo cartões" /> : null}>
      <FinanceCreditArea isOpen={open} onClose={() => setOpen(false)} store={store} onToast={onToast} onAddPurchase={onAddPurchase} onEditRecurring={onEditRecurring} onCash={onCash} />
    </Suspense> : null}
  </>;
}
