import { CreditCard } from 'lucide-react';
import { useRef, useState } from 'react';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { Button } from '../../components/common/Button';
import { useAppServices } from '../../services/AppServicesProvider';
import type { CreditInvoiceBalance, CreditInvoicePurchase, CreditSettlementResult, FinanceCategory } from '../../types/domain';
import { formatDateOnly, dateKeyInTimeZone } from '../../utils/date';
import { FinanceCreditStore } from './FinanceCreditStore';
import { formatFinanceCents, isFinanceReversedOriginal } from './financeMonth';
import { financeCategoryIcon } from './financeCategoryIcons';

const money = (cents: string | number | bigint) => formatFinanceCents(BigInt(cents));
export function FinanceCreditSettlements({ store, cardId, invoice, purchases, availableCash, categories = [], mode = 'all', onToast, onCash, onBusy }: {
  mode?: 'all' | 'actions' | 'purchases';
  cardId?: string;
  store: FinanceCreditStore; invoice?: CreditInvoiceBalance | null; purchases: CreditInvoicePurchase[];
  availableCash?: string; categories?: FinanceCategory[]; onToast: (message: string) => void;
  onCash: (result: CreditSettlementResult) => void; onBusy?: (busy: boolean) => void;
}) {
  const { finance } = useAppServices();
  const [paying, setPaying] = useState(false), [refunding, setRefunding] = useState<CreditInvoicePurchase | null>(null);
  const [confirmRefund, setConfirmRefund] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const attempt = useRef(''), saving = useRef(false);
  const [freshCash, setFreshCash] = useState<string | undefined>();
  const [freshDue, setFreshDue] = useState<string | undefined>(), [checking, setChecking] = useState(false);
  const [retry, setRetry] = useState(false);
  const snapshot = store.read();
  const card = [...snapshot.cards, ...snapshot.archivedCards].find(row => row.id === (cardId ?? invoice?.card_id));
  const due = BigInt((paying ? freshDue : undefined) ?? invoice?.due_cents ?? '0'), cash = BigInt(freshCash ?? availableCash ?? '0');
  const close = () => { if (!saving.current) { setPaying(false); setRefunding(null); setError(''); } };
  const setSaving = (value: boolean) => { saving.current = value; setBusy(value); onBusy?.(value); };
  const openPay = () => {
    const key = crypto.randomUUID(); attempt.current = key; setError(''); setFreshCash(undefined); setFreshDue(undefined); setRetry(false); setPaying(true); setChecking(true);
    if (invoice) void finance.getCreditInvoice(invoice.id).then(data => {
      if (attempt.current === key) { setFreshCash(data.available_cash_cents); setFreshDue(data.invoice.due_cents); }
    }).catch(reason => { if (attempt.current === key) setError(reason instanceof Error ? reason.message : 'Não foi possível conferir o saldo.'); })
      .finally(() => { if (attempt.current === key) setChecking(false); });
  };
  const settle = async () => {
    if (saving.current || (!paying && !refunding) || (paying && (!invoice || (!retry && (due <= 0n || cash < due))))) return;
    setSaving(true); setError('');
    try {
      const result = paying ? await finance.payCreditInvoice(invoice!.id, attempt.current)
        : await finance.refundCreditPurchase(refunding!.id, attempt.current);
      store.acceptSettlement(result); onCash(result);
      setPaying(false); setRefunding(null); onToast(paying ? 'Fatura paga.' : 'Compra estornada.');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Não foi possível concluir. Tente novamente.';
      setError(message); setRetry(!message.includes('Saldo insuficiente'));
      // Keep the same attempt after an ambiguous response; refresh authoritative balance for retry.
      if (invoice) { const data = await finance.getCreditCardDetails(invoice.card_id, dateKeyInTimeZone(new Date().toISOString(), 'America/Manaus')).catch(() => null);
        if (data) setFreshCash(data.available_cash_cents); }
    } finally { setSaving(false); }
  };
  return <>
    {invoice && mode === 'all' ? <p className="finance-credit-hint">{invoice.status === 'open' ? (due === 0n ? 'Aberta · saldo zerado' : 'Aberta') : invoice.status === 'paid' ? 'Paga' : invoice.status === 'overdue' ? 'Vencida' : 'Fechada'}
      {' · '}Vencimento em {formatDateOnly(invoice.due_on, { day: '2-digit', month: 'short' })}</p> : null}
    {mode !== 'purchases' && invoice && due > 0n ? <Button variant="primary" className="button--compact" icon={<CreditCard size={16} />} onClick={openPay}>Pagar fatura</Button> : null}
    {mode !== 'purchases' && card && BigInt(card.credit_balance_cents ?? '0') > 0n ? <p className="finance-credit-hint">Crédito no cartão: {money(card.credit_balance_cents!)} · usado nas próximas cobranças</p> : null}
    {mode !== 'actions' && purchases.length ? <div className="finance-credit-purchases"><h3>Compras</h3><ul className="finance-transactions">{purchases.map(row => {
      const category = categories.find(item => item.id === row.category_id), Icon = financeCategoryIcon(category);
      return <li key={row.installment_id}><button type="button" className={`finance-credit-purchase-row${isFinanceReversedOriginal(row) ? ' finance-movement--reversed' : ''}`} aria-label={`Ver compra: ${row.title}${isFinanceReversedOriginal(row) ? ', Estornada' : ''}`} disabled={row.refunded || !row.total_amount_cents}
        onClick={() => { setError(''); setConfirmRefund(false); attempt.current = crypto.randomUUID(); setRefunding(row); }}>
        <span className="finance-transaction__icon" aria-hidden="true"><Icon size={18} /></span>
        <div className="finance-transaction__details"><strong>{row.title}</strong><small>{category?.name ?? 'Categoria'} · {formatDateOnly(row.purchase_date, { day: '2-digit', month: 'short' })} · {row.installment_count === 1 ? '1x' : `${row.installment_number}/${row.installment_count}`}
          {isFinanceReversedOriginal(row) ? ' · Estornada' : row.adjustment ? ' · Estorno' : row.remaining_cents === '0' ? ' · Liquidada' : ''}</small></div>
        <span className="finance-transaction__amount">{money(row.amount_cents)}</span>
      </button></li>;
    })}</ul></div> : null}
    {mode !== 'actions' && invoice?.payments.length ? <details className="finance-credit-commitments"><summary>Pagamentos ({invoice.payments.length}{invoice.payments.length === 20 ? ' mais recentes' : ''})</summary>
      <ul>{invoice.payments.map(payment => <li className="finance-credit-commitment-row" key={payment.id}><span>Pagamento de fatura<small>{formatDateOnly(dateKeyInTimeZone(payment.paid_at, 'America/Manaus'), { day: '2-digit', month: 'short', year: 'numeric' })}</small></span><strong>{money(payment.amount_cents)}</strong></li>)}</ul></details> : null}
    <FinanceCreditSheet isOpen={paying || Boolean(refunding)} onClose={close} onBack={close} busy={busy} title={paying ? 'Pagar fatura' : 'Estornar compra'}>
      {paying ? <>
        {checking ? <p role="status">Conferindo saldo…</p> : null}
        <dl className="finance-credit-settlement-values"><div><dt>Fatura</dt><dd>{money(due)}</dd></div><div><dt>Saldo disponível</dt><dd>{checking ? '—' : money(cash)}</dd></div>
          <div><dt>{cash < due ? 'Faltam' : 'Após pagamento'}</dt><dd>{money(cash < due ? due - cash : cash - due)}</dd></div></dl>
        <p className="finance-credit-hint">O pagamento reduz seu saldo, mas não será contado novamente nos gastos por categoria.</p>
        {cash < due ? <p className="form-error" role="alert">Saldo insuficiente para pagar esta fatura.</p> : null}
      </> : <><p><strong>{refunding?.title}</strong></p><p>{money(refunding?.total_amount_cents ?? 0)} · {refunding?.installment_count} {refunding?.installment_count === 1 ? 'parcela' : 'parcelas'}</p>
        <p className="finance-credit-hint">O estorno será total. A compra e as parcelas permanecem no histórico. Valores já liquidados viram crédito no cartão, sem entrada de dinheiro.</p>
        {!confirmRefund ? <Button variant="secondary" fullWidth onClick={() => setConfirmRefund(true)}>Estornar compra</Button> : null}</>}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {paying || confirmRefund ? <div className="finance-credit-details__actions"><Button variant="ghost" disabled={busy} onClick={close}>Cancelar</Button>
        <Button variant={paying ? 'primary' : 'danger'} disabled={paying && (checking || (!retry && (cash < due || due <= 0n || freshCash == null)))} isLoading={busy} onClick={() => void settle()}>
          {paying ? retry ? 'Confirmar pagamento' : `Pagar ${money(due)}` : 'Confirmar estorno total'}</Button></div> : null}
    </FinanceCreditSheet>
  </>;
}
