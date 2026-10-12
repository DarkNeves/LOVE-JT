import { CreditCard, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FinanceCreditCardSummary, CreditRecurringRule } from '../../types/domain';
import { FinanceCreditStore } from './FinanceCreditStore';
import { FinanceCreditSkeleton } from './FinanceCreditFeedback';
import { FinanceCreditMiniDeck } from './FinanceCreditMiniDeck';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import './financeCredit.css';

import FinanceCreditArea from './FinanceCreditArea';
import { FinanceCreditComposer } from './FinanceCreditComposer';
export function FinanceCreditSummaryCard({ summary, error, store, onToast, onAddPurchase, onEditRecurring, onCash, requestedCard, onCloseRequestedCard, onFixedScheduled, onShowMonth }: {
  summary: FinanceCreditCardSummary | null; error: string | null; store: FinanceCreditStore; onToast: (message: string) => void;
  onAddPurchase: (cardId: string) => void;
  onEditRecurring: (rule: CreditRecurringRule) => void;
  onCash: (result: import('../../types/domain').CreditSettlementResult) => void;
  requestedCard?: { id: string; date: string } | null; onCloseRequestedCard?: () => void;
  onFixedScheduled?: (saved: import('../../types/domain').CreditFixedResult) => void;
  onShowMonth?: (month: string) => void;
}) {
  const [open, setOpen] = useState(false), [visited, setVisited] = useState(false);
  const [adding, setAdding] = useState(false), [savingCard, setSavingCard] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [detailId, setDetailId] = useState('');
  useEffect(() => {
    if (requestedCard) { setVisited(true); setDetailId(requestedCard.id); setOpen(true); }
  }, [requestedCard]);
  const { cards, archivedCards, ready, cardsError } = store.read();
  useEffect(() => {
    void store.ensureCards();
    const refresh = () => { if (document.visibilityState === 'visible') void store.ensureCards(); };
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [store]);
  const show = (id: string) => { setVisited(true); setDetailId(id); setOpen(true); };
  const hasDebt = BigInt(summary?.current_invoices_due_cents ?? '0') > 0n;
  const hasFutureDebt = BigInt(summary?.future_installments_cents ?? '0') > 0n;
  const activeCount = summary?.active_count ?? cards.length;
  const empty = !cards.length && (ready || summary?.active_count === 0) && !cardsError;
  return <>
    <section className="finance-credit-summary" aria-label="Cartões pessoais">
      <header className="finance-credit-summary__header">
        <span className="finance-credit-summary__heading"><span className="finance-credit-summary__icon"><CreditCard size={19} aria-hidden="true" /></span><strong>Cartões</strong></span>
        <button type="button" className="icon-button finance-credit-summary__add" aria-label="Adicionar cartão pela tela principal" aria-haspopup="dialog" onClick={() => setAdding(true)}><Plus size={20} aria-hidden="true" /></button>
      </header>
      <div className="finance-credit-summary__content">
        {cards.length ? <div className="finance-credit-summary__preview"><FinanceCreditMiniDeck cards={cards} selectedId={selectedId} onSelect={setSelectedId} onOpen={show} /></div>
          : empty ? <span className="finance-credit-summary__empty"><CreditCard size={26} aria-hidden="true" />
            <strong>{archivedCards.length || hasDebt || hasFutureDebt ? 'Nenhum cartão ativo' : 'Nenhum cartão cadastrado.'}</strong><span>Adicione seu primeiro cartão</span></span>
          : <span className="finance-credit-summary__preview">{cardsError ? <span className="finance-credit-hint">Prévia da carteira indisponível</span> : <FinanceCreditSkeleton kind="card" label="Carregando prévia dos cartões" />}</span>}
        <span className="finance-credit-summary__footer">{summary || ready ? `${activeCount} ${activeCount === 1 ? 'cartão' : 'cartões'} na carteira` : 'Sua carteira'}</span>
        {archivedCards.length ? <details className="finance-credit-summary__archived"><summary>Cartões arquivados</summary>{archivedCards.map(card =>
          <button key={card.id} type="button" onClick={() => show(card.id)}>Consultar {card.name}</button>)}</details> : null}
      </div>
      {error ? <p className="form-error" role="alert">{error} <button type="button" onClick={() => void store.ensureSummary(true)}>Tentar novamente</button></p> : null}
      {cardsError ? <p className="form-error" role="alert">{cardsError} <button type="button" onClick={() => void store.ensureCards(true)}>Tentar carregar prévia</button></p> : null}
    </section>
    {visited ? <>
      <FinanceCreditArea detailsOnly isOpen={open} onClose={() => { setOpen(false); onCloseRequestedCard?.(); }} initialDetailId={detailId} initialDate={requestedCard?.date}
        selectedId={selectedId} onSelect={setSelectedId} store={store} onToast={onToast} onAddPurchase={onAddPurchase} onEditRecurring={onEditRecurring} onCash={onCash}
        onFixedScheduled={onFixedScheduled ? saved => { setOpen(false); onCloseRequestedCard?.(); onFixedScheduled(saved); } : undefined}
        onShowMonth={onShowMonth ? month => { setOpen(false); onCloseRequestedCard?.(); onShowMonth(month); } : undefined} />
    </> : null}
    <FinanceCreditSheet isOpen={adding} title="Adicionar cartão" closeLabel="Fechar cadastro de cartão" busy={savingCard} onClose={() => setAdding(false)}>
      {adding ? <FinanceCreditComposer roomId={store.roomId} onBusy={setSavingCard}
        onSaved={card => { store.acceptSaved(card); setAdding(false); onToast('Cartão adicionado'); }} /> : null}
    </FinanceCreditSheet>
  </>;
}
