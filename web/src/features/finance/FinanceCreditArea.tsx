import { Archive, CreditCard, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/common/Button';
import { ErrorState } from '../../components/common/PageStatus';
import { useAppServices } from '../../services/AppServicesProvider';
import type { CreditRecurringRule, FinanceCreditCard } from '../../types/domain';
import { dateKeyInTimeZone, formatDateOnly } from '../../utils/date';
import { FinanceCreditStore } from './FinanceCreditStore';
import { FinanceCreditComposer } from './FinanceCreditComposer';
import { FinanceCreditDeck } from './FinanceCreditDeck';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { FinanceCreditCardPicker } from './FinanceCreditPickers';
import { creditUtilization, creditIssuer, maskedCreditNumber } from './financeCredit';
import { formatFinanceCents } from './financeMonth';
import { useFinanceCategories } from './useFinanceCategories';
import { FinanceCreditSettlements } from './FinanceCreditSettlements';
import { FinanceCreditInvoiceHistory } from './FinanceCreditInvoiceHistory';
import { FinanceCreditCommitments } from './FinanceCreditCommitments';
import { FinanceCreditSkeleton, FinanceCreditStatus } from './FinanceCreditFeedback';

const today = () => dateKeyInTimeZone(new Date().toISOString(), 'America/Manaus');
type Mode = 'overview' | 'create' | 'edit' | 'menu' | 'archive' | 'delete';
export default function FinanceCreditArea({ isOpen, onClose, selectedId, onSelect: setSelectedId, store, onToast, onAddPurchase, onEditRecurring, onCash, onFixedScheduled, onShowMonth, initialDetailId = '', initialDate, detailsOnly = false }: {
  isOpen: boolean; onClose: () => void; store: FinanceCreditStore; onToast: (message: string) => void;
  selectedId: string; onSelect: (id: string) => void;
  onAddPurchase: (cardId: string) => void; onEditRecurring: (rule: CreditRecurringRule) => void;
  onCash: (result: import('../../types/domain').CreditSettlementResult) => void;
  onFixedScheduled?: (saved: import('../../types/domain').CreditFixedResult) => void;
  onShowMonth?: (month: string) => void;
  initialDetailId?: string; initialDate?: string;
  detailsOnly?: boolean;
}) {
  const { finance } = useAppServices();
  const [mode, setMode] = useState<Mode>('overview');
  const [detailId, setDetailId] = useState(''), [choosing, setChoosing] = useState(false), [purchasesOpen, setPurchasesOpen] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [date, setDate] = useState(today);
  const busyRef = useRef(false), mounted = useRef(true);
  const { cards, archivedCards, ready, cardsError } = store.read();
  const front = cards.find(card => card.id === selectedId) ?? cards[0];
  const selected = [...cards, ...archivedCards].find(card => card.id === detailId);
  const detail = selected ? store.readDetail(selected.id, date) : { data: null, error: null };
  const categoryData = useFinanceCategories(store.roomId, store.userId, isOpen && Boolean(detailId));
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!isOpen) return;
    setMode('overview'); setError(''); setDetailId(initialDetailId); setPurchasesOpen(Boolean(initialDetailId)); setChoosing(false); setDate(initialDate ?? today());
    void store.ensureCards();
    const refresh = () => { if (document.visibilityState === 'visible') { setDate(initialDate ?? today()); void store.ensureCards(); } };
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [isOpen, store, initialDetailId, initialDate]);
  useEffect(() => { if (isOpen && selected) void store.ensureDetail(selected.id, date); }, [isOpen, selected?.id, selected?.updated_at, date, store]);
  const setSaving = (value: boolean) => { busyRef.current = value; setBusy(value); };
  const close = () => { if (!busyRef.current) onClose(); };
  const closeLayer = () => { if (!busyRef.current) { setMode('overview'); setError(''); } };
  const closeDetail = () => { if (!busyRef.current) { if (detailsOnly) onClose(); else setDetailId(''); } };
  const openDetail = (id: string) => { setDetailId(id); setPurchasesOpen(false); };
  const finishSave = (card: FinanceCreditCard) => {
    const editing = mode === 'edit';
    setSaving(false); store.acceptSaved(card);
    if (card.is_active) setSelectedId(card.id);
    setMode('overview'); onToast(editing ? 'Cartão atualizado' : 'Cartão adicionado');
  };
  const confirm = async () => {
    if (!selected || busyRef.current || (mode !== 'archive' && mode !== 'delete')) return;
    setSaving(true); setError('');
    try {
      if (mode === 'archive') {
        const archived = await finance.archiveCreditCard(selected.id);
        if (!mounted.current) return; store.acceptSaved(archived);
      } else { await finance.removeCreditCard(selected.id); if (!mounted.current) return; store.acceptDeleted(selected.id); }
      onToast(mode === 'archive' ? 'Cartão arquivado' : 'Cartão excluído');
      if (front?.id === selected.id) setSelectedId('');
      setDetailId(''); setMode('overview');
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'Não foi possível concluir. Tente novamente.'); }
    finally { if (mounted.current) setSaving(false); }
  };
  const limit = detail.data?.card.limit ?? selected?.limit;
  const percent = limit ? creditUtilization(limit.used_limit_cents, limit.credit_limit_cents) : 0;
  const formTitle = mode === 'edit' ? 'Editar cartão' : 'Adicionar cartão';
  const analyticMonths = detail.data?.analytic_months ?? (detail.data && selected?.issuer_code !== 'nubank' ? [`${detail.data.cycle.closes_on.slice(0, 7)}-01`] : []);
  return <>
    <FinanceCreditSheet isOpen={isOpen && !detailsOnly} title="Cartões" onClose={close} closeLabel="Fechar cartões" busy={busy} className="finance-credit-wallet"
      action={<button type="button" className="icon-button finance-credit-add" aria-label="Adicionar novo cartão" disabled={busy} onClick={() => setMode('create')}><Plus size={21} /></button>}>
      {cardsError ? <ErrorState compact title="Cartões indisponíveis" message={cardsError} onRetry={() => void store.ensureCards(true)} /> : null}
      {!ready && !cardsError ? <FinanceCreditSkeleton kind="card" label="Carregando seus cartões" /> : null}
      {ready && !cards.length ? <div className="finance-credit-wallet__empty"><span><CreditCard size={28} aria-hidden="true" /></span>
        <h3>{archivedCards.length ? 'Nenhum cartão ativo' : 'Nenhum cartão cadastrado'}</h3>
        <p>Adicione seu primeiro cartão para acompanhar faturas e limites.</p>
        <Button type="button" className="button--compact" onClick={() => setMode('create')}>Adicionar cartão</Button></div> : null}
      {front ? <FinanceCreditDeck cards={cards} selectedId={front.id} onSelect={setSelectedId} onOpen={openDetail} onChoose={() => setChoosing(true)} /> : null}
      {archivedCards.length ? <details className="finance-credit-commitments finance-credit-wallet__archived"><summary>Cartões arquivados <span>{archivedCards.length}</span></summary>
        <div className="finance-credit-section-content"><ul>{archivedCards.map(card => <li key={card.id}>
          <button className="finance-credit-commitment-row" type="button" onClick={() => openDetail(card.id)}><span>{card.name}<small>Consultar faturas e histórico</small></span><span>Arquivado</span></button>
        </li>)}</ul></div></details> : null}
    </FinanceCreditSheet>

    <FinanceCreditSheet isOpen={isOpen && Boolean(selected)} title={selected?.name ?? 'Cartão'} ariaLabel="Detalhes do cartão" onClose={closeDetail}
      onBack={detailsOnly ? undefined : closeDetail} backLabel="Voltar à carteira" closeLabel="Fechar detalhes do cartão" busy={busy} roomy
      action={<button type="button" className="icon-button" aria-label={`Opções do cartão: ${selected?.name ?? ''}`} disabled={busy} onClick={() => setMode('menu')}><MoreHorizontal size={20} /></button>}>
      {selected ? <section className="finance-credit-details" aria-label={`Detalhes de ${selected.name}`}>
        <p className="finance-credit-details__identity">{creditIssuer(selected.issuer_code).name} · {maskedCreditNumber(selected.last4)}{!selected.is_active ? ' · Arquivado' : ''}</p>
        <div className="finance-credit-invoice-heading"><span>Fatura atual</span>{detail.data ? <FinanceCreditStatus status={detail.data.invoice?.status ?? 'open'} /> : null}</div>
        <strong className="finance-credit-details__amount">{detail.data ? formatFinanceCents(BigInt(detail.data.current_invoice_cents)) : '—'}</strong>
        {!detail.data && !detail.error ? <FinanceCreditSkeleton kind="detail" label="Carregando fatura e compras" /> : null}
        {detail.error ? <ErrorState compact title="Fatura indisponível" message={detail.error} onRetry={() => void store.ensureDetail(selected.id,date,true)} /> : null}
        {detail.data?.current_invoice_cents === '0' && detail.data.purchases.length ? <p className="finance-credit-hint">Saldo desta fatura zerado.</p> : null}
        <div className="finance-credit-primary-actions"><Button type="button" variant="secondary" className="button--compact" icon={<Plus size={17} />} disabled={!selected.is_active}
          onClick={() => onAddPurchase(selected.id)}>Adicionar compra</Button>
          {detail.data ? <FinanceCreditSettlements mode="actions" store={store} cardId={selected.id} invoice={detail.data.invoice} purchases={[]}
            availableCash={detail.data.available_cash_cents} onToast={onToast} onCash={onCash} onBusy={setSaving} /> : null}</div>
        <dl className="finance-credit-limits"><div><dt>Limite usado</dt><dd>{limit ? formatFinanceCents(BigInt(limit.used_limit_cents)) : '—'}</dd></div>
          <div><dt>Limite disponível</dt><dd>{limit ? formatFinanceCents(BigInt(limit.available_limit_cents)) : '—'}</dd></div></dl>
        <div className="finance-credit-utilization" role="progressbar" aria-label="Limite utilizado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>
        <p className="finance-credit-hint">Limite total {limit ? formatFinanceCents(BigInt(limit.credit_limit_cents)) : '—'}</p>
        {detail.data ? <dl className="finance-credit-dates"><div><dt>Fechamento</dt><dd>{formatDateOnly(detail.data.cycle.closes_on, { day: '2-digit', month: 'short', year: undefined })}</dd></div>
          <div><dt>Vencimento</dt><dd>{formatDateOnly(detail.data.cycle.due_on, { day: '2-digit', month: 'short', year: undefined })}</dd></div></dl> : null}
        {detail.data ? <div className="finance-credit-month-context">
          <p className="finance-credit-hint">{selected.issuer_code === 'nubank'
            ? 'No Nubank, a despesa entra no mês da compra. As parcelas seguintes entram nos meses seguintes.'
            : `As despesas desta fatura entram no resumo de ${formatDateOnly(`${detail.data.cycle.closes_on.slice(0, 7)}-01`, { day: undefined, month: 'long', year: 'numeric' })}.`} Limite usado considera todas as faturas em aberto.</p>
          {selected.issuer_code === 'nubank' && analyticMonths.length ? <p className="finance-credit-hint">Nesta fatura: {analyticMonths.map(month => formatDateOnly(month, { day: undefined, month: 'long', year: 'numeric' })).join(', ')}.</p> : null}
          {onShowMonth ? analyticMonths.map(month => <Button key={month} variant="ghost" className="button--compact" disabled={busy}
            onClick={() => onShowMonth(month)}>{analyticMonths.length === 1 ? 'Ver este mês em Finanças' : `Ver ${formatDateOnly(month, { day: undefined, month: 'long', year: 'numeric' })}`}</Button>) : null}
        </div> : null}
        <details className="finance-credit-commitments" open={purchasesOpen} onToggle={event => setPurchasesOpen(event.currentTarget.open)}><summary>Compras</summary>
          <div className="finance-credit-section-content">{detail.data ? <>
            {!detail.data.purchases.length ? <p className="finance-credit-hint">Nenhuma compra nesta fatura.</p> : <FinanceCreditSettlements mode="purchases" store={store} cardId={selected.id} invoice={detail.data.invoice} purchases={detail.data.purchases}
              availableCash={detail.data.available_cash_cents} categories={categoryData.categories} onToast={onToast} onCash={onCash} onBusy={setSaving} />}
            {detail.data.next_offset != null ? <Button variant="ghost" onClick={() => void store.loadMoreDetail(selected.id,date)}>Ver mais compras</Button> : null}
          </> : !detail.error ? <FinanceCreditSkeleton label="Carregando compras" /> : null}</div>
        </details>
        {isOpen && detailId ? <><FinanceCreditCommitments key={`commitments:${selected.id}`} store={store} cardId={selected.id} date={date} onToast={onToast} onEditRecurring={onEditRecurring} onFixedScheduled={onFixedScheduled} />
          <FinanceCreditInvoiceHistory key={`history:${selected.id}`} store={store} cardId={selected.id} categories={categoryData.categories} onToast={onToast} onCash={onCash} onBusy={setSaving} /></> : null}
      </section> : null}
    </FinanceCreditSheet>

    <FinanceCreditSheet isOpen={isOpen && mode !== 'overview'} title={mode === 'menu' ? 'Opções do cartão' : mode === 'archive' ? 'Arquivar cartão?' : mode === 'delete' ? 'Excluir cartão?' : formTitle}
      onClose={closeLayer} busy={busy} onBack={mode === 'create' || mode === 'edit' ? closeLayer : undefined}
      backLabel="Voltar aos cartões" closeLabel={mode === 'create' || mode === 'edit' ? 'Fechar cadastro de cartão' : 'Fechar'}>
      {mode === 'menu' ? <div className="finance-credit-menu"><button type="button" onClick={() => setMode('edit')}><Pencil size={19} />Editar cartão</button>
        {selected?.is_active ? <button type="button" onClick={() => { setError(''); setMode('archive'); }}><Archive size={19} />Arquivar cartão</button> : null}
        {selected && !selected.has_history ? <button type="button" className="is-danger" onClick={() => { setError(''); setMode('delete'); }}><Trash2 size={19} />Excluir cartão</button> : null}</div> : null}
      {mode === 'create' || mode === 'edit' ? <FinanceCreditComposer key={mode + ':' + (mode === 'edit' ? selected?.id : 'new')} roomId={store.roomId} card={mode === 'edit' ? selected : undefined} onSaved={finishSave} onBusy={setSaving} /> : null}
      {mode === 'archive' || mode === 'delete' ? <div className="finance-credit-confirm"><p><strong>{selected?.name}</strong></p>
        <p>{mode === 'archive' ? 'Ele deixará de aparecer entre seus cartões ativos, mas o histórico será preservado.' : 'Este cartão sem histórico será excluído.'}</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div><Button variant="ghost" disabled={busy} onClick={closeLayer}>Cancelar</Button><Button variant={mode === 'delete' ? 'danger' : 'primary'} isLoading={busy} onClick={() => void confirm()}>{mode === 'archive' ? 'Arquivar' : 'Excluir'}</Button></div>
      </div> : null}
    </FinanceCreditSheet>
    <FinanceCreditCardPicker isOpen={isOpen && choosing} cards={cards} selectedId={front?.id ?? ''} onClose={() => setChoosing(false)}
      onSelect={id => { setSelectedId(id); setChoosing(false); }} />
  </>;
}
