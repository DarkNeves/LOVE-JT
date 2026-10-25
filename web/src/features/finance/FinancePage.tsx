import {
  ChevronLeft, ChevronRight,
  Plus, ReceiptText, UsersRound,
} from 'lucide-react';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { hasDialogHistory } from '../../components/common/nativeDialogHistory';
import { PageHeader } from '../../components/common/PageHeader';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { MainTabMotionContext, PageTransition } from '../../components/motion/LoveMotion';
import type { FinanceFixedExpense, FinanceFixedOccurrence, FinanceTransaction, ListFinanceTransactionsInput, CreditRecurringRule } from '../../types/domain';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { HomeSection } from '../home/HomeSection';
import { FinanceTransactionSheet } from './FinanceTransactionSheet';
import { FinanceToast } from './FinanceToast';
import { financeAnalyticMovements, financeCashTotals, financeMonthRange, financeTotals, formatFinanceCents, sortFinanceMovements, type FinanceMovementSort } from './financeMonth';
import { useFinanceMonth } from './useFinanceMonth';
import { useFinanceCategories } from './useFinanceCategories';
import { useFinanceFixed } from './useFinanceFixed';
import { FinanceScheduledCard } from './FinanceScheduledCard';
import { FinanceCategoryTotalsCard } from './FinanceCategoryTotalsCard';
import { FinanceDeleteSheet, FinanceFixedDeleteSheet, FinanceFixedOptionsSheet } from './FinanceDeleteSheet';
import { openFinanceComposer } from './openFinanceComposer';
import { useFinanceSavings } from './useFinanceSavings';
import { FinanceSavingsCard } from './FinanceSavingsCard';
import { availableFinanceBalance } from './FinanceSavingsStore';
import { useFinanceCreditCards } from './useFinanceCreditCards';
import { FinanceCreditSummaryCard } from './FinanceCreditSummaryCard';
import { FinanceMonthSummary } from './FinanceMonthSummary';
import { FinanceTransactionOptionsSheet } from './FinanceTransactionOptionsSheet';
import './financeInteraction.css';
import { FinanceExpenseChecklistCard } from './FinanceExpenseChecklistCard';
import { FinanceMovementsList } from './FinanceMovementsList';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { FinanceMovementSortControl } from './FinanceMovementSortControl';

type FinanceView = ListFinanceTransactionsInput['view'];

const MONTH_FORMAT = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
// UI flag only: reserve data, history and cash calculations remain available for reactivation.
const SHOW_FINANCE_SAVINGS_CARD = false;
const VIEWS: ReadonlyArray<{ id: FinanceView; label: string; accessibleLabel: string }> = [
  { id: 'couple', label: 'Nós', accessibleLabel: 'Nós: ver finanças do casal' },
  { id: 'mine', label: 'Meu', accessibleLabel: 'Meu: ver minhas finanças' },
];

function FinancePeriodHeader({ month, onChange }: { month: Date; onChange: (month: Date) => void }) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const shiftMonth = (offset: number) => onChange(new Date(year, monthIndex + offset, 1, 12));

  return (
    <nav className="finance-period" aria-label="Período financeiro">
      <button
        type="button"
        className="icon-button"
        aria-label="Mês anterior"
        disabled={year === 1000 && monthIndex === 0}
        onClick={() => shiftMonth(-1)}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <p className="finance-period__label" aria-live="polite" aria-atomic="true">
        <time dateTime={`${year}-${String(monthIndex + 1).padStart(2, '0')}`}>
          {MONTH_FORMAT.format(month)}
        </time>
      </p>
      <button
        type="button"
        className="icon-button"
        aria-label="Próximo mês"
        disabled={year === 9999 && monthIndex === 11}
        onClick={() => shiftMonth(1)}
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </nav>
  );
}

export function FinancePage({ initialComposerOpen = false, onComposerClosed }: { initialComposerOpen?: boolean; onComposerClosed?: () => void } = {}) {
  const mainTabActive = useContext(MainTabMotionContext);
  const location = useLocation();
  const navigate = useNavigate();
  const { partner, room, userId } = useSessionBootstrap();
  const [composerOpen, setComposerOpen] = useState(initialComposerOpen);
  const composerWasOpen = useRef(false);
  useEffect(() => {
    if (!onComposerClosed) return;
    if (composerOpen) composerWasOpen.current = true;
    else if (composerWasOpen.current) onComposerClosed();
  }, [composerOpen, onComposerClosed]);
  const [purchaseCardId, setPurchaseCardId] = useState('');
  const [editingRecurring, setEditingRecurring] = useState<CreditRecurringRule | null>(null);
  const [quickCreateEntry, setQuickCreateEntry] = useState(initialComposerOpen);
  const [deletingFixed, setDeletingFixed] = useState<FinanceFixedExpense | null>(null);
  const [selectedFixed, setSelectedFixed] = useState<FinanceFixedExpense | null>(null);
  const pendingFixedAction = useRef<{ action: 'edit' | 'delete'; definition: FinanceFixedExpense } | null>(null);
  const pendingFixedDelete = useRef<FinanceFixedExpense | null>(null);
  const [editingFixed, setEditingFixed] = useState<FinanceFixedExpense | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<FinanceTransaction | null>(null);
  const [deletingRow, setDeletingRow] = useState<FinanceTransaction | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<FinanceTransaction | null>(null);
  const [requestedCard, setRequestedCard] = useState<{ id: string; invoiceId: string } | null>(null);
  const pendingTransactionAction = useRef<{ action: 'edit' | 'delete'; row: FinanceTransaction } | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('Movimentação adicionada');
  const [selectedView, setSelectedView] = useState<FinanceView>('couple');
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1, 12);
  });
  const isCouple = selectedView === 'couple';
  const [allMovementsOpen, setAllMovementsOpen] = useState(false);
  const [movementSort, setMovementSort] = useState<FinanceMovementSort>('newest');
  const pendingMovementAction = useRef<{ row: FinanceTransaction } | { id: string; invoiceId: string } | null>(null);
  useEffect(() => { pendingMovementAction.current = null; setAllMovementsOpen(false); }, [selectedView, selectedMonth, userId]);
  const partnerName = partner?.username?.trim() || 'Seu amor';
  const data = useFinanceMonth(room?.room_id ?? '', userId ?? '', selectedView, selectedMonth, mainTabActive !== false);
  useEffect(() => {
    const row = data.lastSaved;
    if (!row) return;
    const [year, month] = row.occurred_at.split('-').map(Number);
    setSelectedMonth(new Date(year, month - 1, 1, 12));
    setSelectedView(row.scope === 'couple' ? 'couple' : 'mine');
  }, [data.lastSaved]);
  const savings = useFinanceSavings(room?.room_id ?? '', userId ?? '', !isCouple);
  const credit = useFinanceCreditCards(room?.room_id ?? '', userId ?? '', !isCouple);
  const creditPeriod = financeMonthRange(selectedMonth);
  const analytic = isCouple ? credit.store.readSharedPeriod(creditPeriod.from, creditPeriod.to) : credit.store.readPeriod(creditPeriod.from, creditPeriod.to);
  useEffect(() => {
    const refresh = () => {
      if (mainTabActive === false || document.visibilityState !== 'visible') return;
      if (isCouple) void credit.store.ensureSharedPeriod(creditPeriod.from, creditPeriod.to);
      else void credit.store.ensurePeriod(creditPeriod.from, creditPeriod.to);
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [credit.store, isCouple, creditPeriod.from, creditPeriod.to, credit.analyticVersion, mainTabActive]);
  const scheduled = useFinanceFixed(room?.room_id ?? '', userId ?? '', selectedView, selectedMonth);
  useEffect(() => { if (credit.analyticVersion) scheduled.refresh(); }, [credit.analyticVersion, scheduled.refresh]);
  const categoryData = useFinanceCategories(room?.room_id ?? '', userId ?? '');
  const categoryById = useMemo(() => new Map(categoryData.categories.map((category) => [category.id, category])), [categoryData.categories]);
  const totals = useMemo(() => data.ready && (!isCouple || analytic.ready) ? financeTotals(data.transactions, isCouple ? analytic.installments : []) : null, [data.ready, data.transactions, isCouple, analytic.ready, analytic.installments]);
  const available = totals ? availableFinanceBalance(financeCashTotals(data.transactions).balance, selectedView, savings.snapshot) : undefined;
  const monthlyInstallments = analytic.installments;
  const monthlyMovements = useMemo(() => financeAnalyticMovements(data.transactions, monthlyInstallments, isCouple ? 'couple' : undefined), [data.transactions, monthlyInstallments, isCouple]);
  const sortedMovements = useMemo(() => sortFinanceMovements(monthlyMovements, movementSort), [monthlyMovements, movementSort]);
  const transactionById = new Map(data.transactions.map(row => [`cash:${row.id}`, row]));
  const cardById = new Map([...credit.cards, ...credit.archivedCards].map(card => [card.id, card]));
  const summaryReady = data.ready && analytic.ready;
  const summaryError = data.error || analytic.error;
  const retrySummary = () => {
    data.refresh();
    if (isCouple) void credit.store.ensureSharedPeriod(creditPeriod.from, creditPeriod.to, true);
    else void credit.store.ensurePeriod(creditPeriod.from, creditPeriod.to, true);
  };
  const display = (value: bigint | undefined) => value === undefined ? '—' : formatFinanceCents(value);

  useLayoutEffect(() => {
    // This reset also runs on mount; retain the explicit + creation intent.
    setComposerOpen(initialComposerOpen);
    setPurchaseCardId('');
    setEditingRecurring(null);
    setDeletingFixed(null);
    setSelectedFixed(null);
    pendingFixedAction.current = null;
    pendingFixedDelete.current = null;
    setEditingFixed(null);
    setEditingTransaction(null);
    setDeletingRow(null);
    setSelectedTransaction(null);
    setRequestedCard(null);
    pendingTransactionAction.current = null;
    setToastOpen(false);
  }, [initialComposerOpen, room?.room_id, userId]);

  useLayoutEffect(() => {
    const state = location.state as { financeOpen?: boolean; financeCreated?: FinanceTransaction; financeFixedCreated?: FinanceFixedOccurrence; financeCreditCreated?: import('../../types/domain').CreditPurchaseResult } | null;
    if (!state || !room?.room_id || !userId) return;
    const row = state.financeCreated;
    const fixed = state.financeFixedCreated;
    const createdCredit = state.financeCreditCreated;
    if (row?.room_id === room.room_id && row.owner_user_id === userId) {
      data.acceptSaved(row);
      const [year, month] = row.occurred_at.split('-').map(Number);
      setSelectedMonth(new Date(year, month - 1, 1, 12));
      if (row.scope === 'personal') setSelectedView('mine');
      setToastMessage('Movimentação adicionada'); setToastOpen(true);
    }
    if (fixed?.room_id === room.room_id && fixed.owner_user_id === userId) {
      scheduled.acceptSaved(fixed, true);
      const [year, month] = fixed.month.split('-').map(Number);
      setSelectedMonth(new Date(year, month - 1, 1, 12));
      if (fixed.scope === 'personal') setSelectedView('mine');
      setToastMessage('Gasto fixo adicionado'); setToastOpen(true);
    }
    if (createdCredit?.purchase.owner_user_id === userId && createdCredit.installments.length) {
      const [year, month] = (createdCredit.installments[0].analytic_competence_date ?? createdCredit.installments[0].competence_date).split('-').map(Number);
      setSelectedMonth(new Date(year, month - 1, 1, 12));
      setSelectedView(row?.credit_purchase_id ? 'couple' : 'mine');
      data.refresh(); scheduled.refresh(); credit.store.refreshSharedPeriods();
      setToastMessage('Gasto vinculado ao cartão.'); setToastOpen(true);
    }
    if (state.financeOpen) { setEditingTransaction(null); setEditingRecurring(null); setPurchaseCardId(''); setEditingFixed(null); setQuickCreateEntry(true); setComposerOpen(true); }
    if (state.financeOpen || row || fixed || createdCredit) {
      const { financeOpen: _open, financeCreated: _created, financeFixedCreated: _fixed, financeCreditCreated: _credit, ...rest } = state;
      navigate(`${location.pathname}${location.search}`, { replace: true, state: rest });
    }
  }, [location.key, location.state, room?.room_id, userId, data.acceptSaved, scheduled.acceptSaved, navigate]);

  useEffect(() => {
    if (!toastOpen) return;
    const timer = window.setTimeout(() => setToastOpen(false), 2400);
    return () => window.clearTimeout(timer);
  }, [toastOpen, toastMessage]);

  const acceptMovement = (row: FinanceTransaction) => {
    data.acceptSaved(row);
    if (!isCouple) credit.store.refreshCash();
    const [year, month] = row.occurred_at.split('-').map(Number);
    setSelectedMonth(new Date(year, month - 1, 1, 12));
    if (row.scope === 'personal' && selectedView === 'couple') setSelectedView('mine');
    if (row.scope === 'couple' && row.payer_user_id && row.payer_user_id !== userId) setSelectedView('couple');
  };

  return (
    <PageTransition entrance="finance">
      <div className="app-page finance-page">
        <PageHeader
          eyebrow="PLANOS E CONQUISTAS"
          title="Finanças"
          action={
            <Button
              type="button"
              className="button--compact finance-add-button"
              icon={<Plus size={22} aria-hidden="true" />}
              aria-label="Adicionar movimentação"
              aria-haspopup="dialog"
              title="Nova movimentação"
              disabled={!room?.room_id || !userId}
              onClick={() => openFinanceComposer(() => { setEditingTransaction(null); setEditingRecurring(null); setPurchaseCardId(''); setQuickCreateEntry(false); setToastOpen(false); setEditingFixed(null); setComposerOpen(true); })}
            />
          }
        />

        <div className="finance-controls">
          <FinancePeriodHeader month={selectedMonth} onChange={setSelectedMonth} />
          <div
            className="agenda-mode-switch finance-scope-switch"
            data-view={selectedView}
            role="radiogroup"
            data-tab-swipe-ignore
            aria-label="Visão financeira"
            onKeyDown={handleRadioGroupKeyDown}
          >
            <span className="agenda-mode-switch__indicator" aria-hidden="true" />
            {VIEWS.map((view) => (
              <button
                key={view.id}
                type="button"
                role="radio"
                aria-checked={selectedView === view.id}
                aria-label={view.accessibleLabel}
                tabIndex={selectedView === view.id ? 0 : -1}
                onClick={() => setSelectedView(view.id)}
              >
                {view.label}
              </button>
            ))}
          </div>
        </div>

        <div className="finance-sections">
          <FinanceMonthSummary key={`summary:${userId}:${room?.room_id}:${selectedView}`} month={selectedMonth}
            movements={monthlyMovements} cards={[...credit.cards, ...credit.archivedCards]} categories={categoryById}
            ready={summaryReady} error={summaryError} onRetry={retrySummary} />

          {SHOW_FINANCE_SAVINGS_CARD && !isCouple && room?.room_id && userId ? <FinanceSavingsCard key={`savings:${userId}:${room.room_id}`}
            roomId={room.room_id} month={financeMonthRange(selectedMonth).from} snapshot={savings.snapshot}
            available={available} error={savings.error} onRetry={savings.refresh}
            onSaved={result => {
              savings.accept(result.snapshot);
              credit.store.refreshCash();
              const amount = formatFinanceCents(BigInt(result.movement.amount_cents));
              setToastMessage(result.movement.type === 'deposit' ? `${amount} guardados na Caixinha` : `${amount} voltaram para seu saldo`);
              setToastOpen(true);
            }} /> : null}

          {!isCouple && room?.room_id && userId ? <FinanceCreditSummaryCard key={`credit:${userId}:${room.room_id}`}
            summary={credit.summary} error={credit.summaryError} store={credit.store}
            requestedCard={requestedCard} onCloseRequestedCard={() => setRequestedCard(null)}
            onAddPurchase={id => { setEditingRecurring(null); setPurchaseCardId(id); setEditingFixed(null); setQuickCreateEntry(false); setComposerOpen(true); }}
            onCash={result => { if (result.transaction) data.acceptSaved(result.transaction); }}
            onEditRecurring={rule => { setEditingRecurring(rule); setPurchaseCardId(rule.card_id); setEditingFixed(null); setQuickCreateEntry(false); setComposerOpen(true); }}
            onFixedScheduled={saved => {
              scheduled.acceptSaved(saved.occurrence, true); scheduled.refresh();
              const [year, month] = saved.occurrence.month.split('-').map(Number);
              setSelectedMonth(new Date(year, month - 1, 1, 12)); setSelectedView(saved.occurrence.scope === 'couple' ? 'couple' : 'mine');
              setToastMessage('Gasto fixo vinculado a Programados'); setToastOpen(true);
            }}
            onToast={message => { setToastMessage(message); setToastOpen(true); }} /> : null}

          {isCouple ? (
            <HomeSection title="No casal" icon={UsersRound} naturalHeight>
              <dl className="finance-couple-summary">
                <div><dt>Você</dt><dd>{display(totals ? totals.byOwner.get(userId ?? '')?.moved ?? 0n : undefined)}</dd></div>
                <div><dt>{partnerName}</dt><dd>{display(totals ? totals.byOwner.get(partner?.user_id ?? '')?.moved ?? 0n : undefined)}</dd></div>
              </dl>
              <p className="finance-couple-summary__hint">Total movimentado por pessoa no mês.</p>
            </HomeSection>
          ) : null}

          <FinanceScheduledCard key={`${userId}:${room?.room_id}`} rows={scheduled.rows} ready={scheduled.ready}
            error={scheduled.error} userId={userId ?? ''} categories={categoryById} onRetry={scheduled.refresh}
            onOpenOptions={definition => {
              if (definition.owner_user_id === userId) setSelectedFixed(definition);
            }}
            onPaid={payment => {
              scheduled.acceptSaved(payment.occurrence);
              acceptMovement(payment.transaction);
              setToastMessage('Pagamento confirmado');
              setToastOpen(true);
            }} onCardTracked={saved => {
              scheduled.acceptSaved(saved.occurrence); credit.store.acceptPurchase(saved.result, saved.created);
              if (saved.transaction) data.acceptSaved(saved.transaction);
              credit.store.refreshSharedPeriods();
              setToastMessage('Gasto fixo confirmado no cartão'); setToastOpen(true);
            }} />

          <FinanceCategoryTotalsCard transactions={data.transactions} categories={categoryById} ready={summaryReady}
            installments={monthlyInstallments} error={summaryError} onRetry={retrySummary} />

          {userId ? <FinanceExpenseChecklistCard key={userId} userId={userId} visible={!isCouple} /> : null}
          <HomeSection id="finance-movements" title="Movimentações" icon={ReceiptText} naturalHeight
            action={<FinanceMovementSortControl value={movementSort} onChange={setMovementSort} />}>
            {summaryError ? <ErrorState compact title={summaryReady ? 'Não foi possível atualizar' : 'Movimentações indisponíveis'} message={summaryError} onRetry={retrySummary} /> : null}
            {!summaryReady && !summaryError ? <p role="status">Atualizando movimentações do mês…</p> : null}
            {monthlyMovements.length > 0 ? (
              <FinanceMovementsList movements={sortedMovements.slice(0, 5)} transactions={transactionById} cards={cardById} categories={categoryById} userId={userId ?? ''} partnerName={partnerName}
                onTransaction={setSelectedTransaction} onCard={(id, invoiceId) => setRequestedCard({ id, invoiceId })} />
            ) : summaryReady && !summaryError ? (
              <EmptyState compact icon={ReceiptText}
                title={isCouple ? 'Nenhuma movimentação do casal neste mês' : 'Você ainda não registrou movimentações neste mês'}
                description="Use o + para adicionar uma entrada ou saída." />
            ) : null}
            {monthlyMovements.length > 5 ? <button type="button" className="finance-movements-all" aria-haspopup="dialog" onClick={() => setAllMovementsOpen(true)}>Ver todos</button> : null}
          </HomeSection>
        </div>
        <FinanceCreditSheet isOpen={allMovementsOpen} title="Movimentações" onClose={() => { pendingMovementAction.current = null; setAllMovementsOpen(false); }} className="finance-movements-sheet"
          action={<FinanceMovementSortControl value={movementSort} onChange={setMovementSort} />}
          onExitComplete={() => {
            const finish = () => {
              if (!pendingMovementAction.current) return;
              if (hasDialogHistory()) { requestAnimationFrame(finish); return; }
              const action = pendingMovementAction.current; pendingMovementAction.current = null;
              if ('row' in action) { if (action.row.owner_user_id === userId) setSelectedTransaction(action.row); }
              else setRequestedCard(action);
            };
            finish();
          }}>
          <p className="finance-movements-period">{MONTH_FORMAT.format(selectedMonth)} · {isCouple ? 'Nós' : 'Meu'}</p>
          <FinanceMovementsList movements={sortedMovements} transactions={transactionById} cards={cardById} categories={categoryById} userId={userId ?? ''} partnerName={partnerName}
            onTransaction={row => { pendingMovementAction.current = { row }; setAllMovementsOpen(false); }}
            onCard={(id, invoiceId) => { pendingMovementAction.current = { id, invoiceId }; setAllMovementsOpen(false); }} />
        </FinanceCreditSheet>
        {room?.room_id && userId ? (
          <FinanceTransactionSheet key={`${userId}:${room.room_id}`} isOpen={composerOpen} roomId={room.room_id} userId={userId}
            partnerId={partner?.user_id ?? ''} editingTransaction={editingTransaction}
            editingRecurring={editingRecurring} onRecurringEdited={rule => { credit.store.acceptRecurring({ ...rule, fixed_scope: editingRecurring?.fixed_scope }); scheduled.refresh(); setComposerOpen(false); setEditingRecurring(null); setToastMessage('Recorrência atualizada para os próximos meses.'); setToastOpen(true); }}
            allowCredit={quickCreateEntry || !isCouple} creditStore={credit.store} initialPaymentMethod={purchaseCardId ? 'credit_card' : 'cash'} initialCardId={purchaseCardId}
            onCreditSaved={result => {
              credit.store.acceptPurchase(result);
              setComposerOpen(false);
              setSelectedView('mine');
              const [year, month] = (result.installments[0].analytic_competence_date ?? result.installments[0].competence_date).split('-').map(Number);
              setSelectedMonth(new Date(year, month - 1, 1, 12));
              const range = financeMonthRange(new Date(year, month - 1, 1, 12));
              void credit.store.ensurePeriod(range.from, range.to, true);
              setToastMessage('Compra adicionada ao cartão.'); setToastOpen(true);
            }}
            onIntegratedCreditSaved={saved => {
              if ('occurrence' in saved) {
                scheduled.acceptSaved(saved.occurrence, true); setComposerOpen(false);
                const [year, month] = saved.occurrence.month.split('-').map(Number);
                setSelectedMonth(new Date(year, month - 1, 1, 12)); setSelectedView(saved.occurrence.scope === 'couple' ? 'couple' : 'mine');
                setToastMessage('Gasto fixo programado. Confirme a cobrança em Programados.'); setToastOpen(true); return;
              }
              credit.store.acceptPurchase(saved.result);
              if (saved.transaction) data.acceptSaved(saved.transaction);
              credit.store.refreshSharedPeriods(); scheduled.refresh();
              setComposerOpen(false);
              const [year, month] = (saved.result.installments[0].analytic_competence_date ?? saved.result.installments[0].competence_date).split('-').map(Number);
              setSelectedMonth(new Date(year, month - 1, 1, 12));
              if (saved.transaction) setSelectedView('couple');
              else setSelectedView('mine');
              setToastMessage('Gasto vinculado ao cartão.'); setToastOpen(true);
            }}
            quickCreateEntry={quickCreateEntry}
            autoFocusAmount={false}
            onDeleteFixed={definition => {
              if (definition.owner_user_id !== userId) return;
              pendingFixedDelete.current = definition;
              setComposerOpen(false);
            }}
            onExitComplete={() => {
              const definition = pendingFixedDelete.current;
              pendingFixedDelete.current = null;
              if (definition) { setEditingFixed(null); setDeletingFixed(definition); }
            }}
            editingFixed={editingFixed} onFixedEdited={definition => {
              setComposerOpen(false); setEditingFixed(null); scheduled.acceptEdited(definition);
              setToastMessage('Gasto fixo atualizado'); setToastOpen(true);
            }}
            onClose={() => { setComposerOpen(false); setEditingTransaction(null); }} onSaved={(row) => {
              setComposerOpen(false);
              const edited = Boolean(editingTransaction); setEditingTransaction(null);
              acceptMovement(row);
              setToastMessage(edited ? 'Movimentação atualizada' : 'Movimentação adicionada');
              setToastOpen(true);
            }} onFixedSaved={row => {
              setComposerOpen(false);
              scheduled.acceptSaved(row, true);
              const [year, month] = row.month.split('-').map(Number);
              setSelectedMonth(new Date(year, month - 1, 1, 12));
              if (row.scope === 'personal' && selectedView === 'couple') setSelectedView('mine');
              setToastMessage('Gasto fixo adicionado');
              setToastOpen(true);
            }} />
        ) : null}
        <FinanceTransactionOptionsSheet row={selectedTransaction} userId={userId ?? ''}
          onClose={() => { pendingTransactionAction.current = null; setSelectedTransaction(null); }}
          onChoose={(action, row) => {
            if (row.owner_user_id !== userId || row.source === 'credit_invoice_payment' || row.credit_purchase_id) return;
            pendingTransactionAction.current = { action, row }; setSelectedTransaction(null);
          }} onExitComplete={() => {
            const finish = () => {
              if (!pendingTransactionAction.current) return;
              // A reduced-motion exit can finish before its asynchronous history cleanup.
              if (hasDialogHistory()) { window.requestAnimationFrame(finish); return; }
              const pending = pendingTransactionAction.current; pendingTransactionAction.current = null;
              if (pending.row.owner_user_id !== userId || pending.row.source === 'credit_invoice_payment' || pending.row.credit_purchase_id) return;
              if (pending.action === 'delete') setDeletingRow(pending.row);
              else { setEditingFixed(null); setEditingRecurring(null); setPurchaseCardId(''); setEditingTransaction(pending.row); setQuickCreateEntry(false); setComposerOpen(true); }
            };
            finish();
          }} />
        <FinanceDeleteSheet key={`delete:${userId}:${room?.room_id}`} row={deletingRow} userId={userId ?? ''}
          onClose={() => setDeletingRow(null)} onDeleted={(row, result) => {
            setDeletingRow(null); data.acceptDeleted(row);
            if (!isCouple) credit.store.refreshCash();
            if (result.occurrence) scheduled.acceptSaved(result.occurrence, false, true);
            setToastMessage('Movimentação excluída'); setToastOpen(true);
          }} />
        <FinanceToast isOpen={toastOpen} message={toastMessage} />
        <FinanceFixedOptionsSheet key={`options-fixed:${userId}:${room?.room_id}`} definition={selectedFixed} userId={userId ?? ''}
          onClose={() => { pendingFixedAction.current = null; setSelectedFixed(null); }}
          onChoose={(action, definition) => {
            if (definition.owner_user_id !== userId) return;
            pendingFixedAction.current = { action, definition };
            setSelectedFixed(null);
          }} onExitComplete={() => {
            const finish = () => {
              if (!pendingFixedAction.current) return;
              if (hasDialogHistory()) { window.requestAnimationFrame(finish); return; }
              const pending = pendingFixedAction.current; pendingFixedAction.current = null;
              if (pending.definition.owner_user_id !== userId) return;
              if (pending.action === 'delete') setDeletingFixed(pending.definition);
              else { setEditingRecurring(pending.definition.credit_recurring_rule ?? null); setEditingFixed(pending.definition.credit_recurring_rule ? null : pending.definition); setPurchaseCardId(pending.definition.credit_recurring_rule?.card_id ?? ''); setQuickCreateEntry(false); setComposerOpen(true); }
            };
            finish();
          }} />
        <FinanceFixedDeleteSheet key={`delete-fixed:${userId}:${room?.room_id}`} definition={deletingFixed} userId={userId ?? ''}
          onClose={() => setDeletingFixed(null)} onDeleted={definition => {
            setDeletingFixed(null);
            if (definition.credit_recurring_rule) { credit.store.acceptRecurring({ ...definition.credit_recurring_rule, is_active: false, cancelled_at: new Date().toISOString() }); scheduled.refresh(); }
            else scheduled.acceptDeleted(definition);
            setToastMessage(definition.credit_recurring_rule ? 'Gasto fixo cancelado' : 'Gasto fixo excluído'); setToastOpen(true);
          }} />
      </div>
    </PageTransition>
  );
}
