import { CreditCard } from 'lucide-react';
import type { FinanceCategory, FinanceCreditCard, FinanceTransaction } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { financeCategoryIcon } from './financeCategoryIcons';
import { formatFinanceResult, type FinanceAnalyticMovement } from './financeMonth';
export function FinanceMovementsList({ movements, transactions, cards, categories, userId, partnerName,
  onTransaction, onCard }: {
  movements: readonly FinanceAnalyticMovement[]; transactions: ReadonlyMap<string, FinanceTransaction>;
  cards: ReadonlyMap<string, FinanceCreditCard>; categories: ReadonlyMap<string, FinanceCategory>;
  userId: string; partnerName: string; onTransaction?: (row: FinanceTransaction) => void; onCard?: (id: string, date: string) => void;
}) {
  return <ul className="finance-transactions finance-movement-list">{movements.map(movement => {
    const row = transactions.get(movement.id), card = movement.cardId ? cards.get(movement.cardId) : undefined;
    const category = movement.categoryId ? categories.get(movement.categoryId) : undefined;
    const Icon = category ? financeCategoryIcon(category) : movement.paymentMethod === 'credit_card' ? CreditCard : financeCategoryIcon(category);
    const actionable = Boolean(onTransaction && row && row.owner_user_id === userId && row.source !== 'credit_invoice_payment' && !row.credit_purchase_id);
    const cardAction = Boolean(onCard && card && movement.cardId);
    const origin = (movement.cardId ? card?.name ?? 'Cartão de crédito' : movement.paymentMethod === 'credit_card' ? 'Do casal · Cartão de crédito' : movement.type === 'income' ? 'Entrada · Conta' : 'Saída · Conta')
      + (movement.recurring ? ' · Recorrente' : '')
      + (movement.installmentCount && movement.installmentCount > 1 && !movement.adjustment ? ` · ${movement.installmentNumber}/${movement.installmentCount}` : '')
      + (movement.adjustment ? ' · Estorno' : '');
    const Row = actionable || cardAction ? 'button' : 'div';
    return <li key={movement.id} data-movement-id={movement.id}><Row className={`finance-transaction finance-transaction--${movement.type}`} {...(actionable || cardAction ? {
      type: 'button' as const, 'aria-label': actionable ? `Opções da movimentação: ${movement.title}` : `Ver cartão: ${movement.title}`, 'aria-haspopup': 'dialog' as const,
      onClick: () => { if (actionable && row) onTransaction?.(row); else if (movement.cardId) onCard?.(movement.cardId, movement.date); },
    } : {})}>
      <span className="finance-transaction__icon" aria-hidden="true"><Icon size={18} /></span>
      <div className="finance-transaction__details"><strong>{movement.title}</strong><small>{origin} · {formatDateOnly(movement.date, { day: '2-digit', month: 'short' })}{row ? ` · ${row.scope === 'couple' ? 'Do casal' : 'Só eu'}` : ''}</small>
        {row?.type === 'expense' && row.scope === 'couple' ? <small>{row.payer_user_id ? `${row.payer_user_id === userId ? 'Você' : partnerName} pagou · ${row.payment_method === 'credit_card' ? 'Cartão de crédito' : 'Saldo / débito'}` : 'Pagador não informado'}</small> : null}
      </div><span className="finance-transaction__amount">{formatFinanceResult(movement.type === 'expense' ? -movement.amount : movement.amount)}</span>
    </Row></li>;
  })}</ul>;
}
