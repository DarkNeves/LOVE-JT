import { useEffect, useRef, useState } from 'react';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { Button } from '../../components/common/Button';
import type { FinanceCategory, CreditSettlementResult } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { FinanceCreditStore } from './FinanceCreditStore';
import { FinanceCreditSettlements } from './FinanceCreditSettlements';
import { formatFinanceCents } from './financeMonth';
import { FinanceCreditSkeleton, FinanceCreditStatus } from './FinanceCreditFeedback';

export function FinanceCreditInvoiceHistory({ store, cardId, categories, onToast, onCash, onBusy }: {
  store: FinanceCreditStore; cardId: string; categories: FinanceCategory[]; onToast: (message: string) => void;
  onCash: (result: CreditSettlementResult) => void; onBusy: (busy: boolean) => void;
}) {
  const [open, setOpen] = useState(false), [offset, setOffset] = useState(0), [invoiceId, setInvoiceId] = useState(''), [itemOffset, setItemOffset] = useState(0);
  const busy = useRef(false), version = store.cardVersion(cardId);
  const list = store.readInvoices(cardId, offset), detail = invoiceId ? store.readInvoice(cardId, invoiceId, itemOffset) : { data: null, error: null };
  useEffect(() => { if (open) void store.ensureInvoices(cardId, offset); }, [open, offset, cardId, store, version]);
  useEffect(() => { if (invoiceId) void store.ensureInvoice(cardId, invoiceId, itemOffset); }, [invoiceId, itemOffset, cardId, store, version]);
  const close = () => { if (!busy.current) setInvoiceId(''); };
  return <>
    <details className="finance-credit-commitments" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Histórico de faturas</summary>
      {open && !list.data && !list.error ? <FinanceCreditSkeleton label="Carregando histórico" /> : null}
      {list.error ? <p className="form-error" role="alert">{list.error}<Button variant="ghost" onClick={() => void store.ensureInvoices(cardId, offset, true)}>Tentar novamente</Button></p> : null}
      {list.data ? <ul>{list.data.invoices.map(invoice => <li key={invoice.id}><button type="button" className="finance-credit-commitment-row" onClick={() => { setItemOffset(0); setInvoiceId(invoice.id); }}>
        <span><strong>{formatDateOnly(invoice.closes_on, { day: undefined, month: 'long', year: 'numeric' })}</strong><small>Fecha {formatDateOnly(invoice.closes_on, { day: '2-digit', month: '2-digit' })} · vence {formatDateOnly(invoice.due_on, { day: '2-digit', month: '2-digit' })}</small></span>
        <span><strong>{formatFinanceCents(BigInt(invoice.due_cents))}</strong><FinanceCreditStatus status={invoice.status} /></span>
      </button></li>)}</ul> : null}
      {list.data && !list.data.invoices.length ? <p className="finance-credit-hint">Nenhuma fatura anterior.</p> : null}
      <div className="finance-credit-details__actions">{offset > 0 ? <Button variant="ghost" onClick={() => setOffset(value => Math.max(0, value - 6))}>Mais recentes</Button> : null}
        {list.data?.next_offset != null ? <Button variant="ghost" onClick={() => setOffset(list.data!.next_offset!)}>Faturas anteriores</Button> : null}</div>
    </details>
    <FinanceCreditSheet isOpen={Boolean(invoiceId)} onClose={close} onBack={close} ariaLabel="Detalhes da fatura" title="Fatura" busy={busy.current}>
      {detail.error ? <p className="form-error" role="alert">{detail.error}<Button variant="ghost" onClick={() => void store.ensureInvoice(cardId, invoiceId, itemOffset, true)}>Tentar novamente</Button></p> : null}
      {detail.data ? <><h3>{formatDateOnly(detail.data.invoice.closes_on, { day: undefined, month: 'long', year: 'numeric' })}</h3>
        <strong className="finance-credit-details__amount">{formatFinanceCents(BigInt(detail.data.invoice.due_cents))}</strong>
        <p className="finance-credit-hint">Fecha {formatDateOnly(detail.data.invoice.closes_on, { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>
        <dl className="finance-credit-settlement-values"><div><dt>Valor original</dt><dd>{formatFinanceCents(BigInt(detail.data.invoice.original_cents))}</dd></div>
          <div><dt>Valor pago</dt><dd>{formatFinanceCents(BigInt(detail.data.breakdown.paid_cents))}</dd></div>
          {detail.data.breakdown.credit_cents !== '0' ? <div><dt>Créditos aplicados</dt><dd>{formatFinanceCents(BigInt(detail.data.breakdown.credit_cents))}</dd></div> : null}
          {detail.data.breakdown.refunded_cents !== '0' ? <div><dt>Estornos</dt><dd>{formatFinanceCents(BigInt(detail.data.breakdown.refunded_cents))}</dd></div> : null}
          <div><dt>Restante</dt><dd>{formatFinanceCents(BigInt(detail.data.invoice.due_cents))}</dd></div></dl>
        <FinanceCreditSettlements key={`${invoiceId}:${itemOffset}`} store={store} cardId={cardId} invoice={detail.data.invoice} purchases={detail.data.purchases}
          availableCash={detail.data.available_cash_cents} categories={categories} onToast={onToast} onCash={onCash} onBusy={value => { busy.current = value; onBusy(value); }} />
        <div className="finance-credit-details__actions">{itemOffset > 0 ? <Button variant="ghost" onClick={() => setItemOffset(value => Math.max(0, value - 50))}>Anteriores</Button> : null}
          {detail.data.next_offset != null ? <Button variant="ghost" onClick={() => setItemOffset(detail.data!.next_offset!)}>Ver mais compras</Button> : null}</div>
      </> : invoiceId && !detail.error ? <FinanceCreditSkeleton kind="detail" label="Carregando fatura" /> : null}
    </FinanceCreditSheet>
  </>;
}
