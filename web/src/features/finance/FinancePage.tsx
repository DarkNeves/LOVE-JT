import {
  ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight,
  Plus, CreditCard, ReceiptText, Trash2, UsersRound, Wallet,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { PageHeader } from '../../components/common/PageHeader';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PageTransition } from '../../components/motion/LoveMotion';
import type { FinanceFixedExpense, FinanceFixedOccurrence, FinanceTransaction, ListFinanceTransactionsInput, CreditRecurringRule } from '../../types/domain';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { formatDateOnly } from '../../utils/date';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { HomeSection } from '../home/HomeSection';
import { FinanceTransactionSheet } from './FinanceTransactionSheet';
import { FinanceToast } from './FinanceToast';
import { financeMonthRange, financeTotals, formatFinanceCents } from './financeMonth';
import { useFinanceMonth } from './useFinanceMonth';
import { useFinanceCategories } from './useFinanceCategories';
import { financeCategoryIcon } from './financeCategoryIcons';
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

type FinanceView = ListFinanceTransactionsInput['view'];

const MONTH_FORMAT = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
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

function FinanceSummaryCard({ income, expense, balance, negative, personal }: { income: string; expense: string; balance: string; negative: boolean; personal: boolean }) {
  return (
    <HomeSection id="finance-month-summary" title="Resumo do mês" icon={Wallet} naturalHeight>
      <dl className="finance-summary">
        <div className={`finance-summary__balance${negative ? ' is-negative' : ''}`}>
          <dt>{personal ? 'Saldo disponível' : 'Saldo'}</dt>
          <dd>{balance}</dd>
        </div>
        <div className="finance-summary__total finance-summary__total--income">
          <dt><ArrowDownLeft size={16} aria-hidden="true" /> Entradas</dt>
          <dd>{income}</dd>
        </div>
        <div className="finance-summary__total finance-summary__total--expense">
          <dt><ArrowUpRight size={16} aria-hidden="true" /> Saídas</dt>
          <dd>{expense}</dd>
        </div>
      </dl>
    </HomeSection>
  );
}

export function FinancePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { partner, room, userId } = useSessionBootstrap();
  const [composerOpen, setComposerOpen] = useState(false);
  const [purchaseCardId, setPurchaseCardId] = useState('');
  const [editingRecurring, setEditingRecurring] = useState<CreditRecurringRule | null>(null);
  const [quickCreateEntry, setQuickCreateEntry] = useState(false);
  const [deletingFixed, setDeletingFixed] = useState<FinanceFixedExpense | null>(null);
  const [selectedFixed, setSelectedFixed] = useState<FinanceFixedExpense | null>(null);
  const pendingFixedAction = useRef<{ action: 'edit' | 'delete'; definition: FinanceFixedExpense } | null>(null);
  const pendingFixedDelete = useRef<FinanceFixedExpense | null>(null);
  const [editingFixed, setEditingFixed] = useState<FinanceFixedExpense | null>(null);
  const [deletingRow, setDeletingRow] = useState<FinanceTransaction | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('Movimentação adicionada');
  const [selectedView, setSelectedView] = useState<FinanceView>('couple');
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1, 12);
  });
  const isCouple = selectedView === 'couple';
  const partnerName = partner?.username?.trim() || 'Seu amor';
  const data = useFinanceMonth(room?.room_id ?? '', userId ?? '', selectedView, selectedMonth);
  const savings = useFinanceSavings(room?.room_id ?? '', userId ?? '', !isCouple);
  const credit = useFinanceCreditCards(room?.room_id ?? '', userId ?? '', !isCouple);
  const creditPeriod = financeMonthRange(selectedMonth);
  const analytic = credit.store.readPeriod(creditPeriod.from, creditPeriod.to);
  useEffect(() => {
    if (!isCouple) void credit.store.ensurePeriod(creditPeriod.from, creditPeriod.to);
  }, [credit.store, isCouple, creditPeriod.from, creditPeriod.to, credit.analyticVersion]);
  const scheduled = useFinanceFixed(room?.room_id ?? '', userId ?? '', selectedView, selectedMonth);
  const categoryData = useFinanceCategories(room?.room_id ?? '', userId ?? '');
  const categoryById = useMemo(() => new Map(categoryData.categories.map((category) => [category.id, category])), [categoryData.categories]);
  const totals = useMemo(() => data.ready ? financeTotals(data.transactions) : null, [data.ready, data.transactions]);
  const available = totals ? availableFinanceBalance(totals.balance, selectedView, savings.snapshot) : undefined;
  const display = (value: bigint | undefined) => value === undefined ? '—' : formatFinanceCents(value);

  useLayoutEffect(() => {
    setComposerOpen(false);
    setPurchaseCardId('');
    setEditingRecurring(null);
    setDeletingFixed(null);
    setSelectedFixed(null);
    pendingFixedAction.current = null;
    pendingFixedDelete.current = null;
    setEditingFixed(null);
    setDeletingRow(null);
    setToastOpen(false);
  }, [room?.room_id, userId]);

  useLayoutEffect(() => {
    const state = location.state as { financeOpen?: boolean; financeCreated?: FinanceTransaction; financeFixedCreated?: FinanceFixedOccurrence } | null;
    if (!state || !room?.room_id || !userId) return;
    const row = state.financeCreated;
    const fixed = state.financeFixedCreated;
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
    if (state.financeOpen) { setEditingRecurring(null); setPurchaseCardId(''); setEditingFixed(null); setQuickCreateEntry(true); setComposerOpen(true); }
    if (state.financeOpen || row || fixed) {
      const { financeOpen: _open, financeCreated: _created, financeFixedCreated: _fixed, ...rest } = state;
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
  };

  return (
    <PageTransition>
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
              onClick={() => openFinanceComposer(() => { setEditingRecurring(null); setPurchaseCardId(''); setQuickCreateEntry(false); setToastOpen(false); setEditingFixed(null); setComposerOpen(true); })}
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
          <FinanceSummaryCard income={display(totals?.income)} expense={display(totals?.expense)} balance={display(available)} negative={available !== undefined && available < 0n} personal={!isCouple} />

          {!isCouple && room?.room_id && userId ? <FinanceSavingsCard key={`savings:${userId}:${room.room_id}`}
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
            availableBalance={credit.summary?.as_of?.slice(0, 7) === creditPeriod.from.slice(0, 7) ? available : undefined}
            onAddPurchase={id => { setEditingRecurring(null); setPurchaseCardId(id); setEditingFixed(null); setQuickCreateEntry(false); setComposerOpen(true); }}
            onCash={result => { if (result.transaction) data.acceptSaved(result.transaction); }}
            onEditRecurring={rule => { setEditingRecurring(rule); setPurchaseCardId(rule.card_id); setEditingFixed(null); setQuickCreateEntry(false); setComposerOpen(true); }}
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
            }} />

          <FinanceCategoryTotalsCard transactions={data.transactions} categories={categoryById} ready={data.ready && (isCouple || analytic.ready)}
            installments={isCouple ? [] : analytic.installments} error={isCouple ? null : analytic.error}
            onRetry={() => void credit.store.ensurePeriod(creditPeriod.from, creditPeriod.to, true)} />

          <HomeSection title="Movimentações" icon={ReceiptText} naturalHeight>
            {data.error ? <ErrorState compact title={data.ready ? 'Não foi possível atualizar' : 'Movimentações indisponíveis'} message={data.error} onRetry={data.refresh} /> : null}
            {data.transactions.length > 0 ? (
              <ul className="finance-transactions">
                {data.transactions.map((row) => {
                  const category = row.category_id ? categoryById.get(row.category_id) : undefined;
                  const Icon = row.source === 'credit_invoice_payment' ? CreditCard : financeCategoryIcon(category);
                  return (
                    <li key={row.id} className={`finance-transaction finance-transaction--${row.type}`}>
                      <span className="finance-transaction__icon" aria-hidden="true"><Icon size={18} /></span>
                      <div className="finance-transaction__details"><strong>{row.title}</strong>
                        <small>{row.source === 'credit_invoice_payment' ? row.notes ?? 'Pagamento de fatura' : row.type === 'income' ? 'Entrada' : 'Saída'} · {formatDateOnly(row.occurred_at, { day: '2-digit', month: 'short' })} · {row.scope === 'couple' ? 'Do casal' : 'Só eu'}</small>
                      </div>
                      <span className="finance-transaction__amount">{formatFinanceCents(BigInt(row.amount_cents) * (row.type === 'expense' ? -1n : 1n))}</span>
                      {row.owner_user_id === userId && row.source !== 'credit_invoice_payment' ? <button type="button" className="finance-transaction__delete"
                        aria-label={`Excluir movimentação: ${row.title}`} onClick={() => setDeletingRow(row)}><Trash2 size={15} aria-hidden="true" /></button> : null}
                    </li>
                  );
                })}
              </ul>
            ) : data.ready && !data.error ? (
              <EmptyState compact icon={ReceiptText}
                title={isCouple ? 'Nenhuma movimentação do casal neste mês' : 'Você ainda não registrou movimentações neste mês'}
                description="Use o + para adicionar uma entrada ou saída." />
            ) : null}
          </HomeSection>
        </div>
        {room?.room_id && userId ? (
          <FinanceTransactionSheet key={`${userId}:${room.room_id}`} isOpen={composerOpen} roomId={room.room_id} userId={userId}
            editingRecurring={editingRecurring} onRecurringEdited={rule => { credit.store.acceptRecurring(rule); setComposerOpen(false); setEditingRecurring(null); setToastMessage('Recorrência atualizada para os próximos meses.'); setToastOpen(true); }}
            allowCredit={!isCouple} creditStore={credit.store} initialPaymentMethod={purchaseCardId ? 'credit_card' : 'cash'} initialCardId={purchaseCardId}
            onCreditSaved={result => {
              credit.store.acceptPurchase(result);
              setComposerOpen(false);
              const [year, month] = result.installments[0].competence_date.split('-').map(Number);
              setSelectedMonth(new Date(year, month - 1, 1, 12));
              const range = financeMonthRange(new Date(year, month - 1, 1, 12));
              void credit.store.ensurePeriod(range.from, range.to, true);
              setToastMessage('Compra adicionada ao cartão.'); setToastOpen(true);
            }}
            quickCreateEntry={quickCreateEntry}
            autoFocusAmount={!editingFixed}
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
            onClose={() => setComposerOpen(false)} onSaved={(row) => {
              setComposerOpen(false);
              acceptMovement(row);
              setToastMessage('Movimentação adicionada');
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
            const pending = pendingFixedAction.current;
            pendingFixedAction.current = null;
            if (!pending || pending.definition.owner_user_id !== userId) return;
            if (pending.action === 'delete') setDeletingFixed(pending.definition);
            else { setEditingRecurring(null); setEditingFixed(pending.definition); setQuickCreateEntry(false); setComposerOpen(true); }
          }} />
        <FinanceFixedDeleteSheet key={`delete-fixed:${userId}:${room?.room_id}`} definition={deletingFixed} userId={userId ?? ''}
          onClose={() => setDeletingFixed(null)} onDeleted={definition => {
            setDeletingFixed(null); scheduled.acceptDeleted(definition);
            setToastMessage('Gasto fixo excluído'); setToastOpen(true);
          }} />
      </div>
    </PageTransition>
  );
}
