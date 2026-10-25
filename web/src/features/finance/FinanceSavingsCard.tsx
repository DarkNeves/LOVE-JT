import { ArrowDownLeft, ArrowLeft, ArrowUpRight, PiggyBank, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { BottomSheet } from '../../components/common/BottomSheet';
import { Button } from '../../components/common/Button';
import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceSavingsResult, FinanceSavingsSnapshot, FinanceSavingsMovementType } from '../../types/domain';
import { isBrlAmountInput, parseBrlAmount, formatBrlAmount } from './financeEntry';
import { formatFinanceCents } from './financeMonth';

type Mode = 'overview' | FinanceSavingsMovementType | null;
const HISTORY_DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });

export function FinanceSavingsCard({ roomId, month, snapshot, available, error, onRetry, onSaved }: {
  roomId: string; month: string; snapshot: FinanceSavingsSnapshot | null; available: bigint | undefined;
  error: string | null; onRetry: () => void; onSaved: (result: FinanceSavingsResult) => void;
}) {
  const { finance } = useAppServices();
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState<Mode>(null);
  const lastMode = useRef<Exclude<Mode, null>>('overview');
  if (mode !== null) lastMode.current = mode;
  const displayMode = mode ?? lastMode.current;
  const [amount, setAmount] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [contentHeight, setContentHeight] = useState<number>();
  const contentObserver = useRef<ResizeObserver | null>(null);
  const measureContent = useCallback((element: HTMLDivElement | null) => {
    contentObserver.current?.disconnect();
    contentObserver.current = null;
    if (!element) return;
    const measure = () => setContentHeight(element.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'function') {
      contentObserver.current = new ResizeObserver(measure);
      contentObserver.current.observe(element);
    }
  }, []);
  useEffect(() => () => contentObserver.current?.disconnect(), []);
  const submitting = useRef(false);
  const mounted = useRef(true);
  const attempt = useRef<{ fingerprint: string; requestId: string } | null>(null);
  const errorId = useId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const balance = snapshot ? BigInt(snapshot.balance_cents) : 0n;
  const ready = snapshot !== null && available !== undefined;
  const open = (next: Mode) => { if (!submitting.current) { setMode(next); setAmount(''); setFormError(''); } };
  const close = () => { if (!submitting.current) setMode(null); };
  const isDeposit = displayMode === 'deposit';
  const title = displayMode === 'overview' ? 'Caixinha' : isDeposit ? 'Guardar na Caixinha' : 'Retirar da Caixinha';
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current || !ready || (mode !== 'deposit' && mode !== 'withdrawal')) return;
    const cents = parseBrlAmount(amount);
    if (cents === null) { setFormError('Informe um valor maior que zero, com até duas casas decimais.'); return; }
    const fingerprint = `${roomId}:${month}:${mode}:${cents}`;
    // A retry after a lost response reuses its key, even if the sheet was closed.
    const retry = attempt.current?.fingerprint === fingerprint;
    if (!retry && BigInt(cents) > (isDeposit ? available! : balance)) {
      setFormError(isDeposit ? 'Saldo disponível insuficiente para guardar esse valor.' : 'Você não tem esse valor guardado na Caixinha.'); return;
    }
    const operation = attempt.current = retry ? attempt.current! : { fingerprint, requestId: crypto.randomUUID() };
    submitting.current = true; setSaving(true); setFormError('');
    try {
      const result = await finance.moveSavings({ room_id: roomId, month, type: mode, amount_cents: cents, request_id: operation.requestId });
      if (mounted.current) { onSaved(result); attempt.current = null; setMode('overview'); setAmount(''); }
    } catch (reason) {
      if (mounted.current) setFormError(reason instanceof Error ? reason.message : 'Não foi possível movimentar sua Caixinha. Tente novamente.');
    } finally { submitting.current = false; if (mounted.current) setSaving(false); }
  };
  return <>
    <section className="finance-savings-card" aria-label="Caixinha pessoal">
      <button type="button" className="finance-savings-card__summary" onClick={() => open('overview')} disabled={!snapshot}
        aria-haspopup="dialog" aria-label="Abrir minha Caixinha">
        <span className="finance-savings-card__icon"><PiggyBank size={22} aria-hidden="true" /></span>
        <span><strong>Caixinha</strong><small>{snapshot ? formatFinanceCents(balance) : '—'} guardados</small></span>
      </button>
      <Button type="button" variant="secondary" className="button--compact" disabled={!ready} onClick={() => open('deposit')}>Guardar dinheiro</Button>
      {error ? <p className="form-error" role="alert">{error} <button type="button" onClick={onRetry}>Tentar novamente</button></p> : null}
    </section>
    <BottomSheet isOpen={mode !== null} onClose={close} dismissDisabled={saving} ariaLabel={title} className="finance-savings-sheet">
      <span className="memory-options-sheet__handle" aria-hidden="true" />
      <motion.div initial={false} animate={{ height: contentHeight ?? 'auto' }} style={{ overflow: 'hidden' }}
        transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}>
      <AnimatePresence initial={false} mode="wait">
      <motion.div ref={measureContent} key={displayMode}
        initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: reduceMotion ? 0 : -6, pointerEvents: 'none', transition: { duration: reduceMotion ? 0 : 0.08 } }}
        transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
      >
      <header className="finance-transaction-sheet__header">
        {displayMode !== 'overview' ? <button type="button" className="icon-button" onClick={() => open('overview')} disabled={saving} aria-label="Voltar à Caixinha"><ArrowLeft size={18} /></button> : null}
        <h2>{title}</h2><button type="button" className="icon-button" onClick={close} disabled={saving} aria-label="Fechar Caixinha"><X size={18} /></button>
      </header>
      {displayMode === 'overview' ? <>
        <p className="finance-savings-sheet__balance"><strong>{formatFinanceCents(balance)}</strong><span>guardados</span></p>
        <div className="finance-savings-sheet__actions">
          <Button type="button" icon={<ArrowDownLeft size={17} />} onClick={() => open('deposit')} disabled={!ready}>Guardar</Button>
          <Button type="button" variant="secondary" icon={<ArrowUpRight size={17} />} onClick={() => open('withdrawal')} disabled={!ready || balance === 0n}>Retirar</Button>
        </div>
        <h3>Histórico recente</h3>
        {snapshot?.history.length ? <ul className="finance-savings-history">
          {snapshot.history.map(row => <li key={row.id}>
            <span className={row.type === 'deposit' ? 'is-deposit' : 'is-withdrawal'}>{row.type === 'deposit' ? '+' : '−'} {formatFinanceCents(BigInt(row.amount_cents))}</span>
            <span>{row.type === 'deposit' ? 'Guardado' : 'Retirado'}</span>
            <time dateTime={row.occurred_at}>{HISTORY_DATE.format(new Date(row.occurred_at))}</time>
          </li>)}
        </ul> : <p className="finance-savings-sheet__hint">Seus valores guardados e retirados aparecem aqui.</p>}
      </> : <form className="form-stack finance-entry-form" onSubmit={submit} noValidate aria-busy={saving}>
        <label className="field finance-entry-amount"><span>Valor</span><span className="finance-entry-amount__input">
          <span aria-hidden="true">R$</span><input type="text" inputMode="decimal" lang="pt-BR" placeholder="0,00" value={amount}
            maxLength={32} required disabled={saving} autoComplete="off" enterKeyHint="done" aria-label="Valor em reais"
            data-dialog-initial-focus="" aria-invalid={Boolean(formError)} aria-describedby={formError ? errorId : undefined}
            onChange={event => { if (isBrlAmountInput(event.target.value)) { setAmount(event.target.value); setFormError(''); } }}
            onBlur={() => { const cents = parseBrlAmount(amount); if (cents !== null) setAmount(formatBrlAmount(cents)); }} />
        </span></label>
        <p className="finance-savings-sheet__hint">{isDeposit ? 'Disponível neste mês' : 'Na Caixinha'}: {isDeposit ? available === undefined ? '—' : formatFinanceCents(available) : formatFinanceCents(balance)}</p>
        {formError ? <p id={errorId} className="form-error" role="alert">{formError}</p> : null}
        <Button type="submit" isLoading={saving} disabled={!ready}>{isDeposit ? 'Guardar' : 'Retirar'}</Button>
      </form>}
      </motion.div>
      </AnimatePresence>
      </motion.div>
    </BottomSheet>
  </>;
}
