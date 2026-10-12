import { useEffect, useRef, useState } from 'react';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { Button } from '../../components/common/Button';
import { useAppServices } from '../../services/AppServicesProvider';
import type { CreditRecurringRule, CreditFutureMonth } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { FinanceCreditStore } from './FinanceCreditStore';
import { formatFinanceCents } from './financeMonth';
import { FinanceCreditSkeleton } from './FinanceCreditFeedback';

const money = (cents: string | number) => formatFinanceCents(BigInt(cents));
export function FinanceCreditCommitments({ store, cardId, date, onEditRecurring, onToast, onFixedScheduled }: {
  store: FinanceCreditStore; cardId: string; date: string; onEditRecurring: (rule: CreditRecurringRule) => void; onToast: (message: string) => void;
  onFixedScheduled?: (saved: import('../../types/domain').CreditFixedResult) => void;
}) {
  const { finance } = useAppServices();
  const [futureOpen, setFutureOpen] = useState(false), [recurringOpen, setRecurringOpen] = useState(false);
  const [offset, setOffset] = useState(0), [ruleOffset, setRuleOffset] = useState(0);
  const [month, setMonth] = useState<CreditFutureMonth | null>(null), [monthOffset, setMonthOffset] = useState(0);
  const [cancelling, setCancelling] = useState<CreditRecurringRule | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [scheduling, setScheduling] = useState<CreditRecurringRule | null>(null);
  const schedulingRef = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const version = store.cardVersion(cardId);
  const future = store.readFuture(cardId, date, offset), recurring = store.readRecurring(cardId, ruleOffset);
  const currentMonth = future.data?.months.find(row => row.competence_date === month?.competence_date) ?? month;
  const detail = month ? store.readInvoiceMonth(cardId, month.competence_date, monthOffset) : { data: null, error: null };
  useEffect(() => { setOffset(0); setRuleOffset(0); setMonth(null); setCancelling(null); }, [cardId]);
  useEffect(() => { if (futureOpen) void store.ensureFuture(cardId, date, offset); }, [store, cardId, date, offset, futureOpen, version]);
  useEffect(() => { if (recurringOpen) void store.ensureRecurring(cardId, ruleOffset); }, [store, cardId, recurringOpen, ruleOffset, version]);
  useEffect(() => { if (month) void store.ensureInvoiceMonth(cardId, month.competence_date, monthOffset); }, [store, cardId, month, monthOffset, version]);
  const cancel = async () => {
    if (!cancelling || busy) return;
    setBusy(true); setError('');
    try { const rule = await finance.cancelCreditRecurring(cancelling.id); store.acceptRecurring(rule); setCancelling(null); onToast('Recorrência cancelada.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível cancelar.'); }
    finally { setBusy(false); }
  };
  const schedule = async () => {
    if (!scheduling || schedulingRef.current) return;
    schedulingRef.current = true; setBusy(true); setError('');
    try {
      const saved = await finance.scheduleCreditRecurring(scheduling.id);
      if (mounted.current) { store.acceptRecurring(saved.rule); setScheduling(null); onFixedScheduled?.(saved); }
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'Não foi possível vincular o gasto fixo.'); }
    finally { schedulingRef.current = false; if (mounted.current) setBusy(false); }
  };
  return <>
    <details className="finance-credit-commitments" open={futureOpen} onToggle={event => setFutureOpen(event.currentTarget.open)}>
      <summary>Próximas faturas</summary>
      {futureOpen && !future.data && !future.error ? <FinanceCreditSkeleton label="Carregando próximas faturas" /> : null}
      {future.error ? <p className="form-error" role="alert">{future.error}<Button variant="ghost" onClick={() => void store.ensureFuture(cardId, date, offset, true)}>Tentar novamente</Button></p> : null}
      {future.data ? <>
        <p className="finance-credit-hint">Parcelas futuras: {money(future.data.future_installments_cents)}</p>
        {future.data.future_installments_cents === '0' ? <p className="finance-credit-hint">Nenhuma parcela futura.</p> : null}
        <ul>{future.data.months.map(row => <li key={row.competence_date}><button type="button" className="finance-credit-commitment-row"
          onClick={() => { setMonthOffset(0); setMonth(row); }}>
          <span><strong>{formatDateOnly(row.competence_date, { day: undefined, month: 'long', year: 'numeric' })}</strong><small>{row.commitments} {row.commitments === 1 ? 'compromisso confirmado' : 'compromissos confirmados'}</small></span>
          <span><strong>{money(row.confirmed_cents)}</strong>{row.projected_cents !== '0' ? <small>+ {money(row.projected_cents)} previstos</small> : null}</span>
        </button></li>)}</ul>
        <div className="finance-credit-details__actions">{offset > 0 ? <Button variant="ghost" onClick={() => setOffset(value => Math.max(0, value - 3))}>Anteriores</Button> : null}
          {future.data.next_offset != null ? <Button variant="ghost" onClick={() => setOffset(future.data!.next_offset!)}>Ver próximas</Button> : null}</div>
      </> : null}
    </details>
    <details className="finance-credit-commitments" open={recurringOpen} onToggle={event => setRecurringOpen(event.currentTarget.open)}>
      <summary>Recorrentes</summary>
      {recurringOpen && !recurring.data && !recurring.error ? <FinanceCreditSkeleton label="Carregando recorrentes" /> : null}
      {recurring.error ? <p className="form-error" role="alert">{recurring.error}<Button variant="ghost" onClick={() => void store.ensureRecurring(cardId, ruleOffset, true)}>Tentar novamente</Button></p> : null}
      {recurring.data ? <>
        {!recurring.data.rules.length ? <p className="finance-credit-hint">Nenhuma cobrança recorrente.</p> : null}
        <ul>{recurring.data.rules.map(rule => <li key={rule.id} className="finance-credit-recurring-row">
          <button type="button" className="finance-credit-commitment-row" disabled={!rule.is_active} onClick={() => onEditRecurring(rule)}>
            <span><strong>{rule.title}</strong><small>{rule.is_active ? `${money(rule.amount_cents)} · dia ${rule.recurrence_day}` : 'Cancelada · histórico preservado'}
              {rule.is_active && rule.effective_month > date.slice(0,8)+'01' ? ` · alteração a partir de ${formatDateOnly(rule.effective_month, { month: 'short', year: 'numeric' })}` : ''}</small>
              {rule.last_error ? <small className="form-error">{rule.last_error === 'limit' ? 'Não lançada — limite insuficiente' : rule.last_error === 'archived' ? 'Não lançada — cartão arquivado' : 'Não lançada — confira o ciclo e a categoria'}</small> : null}
              {rule.is_active ? <small>{rule.fixed_scope ? 'Gasto fixo · confirmação em Programados' : 'Recorrência automática'}</small> : null}
              {rule.is_active && !rule.fixed_scope && rule.next_month < date.slice(0,8)+'01' && !rule.last_error ? <small>Há competências pendentes. Atualize para continuar.</small> : null}
            </span>
          </button>
          {rule.is_active ? <div className="finance-credit-recurring-actions">
          {!rule.fixed_scope && onFixedScheduled ? <Button variant="secondary" className="button--compact" aria-label={`Acompanhar em Programados: ${rule.title}`}
            onClick={() => { setError(''); setScheduling(rule); }}>Acompanhar em Programados</Button> : null}
          {rule.is_active ? <Button variant="ghost" className="button--compact" onClick={() => { setError(''); setCancelling(rule); }}>Cancelar recorrência</Button> : null}
          </div> : null}
        </li>)}</ul>
        <div className="finance-credit-details__actions"><Button variant="ghost" onClick={() => void store.ensureRecurring(cardId, ruleOffset, true)}>Atualizar recorrentes</Button>
          {ruleOffset > 0 ? <Button variant="ghost" onClick={() => setRuleOffset(value => Math.max(0, value - 50))}>Anteriores</Button> : null}
          {recurring.data.next_offset != null ? <Button variant="ghost" onClick={() => setRuleOffset(recurring.data!.next_offset!)}>Ver mais recorrentes</Button> : null}</div>
      </> : null}
    </details>
    <FinanceCreditSheet isOpen={Boolean(month)} onClose={() => setMonth(null)} onBack={() => setMonth(null)} ariaLabel="Detalhes da próxima fatura" title={(month ? formatDateOnly(month.competence_date, { month: 'long', year: 'numeric' }) : null) ?? 'Próxima fatura'}>
      {detail.error ? <p className="form-error" role="alert">{detail.error}<Button variant="ghost" onClick={() => month && void store.ensureInvoiceMonth(cardId, month.competence_date, monthOffset, true)}>Tentar novamente</Button></p> : null}
      {month && !detail.data && !detail.error ? <FinanceCreditSkeleton label="Carregando compras da próxima fatura" /> : null}
      {detail.data ? <ul>{detail.data.installments.map(row => <li key={row.installment_id} className="finance-credit-commitment-row"><span><strong>{row.title}</strong>
        <small>Parcela {row.installment_number}/{row.installment_count} · {formatDateOnly(row.purchase_date, { day: '2-digit', month: 'short' })}
          {row.refunded && !row.adjustment ? ' · Estornada' : !row.adjustment && row.remaining_cents === '0' ? ' · Liquidada' : ''}</small></span><strong>{money(row.amount_cents)}</strong></li>)}</ul> : null}
      {detail.data && !detail.data.installments.length ? <p className="finance-credit-hint">Nenhuma parcela confirmada neste mês.</p> : null}
      {currentMonth?.projections.length ? <><h3>Recorrentes previstos</h3><ul>{currentMonth.projections.map(row => <li key={`${row.rule_id}:${row.purchase_date}`} className="finance-credit-commitment-row"><span>{row.title}<small>{formatDateOnly(row.purchase_date, { day: '2-digit', month: 'short' })} · ainda não lançado</small></span><strong>{money(row.amount_cents)}</strong></li>)}</ul></> : null}
      <div className="finance-credit-details__actions">{monthOffset > 0 ? <Button variant="ghost" onClick={() => setMonthOffset(value => Math.max(0, value - 50))}>Anteriores</Button> : null}
        {detail.data?.next_offset != null ? <Button variant="ghost" onClick={() => setMonthOffset(detail.data!.next_offset!)}>Ver mais parcelas</Button> : null}</div>
    </FinanceCreditSheet>
    <FinanceCreditSheet isOpen={Boolean(cancelling)} onClose={() => { if (!busy) setCancelling(null); }} title="Cancelar assinatura?" busy={busy}>
      <p>Novas cobranças não serão criadas. O histórico já registrado será mantido.</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="finance-credit-details__actions"><Button variant="ghost" disabled={busy} onClick={() => setCancelling(null)}>Voltar</Button>
        <Button variant="danger" isLoading={busy} onClick={() => void cancel()}>Cancelar recorrência</Button></div>
    </FinanceCreditSheet>
    <FinanceCreditSheet isOpen={Boolean(scheduling)} onClose={() => { if (!schedulingRef.current) setScheduling(null); }} title="Acompanhar como gasto fixo?" busy={busy}>
      <p><strong>{scheduling?.title}</strong></p>
      <p>As compras já lançadas serão mantidas. Nos próximos meses, a cobrança ficará pendente em Programados e será registrada ao confirmar Já foi pago?.</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="finance-credit-details__actions"><Button variant="ghost" disabled={busy} onClick={() => setScheduling(null)}>Voltar</Button>
        <Button isLoading={busy} onClick={() => void schedule()}>Vincular a Programados</Button></div>
    </FinanceCreditSheet>
  </>;
}
