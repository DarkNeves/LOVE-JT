import { CreditCard, ChevronRight, Plus } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { FinanceCreditCardSummary, CreditRecurringRule } from '../../types/domain';
import { FinanceCreditStore } from './FinanceCreditStore';
import { formatFinanceCents } from './financeMonth';
import { formatDateOnly } from '../../utils/date';
import { FinanceCreditSkeleton } from './FinanceCreditFeedback';
import { FinanceCreditMiniDeck } from './FinanceCreditMiniDeck';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import './financeCredit.css';

const FinanceCreditArea = lazy(() => import('./FinanceCreditArea'));
const FinanceCreditComposer = lazy(() => import('./FinanceCreditComposer').then(module => ({ default: module.FinanceCreditComposer })));
export function FinanceCreditSummaryCard({ summary, error, store, availableBalance, onToast, onAddPurchase, onEditRecurring, onCash }: {
  summary: FinanceCreditCardSummary | null; error: string | null; store: FinanceCreditStore; onToast: (message: string) => void;
  availableBalance?: bigint;
  onAddPurchase: (cardId: string) => void;
  onEditRecurring: (rule: CreditRecurringRule) => void;
  onCash: (result: import('../../types/domain').CreditSettlementResult) => void;
}) {
  const [open, setOpen] = useState(false), [visited, setVisited] = useState(false);
  const [adding, setAdding] = useState(false), [savingCard, setSavingCard] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const { cards, archivedCards, ready, cardsError } = store.read();
  useEffect(() => {
    void store.ensureCards();
    const refresh = () => { if (document.visibilityState === 'visible') void store.ensureCards(); };
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [store]);
  const show = () => { setVisited(true); setOpen(true); };
  const currentDue = BigInt(summary?.current_invoices_due_cents ?? '0');
  const hasDebt = currentDue > 0n;
  const hasFutureDebt = BigInt(summary?.future_installments_cents ?? '0') > 0n;
  const after = summary ? (availableBalance ?? BigInt(summary.available_cash_cents ?? '0')) - currentDue : null;
  const overdue = summary?.next_due_on && summary.as_of && summary.next_due_on < summary.as_of;
  const activeCount = summary?.active_count ?? cards.length;
  const empty = !cards.length && (ready || summary?.active_count === 0) && !cardsError;
  return <>
    <section className="finance-credit-summary" aria-label="Cartões pessoais">
      <header className="finance-credit-summary__header">
        <span className="finance-credit-summary__heading"><span className="finance-credit-summary__icon"><CreditCard size={19} aria-hidden="true" /></span><strong>Cartões</strong></span>
        <button type="button" className="icon-button finance-credit-summary__add" aria-label="Adicionar cartão pela tela principal" aria-haspopup="dialog" onClick={() => setAdding(true)}><Plus size={20} aria-hidden="true" /></button>
      </header>
      <div className="finance-credit-summary__content">
        <span className="finance-credit-summary__text">
          {!summary && !error ? <FinanceCreditSkeleton kind="summary" label="Carregando resumo dos cartões" /> : <span>{summary ? `${formatFinanceCents(currentDue)} em faturas` : '—'}</span>}
          {summary?.next_due_on ? <small>{`${overdue ? 'Vencida em' : 'Próximo vencimento'} ${formatDateOnly(summary.next_due_on, { day: '2-digit', month: 'short' })}`}</small> : null}
        </span>
        {cards.length ? <div className="finance-credit-summary__preview"><FinanceCreditMiniDeck cards={cards} selectedId={selectedId} onSelect={setSelectedId} /></div>
          : empty ? <span className="finance-credit-summary__empty"><CreditCard size={26} aria-hidden="true" />
            <strong>{archivedCards.length || hasDebt || hasFutureDebt ? 'Nenhum cartão ativo' : 'Nenhum cartão cadastrado.'}</strong><span>Adicione seu primeiro cartão</span></span>
          : <span className="finance-credit-summary__preview">{cardsError ? <span className="finance-credit-hint">Prévia da carteira indisponível</span> : <FinanceCreditSkeleton kind="card" label="Carregando prévia dos cartões" />}</span>}
        <span className="finance-credit-summary__footer"><span>{summary || ready ? `${activeCount} ${activeCount === 1 ? 'cartão' : 'cartões'} na carteira` : 'Sua carteira'}</span>
          <button type="button" className="finance-credit-summary__link" aria-haspopup="dialog" aria-label="Abrir meus cartões" onClick={show}>Ver todos <ChevronRight size={15} aria-hidden="true" /></button></span>
      </div>
      {hasDebt && after !== null ? <dl aria-label="Saldo disponível atual após as faturas atuais" className={`finance-credit-after finance-summary__balance${after < 0n ? ' is-negative' : ''}`}><dt>Após compromissos</dt><dd>{formatFinanceCents(after)}</dd></dl> : null}
      {error ? <p className="form-error" role="alert">{error} <button type="button" onClick={() => void store.ensureSummary(true)}>Tentar novamente</button></p> : null}
      {cardsError ? <p className="form-error" role="alert">{cardsError} <button type="button" onClick={() => void store.ensureCards(true)}>Tentar carregar prévia</button></p> : null}
    </section>
    {visited ? <Suspense fallback={open ? <FinanceCreditSkeleton kind="card" label="Abrindo cartões" /> : null}>
      <FinanceCreditArea isOpen={open} onClose={() => setOpen(false)} selectedId={selectedId} onSelect={setSelectedId} store={store} onToast={onToast} onAddPurchase={onAddPurchase} onEditRecurring={onEditRecurring} onCash={onCash} />
    </Suspense> : null}
    <FinanceCreditSheet isOpen={adding} title="Adicionar cartão" closeLabel="Fechar cadastro de cartão" busy={savingCard} onClose={() => setAdding(false)}>
      <Suspense fallback={<FinanceCreditSkeleton label="Abrindo cadastro de cartão" />}><FinanceCreditComposer roomId={store.roomId} onBusy={setSavingCard}
        onSaved={card => { store.acceptSaved(card); setAdding(false); onToast('Cartão adicionado'); }} /></Suspense>
    </FinanceCreditSheet>
  </>;
}
