import { ArrowDownLeft, ArrowUpRight, ChartNoAxesCombined, ChevronRight, CreditCard } from 'lucide-react';
import { useState } from 'react';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import type { FinanceCategory, FinanceCreditCard } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { HomeSection } from '../home/HomeSection';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { FinanceMonthFilterPanel } from './FinanceMonthFilterPanel';
import { financeCategoryIcon } from './financeCategoryIcons';
import { financeAnalyticTotals, filterFinanceAnalyticMovements, financeMovementScopeLabel, formatFinanceCents, formatFinanceResult, type FinanceAnalyticMovement } from './financeMonth';
import './financeMonthSummary.css';

const MONTH_FORMAT = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const FILTERS = [{ id: 'all', label: 'Tudo' }, { id: 'income', label: 'Entradas' }, { id: 'expense', label: 'Despesas' }] as const;

function MonthFigures({ movements, ready, month }: { movements: readonly FinanceAnalyticMovement[]; ready: boolean; month: Date }) {
  const totals = financeAnalyticTotals(movements);
  const largeTotals = formatFinanceCents(totals.income).length > 18 || formatFinanceCents(totals.expense).length > 18;
  const tone = !ready || totals.result === 0n ? 'neutral' : totals.result > 0n ? 'positive' : 'negative';
  return <div className="finance-month-figures" aria-busy={!ready}>
    <p className="finance-month-figures__month">{MONTH_FORMAT.format(month)}</p>
    <dl>
      <div className={`finance-month-figures__result is-${tone}`}>
        <dt>Resultado do mês</dt><dd>{ready ? formatFinanceResult(totals.result) : '—'}</dd>
      </div>
      <div className={`finance-month-figures__totals${largeTotals ? ' finance-month-figures__totals--large' : ''}`}>
        <div className="is-income"><dt><ArrowDownLeft size={15} aria-hidden="true" />Entradas</dt><dd>{ready ? formatFinanceCents(totals.income) : '—'}</dd></div>
        <div className="is-expense"><dt><ArrowUpRight size={15} aria-hidden="true" />Despesas</dt><dd>{ready ? formatFinanceCents(totals.expense) : '—'}</dd></div>
      </div>
    </dl>
    {ready && totals.result < 0n ? <p className="finance-month-figures__hint">Você gastou mais do que entrou neste mês.</p> : null}
  </div>;
}

export function FinanceMonthSummary({ month, movements, cards, categories, ready, error, onRetry }: {
  month: Date; movements: readonly FinanceAnalyticMovement[]; cards: readonly FinanceCreditCard[];
  ready: boolean; error: string | null; onRetry: () => void;
  categories?: ReadonlyMap<string, FinanceCategory>;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'income' | 'expense'>('all');
  const visible = filterFinanceAnalyticMovements(movements, filter);
  const totals = financeAnalyticTotals(movements);
  const cardById = new Map(cards.map(card => [card.id, card]));
  const status = error ? <ErrorState compact title="Resumo indisponível" message={error} onRetry={onRetry} />
    : !ready ? <p className="finance-month-figures__hint" role="status">Atualizando resumo do mês…</p> : null;
  return <>
    <HomeSection id="finance-month-summary" title="Resumo do mês" icon={ChartNoAxesCombined} naturalHeight
      action={<button type="button" className="icon-button finance-month-summary__open" aria-label="Abrir resumo do mês" aria-haspopup="dialog"
        onClick={() => { setFilter('all'); setOpen(true); }}><ChevronRight size={19} aria-hidden="true" /></button>}>
      <MonthFigures key={month.getTime()} movements={movements} ready={ready} month={month} />
      {status}
    </HomeSection>
    <FinanceCreditSheet isOpen={open} title="Resumo do mês" onClose={() => setOpen(false)} className="finance-month-sheet" motionPreset="finance-summary"
      fixedContent={<div className="finance-month-sheet__fixed">
      <MonthFigures key={month.getTime()} movements={movements} ready={ready} month={month} />
      {status}
      <div className="finance-month-filters" role="radiogroup" aria-label="Movimentações do resumo" data-tab-swipe-ignore onKeyDown={handleRadioGroupKeyDown}>
        {FILTERS.map(item => <button key={item.id} type="button" role="radio" aria-checked={filter === item.id}
          tabIndex={filter === item.id ? 0 : -1} onClick={() => setFilter(item.id)}>{item.label}</button>)}
      </div>
      </div>}>
      <FinanceMonthFilterPanel filter={filter}>
      {filter !== 'all' ? <p className={`finance-month-filter-total is-${filter}`}>
        <span>{filter === 'income' ? 'Total de entradas' : 'Total de despesas'}</span>
        <strong>{ready ? formatFinanceCents(filter === 'income' ? totals.income : totals.expense) : '—'}</strong>
      </p> : null}
      {ready && visible.length ? <ul className="finance-transactions finance-month-list">
        {visible.map(row => {
          const card = row.cardId ? cardById.get(row.cardId) : undefined;
          const origin = row.cardId ? `${card?.name ?? 'Cartão de crédito'}${card?.last4 ? ` •••• ${card.last4}` : ''}` : row.paymentMethod === 'credit_card' ? 'Cartão de crédito' : row.type === 'income' ? 'Entrada · Conta' : 'Saída · Conta';
          const scopeLabel = financeMovementScopeLabel(row.scope);
          const installment = row.installmentCount && row.installmentCount > 1 && !row.adjustment ? ` · Parcela ${row.installmentNumber}/${row.installmentCount}` : row.recurring ? ' · Recorrente' : '';
          const category = row.categoryId ? categories?.get(row.categoryId) : undefined;
          const Icon = category ? financeCategoryIcon(category) : row.cardId || row.paymentMethod === 'credit_card' ? CreditCard : row.type === 'income' ? ArrowDownLeft : ArrowUpRight;
          const signedAmount = row.type === 'income' ? row.amount : -row.amount;
          return <li key={row.id} className={`finance-transaction finance-transaction--${row.type}${row.reversed ? ' finance-movement--reversed' : ''}`} data-movement-id={row.id}>
            <span className="finance-transaction__icon" aria-hidden="true"><Icon size={18} /></span>
            <div className="finance-transaction__details"><strong>{row.title}</strong><small>{origin}{installment}{row.adjustment ? ' · Estorno' : ''}{scopeLabel ? ` · ${scopeLabel}` : ''}</small>
              <small>{formatDateOnly(row.date)}</small>
              {row.reversed ? <small className="finance-movement-status">Estornada</small> : null}</div>
            <span className={`finance-transaction__amount is-${signedAmount > 0n ? 'income' : signedAmount < 0n ? 'expense' : 'neutral'}`}>{formatFinanceResult(signedAmount)}</span>
          </li>;
        })}
      </ul> : ready && !error ? <EmptyState compact icon={ChartNoAxesCombined} title="Nenhuma movimentação neste filtro" description="As entradas e despesas deste mês aparecerão aqui." /> : null}
      </FinanceMonthFilterPanel>
    </FinanceCreditSheet>
  </>;
}
