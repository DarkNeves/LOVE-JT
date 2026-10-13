import { Check, ChevronLeft, ChevronRight, ListChecks, Plus } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { hasDialogHistory } from '../../components/common/nativeDialogHistory';
import type { FinanceExpenseChecklistItem } from '../../types/domain';
import { HomeSection } from '../home/HomeSection';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { FINANCE_TITLE_MAX_LENGTH, formatBrlAmount, isBrlAmountInput, parseBrlAmount } from './financeEntry';
import { formatFinanceCents } from './financeMonth';
import { checklistTotals } from './FinanceExpenseChecklistStore';
import { useFinanceExpenseChecklist } from './useFinanceExpenseChecklist';
import './financeExpenseChecklist.css';
import { checklistMonthLabel, shiftChecklistMonth } from './financeChecklistMonth';
type Dialog = { kind: 'add' | 'edit' | 'options' | 'delete'; row?: FinanceExpenseChecklistItem } | null;

export function FinanceExpenseChecklistCard({ userId, visible }: { userId: string; visible: boolean }) {
  const data = useFinanceExpenseChecklist(userId, visible);
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : .18 };
  const [dialog, setDialog] = useState<Dialog>(null);
  const nextDialog = useRef<Dialog>(null);
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const requestId = useRef('');
  const dialogStore = useRef(data.store);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (!visible) { nextDialog.current = null; setDialog(null); } }, [visible]);
  const totals = checklistTotals(data.items);
  const largeTotals = formatFinanceCents(totals.total).length > 18;
  const open = (value: NonNullable<Dialog>) => {
    dialogStore.current = data.getStore(value.row?.competence_month ?? data.currentMonth);
    requestId.current = crypto.randomUUID();
    setTitle(value.row?.title ?? ''); setAmount(value.row ? formatBrlAmount(value.row.amount_cents) : '');
    setError(''); setDialog(value);
  };
  const close = () => { if (!submitting.current) { nextDialog.current = null; setDialog(null); } };
  const choose = (kind: 'edit' | 'delete') => {
    if (!dialog?.row || data.busyIds.has(dialog.row.id)) return;
    nextDialog.current = { kind, row: dialog.row }; setDialog(null);
  };
  const afterExit = () => {
    const finish = () => {
      if (!nextDialog.current) return;
      if (hasDialogHistory()) { requestAnimationFrame(finish); return; }
      const next = nextDialog.current; nextDialog.current = null; open(next);
    };
    finish();
  };
  const save = async () => {
    if (submitting.current || !dialog) return;
    const trimmed = title.trim();
    const cents = parseBrlAmount(amount);
    if (Array.from(trimmed).length < 2 || Array.from(trimmed).length > FINANCE_TITLE_MAX_LENGTH) { setError('Informe um título de 2 a 160 caracteres.'); return; }
    if (cents === null) { setError('Informe um valor maior que zero, com até duas casas decimais.'); return; }
    submitting.current = true; setSaving(true); setError('');
    try {
      const fields = { title: trimmed, amount_cents: cents };
      if (dialog.kind === 'edit' && dialog.row) await dialogStore.current.edit(dialog.row.id, fields);
      else await dialogStore.current.create({ id: requestId.current, competence_month: dialogStore.current.month, ...fields });
      if (mounted.current) setDialog(null);
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'Não foi possível salvar. Tente novamente.'); }
    finally { submitting.current = false; if (mounted.current) setSaving(false); }
  };
  const remove = async () => {
    if (!dialog?.row || submitting.current) return;
    submitting.current = true; setSaving(true); setError('');
    try { await dialogStore.current.remove(dialog.row.id); if (mounted.current) setDialog(null); }
    catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'Não foi possível excluir.'); }
    finally { submitting.current = false; if (mounted.current) setSaving(false); }
  };
  if (!visible) return null;
  const addCurrent = () => { if (data.month !== data.currentMonth) { data.setMonth(data.currentMonth); setExpanded(false); } open({ kind: 'add' }); };
  const composer = dialog?.kind === 'add' || dialog?.kind === 'edit';
  const row = dialog?.row;
  return <>
    <HomeSection id="finance-expense-checklist" title="Contas anotadas" icon={ListChecks} naturalHeight
      action={<button type="button" className="icon-button finance-checklist__add" aria-label="Adicionar conta anotada" title={data.month === data.currentMonth ? 'Adicionar conta' : 'Adicionar no mês atual'} onClick={addCurrent}><Plus size={18} /></button>}>
      <div className="finance-checklist">
        <nav className="finance-checklist__month" aria-label="Competência de Contas anotadas">
          <button type="button" className="icon-button" aria-label="Mês anterior das contas anotadas" disabled={data.month === '1000-01-01'} onClick={() => { data.setMonth(shiftChecklistMonth(data.month, -1)); setExpanded(false); }}><ChevronLeft size={18} /></button>
          <span aria-live="polite">{checklistMonthLabel(data.month)}</span>
          <button type="button" className="icon-button" aria-label="Próximo mês das contas anotadas" disabled={data.month === '9999-12-01'} onClick={() => { data.setMonth(shiftChecklistMonth(data.month, 1)); setExpanded(false); }}><ChevronRight size={18} /></button>
        </nav>
        {data.month !== data.currentMonth ? <div className="finance-checklist__history"><span>Adições entram no mês atual.</span><button type="button" onClick={() => { data.setMonth(data.currentMonth); setExpanded(false); }}>Mês atual</button></div> : null}
        {data.loading && !data.ready ? <div className="finance-checklist__skeleton" role="status" aria-label="Carregando contas anotadas"><span /><span /><span /></div> : null}
        {data.error ? <div className="finance-checklist__error" role="alert"><p>{data.error}</p><Button type="button" variant="ghost" disabled={data.loading} onClick={() => void data.store.ensure(true)}>Tentar novamente</Button></div> : null}
        {data.mutationError ? <p className="form-error" role="alert">{data.mutationError}</p> : null}
        {data.ready ? <>
          <div className={`finance-checklist__totals${largeTotals ? ' finance-checklist__totals--large' : ''}`} aria-live="polite" aria-atomic="true">
            {([['Total anotado', totals.total], ['Pago', totals.paid], ['Falta pagar', totals.pending]] as const).map(([label, cents]) => <div key={label}><small>{label}</small><AnimatePresence mode="wait" initial={false}><motion.strong key={cents.toString()} initial={{ opacity: reduced ? 1 : .6, y: reduced ? 0 : 2 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: reduced ? 1 : .6 }} transition={transition}>{formatFinanceCents(cents)}</motion.strong></AnimatePresence></div>)}
          </div>
          {data.items.length ? <>
            <ul className={`finance-checklist__list${expanded ? ' finance-checklist__list--expanded' : ''}`} aria-label="Lista de contas anotadas">
              <AnimatePresence initial={false}>
                {(expanded ? data.items : data.items.slice(0, 6)).map(item => <motion.li key={item.id} data-note-id={item.id} data-status={item.status}
                  layout="position" initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : -3 }} transition={transition}>
                  <button type="button" className="finance-checklist__checkbox" role="checkbox" aria-checked={item.status === 'done'} aria-label={`${item.status === 'done' ? 'Desmarcar' : 'Marcar como paga'}: ${item.title}`}
                    disabled={data.busyIds.has(item.id)} onClick={() => { void data.store.toggle(item.id).catch(() => {}); }}><span aria-hidden="true">{item.status === 'done' ? <Check size={15} /> : null}</span></button>
                  <button type="button" className={`finance-checklist__row${formatFinanceCents(BigInt(item.amount_cents)).length > 18 ? ' finance-checklist__row--large' : ''}`} aria-label={`Opções da conta anotada: ${item.title}`} aria-haspopup="dialog" disabled={data.busyIds.has(item.id)} onClick={() => open({ kind: 'options', row: item })}>
                    <motion.span key={item.title} initial={{ opacity: reduced ? 1 : .75, y: reduced ? 0 : 2 }} animate={{ opacity: 1, y: 0 }} transition={transition}><strong>{item.title}</strong>{item.status === 'done' ? <small>Pago</small> : null}</motion.span><motion.b key={item.amount_cents} initial={{ opacity: reduced ? 1 : .75, y: reduced ? 0 : 2 }} animate={{ opacity: 1, y: 0 }} transition={transition}>{formatFinanceCents(BigInt(item.amount_cents))}</motion.b>
                  </button>
                </motion.li>)}
              </AnimatePresence>
            </ul>
            {data.items.length > 6 ? <button className="finance-checklist__expand" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Mostrar menos' : `Ver todas (${data.items.length})`}</button> : null}
          </> : <div className="finance-checklist__empty"><p>Nenhuma conta anotada neste mês.</p><Button type="button" variant="ghost" onClick={addCurrent}>{data.month === data.currentMonth ? 'Adicionar conta' : 'Adicionar no mês atual'}</Button></div>}
        </> : null}
      </div>
    </HomeSection>
    <FinanceCreditSheet isOpen={composer} title={dialog?.kind === 'edit' ? 'Editar conta anotada' : 'Adicionar conta anotada'} onClose={close} busy={saving} onExitComplete={afterExit} className="finance-checklist-sheet">
      <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <p className="finance-checklist__competence">{checklistMonthLabel(dialogStore.current.month)}</p>
        <label>Título<input name="title" autoComplete="off" value={title} maxLength={320} onChange={event => setTitle(event.target.value)} placeholder="Ex.: Internet" required /></label>
        <label>Valor<span className="finance-checklist__amount-input"><span aria-hidden="true">R$</span><input name="amount" aria-label="Valor" inputMode="decimal" autoComplete="off" value={amount} placeholder="0,00" required onChange={event => { const value = event.target.value.replace('.', ','); if (isBrlAmountInput(value)) setAmount(value); }} /></span></label>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <Button type="submit" fullWidth isLoading={saving}>{dialog?.kind === 'edit' ? 'Salvar' : 'Adicionar'}</Button>
      </form>
    </FinanceCreditSheet>
    <Modal isOpen={dialog?.kind === 'options'} title="Conta anotada" onClose={close} onExitComplete={afterExit} size="sm" motionPreset="fast" footer={<><Button type="button" variant="secondary" onClick={() => choose('edit')}>Editar</Button><Button type="button" variant="danger" onClick={() => choose('delete')}>Excluir</Button></>}>
      {row ? <p className="finance-checklist__dialog-title">{row.title} · {formatFinanceCents(BigInt(row.amount_cents))}</p> : null}
    </Modal>
    <Modal isOpen={dialog?.kind === 'delete'} title="Excluir conta anotada?" onClose={close} onExitComplete={afterExit} size="sm" motionPreset="fast" footer={<><Button type="button" variant="ghost" onClick={close} disabled={saving}>Cancelar</Button><Button type="button" variant="danger" isLoading={saving} onClick={() => void remove()}>Excluir</Button></>}>
      {row ? <p className="finance-checklist__dialog-title">{row.title}</p> : null}<p>A anotação será removida da sua lista.</p>{error ? <p className="form-error" role="alert">{error}</p> : null}
    </Modal>
  </>;
}
