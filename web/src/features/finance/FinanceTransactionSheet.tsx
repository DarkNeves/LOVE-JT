import { ChevronDown, X } from 'lucide-react';
import { type CSSProperties, type FormEvent, useEffect, useId, useRef, useState } from 'react';

import { BottomSheet } from '../../components/common/BottomSheet';
import { Button } from '../../components/common/Button';
import { useAppServices } from '../../services/AppServicesProvider';
import { ApiError } from '../../services/http';
import type { FinanceFixedExpense, FinanceFixedOccurrence, FinanceTransaction, FinanceTransactionScope, FinanceTransactionType } from '../../types/domain';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import {
  compatibleFinanceCategories, createFinanceEntryInput, FINANCE_TITLE_MAX_LENGTH,
  FinanceEntryError, formatBrlAmount, isBrlAmountInput, parseBrlAmount,
} from './financeEntry';
import { FinanceCategorySheet } from './FinanceCategorySheet';
import { useFinanceCategories } from './useFinanceCategories';
import { createFixedExpenseInput } from './financeFixed';

function useSheetViewport(isOpen: boolean) {
  const [style, setStyle] = useState<CSSProperties>();
  useEffect(() => {
    if (!isOpen || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const update = () => setStyle({
      maxHeight: `max(0px, ${viewport.height}px - max(40px, env(safe-area-inset-top)))`,
      marginBottom: Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop),
    });
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [isOpen]);
  return style;
}

function SegmentedControl<T extends string>({ label, value, options, disabled, onChange }: {
  label: string; value: T; options: readonly { id: T; label: string }[];
  disabled: boolean; onChange: (value: T) => void;
}) {
  return (
    <div className="agenda-mode-switch finance-entry-switch" data-value={value}
      role="radiogroup" aria-label={label} data-tab-swipe-ignore onKeyDown={handleRadioGroupKeyDown}>
      <span className="agenda-mode-switch__indicator" aria-hidden="true" />
      {options.map((option) => (
        <button key={option.id} type="button" role="radio" aria-checked={value === option.id}
          tabIndex={value === option.id ? 0 : -1} disabled={disabled} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

const TYPES = [{ id: 'expense', label: 'Saída' }, { id: 'income', label: 'Entrada' }] as const;
const SCOPES = [{ id: 'personal', label: 'Só eu' }, { id: 'couple', label: 'Do casal' }] as const;

export function FinanceTransactionSheet({ isOpen, roomId, userId, onClose, onSaved, onFixedSaved, editingFixed, onFixedEdited, onDeleteFixed, onExitComplete, quickCreateEntry = false, autoFocusAmount = true }: {
  isOpen: boolean; roomId: string; userId: string; onClose: () => void; onSaved: (row: FinanceTransaction) => void;
  onFixedSaved: (row: FinanceFixedOccurrence) => void;
  editingFixed?: FinanceFixedExpense | null; onFixedEdited?: (definition: FinanceFixedExpense) => void;
  onDeleteFixed?: (definition: FinanceFixedExpense) => void; onExitComplete?: () => void; quickCreateEntry?: boolean;
  autoFocusAmount?: boolean;
}) {
  const { finance } = useAppServices();
  const [type, setType] = useState<FinanceTransactionType>('expense');
  const [scope, setScope] = useState<FinanceTransactionScope>('personal');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [isFixed, setIsFixed] = useState(false);
  const [dueDay, setDueDay] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryData = useFinanceCategories(roomId, userId, isOpen);
  const { categories, status: categoriesStatus, error: categoryError } = categoryData;
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<FinanceEntryError['field'] | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const amountRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const dueDayRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const categoryErrorId = useId();
  const categoryLabelId = useId();
  const categoryValueId = useId();
  const sheetStyle = useSheetViewport(isOpen);
  const compatibleCategories = compatibleFinanceCategories(categories, type, scope, roomId);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setType('expense');
    setScope(editingFixed?.scope ?? 'personal');
    setAmount(editingFixed ? formatBrlAmount(editingFixed.amount_cents) : '');
    setTitle(editingFixed?.title ?? '');
    setIsFixed(Boolean(editingFixed));
    setDueDay(String(editingFixed?.due_day ?? new Date().getDate()));
    setCategoryId(editingFixed?.category_id ?? '');
    setCategoryOpen(false);
    setError(null);
    setInvalidField(null);
  }, [isOpen, editingFixed]);

  const requestClose = () => { if (!submittingRef.current) onClose(); };
  const clearError = () => { setError(null); setInvalidField(null); };
  const changeClassification = (nextType: FinanceTransactionType, nextScope: FinanceTransactionScope) => {
    setType(nextType);
    if (nextType === 'income') setIsFixed(false);
    setScope(nextScope);
    if (categoryId && !compatibleFinanceCategories(categories, nextType, nextScope, roomId)
      .some((category) => category.id === categoryId)) setCategoryId('');
    clearError();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || categoriesStatus !== 'ready') return;
    clearError();
    let input;
    let fixedInput;
    try {
      input = createFinanceEntryInput({ type, scope, amount, title, categoryId }, roomId, categories);
      if (isFixed && type === 'expense') fixedInput = createFixedExpenseInput(input, dueDay);
    } catch (reason) {
      if (reason instanceof FinanceEntryError) {
        setError(reason.message);
        setInvalidField(reason.field);
        const control = reason.field === 'amount' ? amountRef.current
          : reason.field === 'title' ? titleRef.current : reason.field === 'due_day' ? dueDayRef.current : categoryRef.current;
        control?.focus();
      }
      return;
    }
    submittingRef.current = true;
    setIsSaving(true);
    try {
      if (fixedInput && editingFixed) {
        const { room_id: _room, start_month: _month, ...update } = fixedInput;
        const saved = await finance.editFixedExpense(editingFixed.id, update);
        if (mountedRef.current) onFixedEdited?.(saved);
      } else if (fixedInput) {
        const saved = await finance.createFixedExpense(fixedInput);
        if (mountedRef.current) onFixedSaved(saved);
      } else {
        const saved = await finance.create(input);
        if (mountedRef.current) onSaved(saved);
      }
    } catch (reason) {
      if (mountedRef.current) setError(reason instanceof ApiError ? reason.message
        : 'Não foi possível salvar. Tente novamente.');
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setIsSaving(false);
    }
  };

  return (
    <>
    <BottomSheet isOpen={isOpen} onClose={requestClose} ariaLabel={editingFixed ? 'Editar gasto fixo' : 'Nova movimentação'}
      className="finance-transaction-sheet" style={sheetStyle} onExitComplete={onExitComplete} motionPreset={quickCreateEntry ? 'finance' : 'default'}>
      <span className="memory-options-sheet__handle" aria-hidden="true" />
      <header className="finance-transaction-sheet__header">
        <h2>{editingFixed ? 'Editar gasto fixo' : 'Nova movimentação'}</h2>
        <button type="button" className="icon-button" onClick={requestClose} disabled={isSaving}
          data-dialog-initial-focus={!autoFocusAmount ? '' : undefined}
          aria-label="Fechar nova movimentação"><X size={18} aria-hidden="true" /></button>
      </header>
      <form className="form-stack finance-entry-form" onSubmit={submit} noValidate aria-busy={isSaving}>
        {!editingFixed ? <SegmentedControl label="Tipo de movimentação" value={type} options={TYPES} disabled={isSaving}
          onChange={(value) => changeClassification(value, scope)} /> : null}
        <label className="field finance-entry-amount">
          <span>Valor</span>
          <span className="finance-entry-amount__input">
            <span aria-hidden="true">R$</span>
            <input ref={amountRef} type="text" inputMode="decimal" lang="pt-BR" placeholder="0,00" value={amount}
              maxLength={32} required disabled={isSaving} autoComplete="off" enterKeyHint="next" aria-label="Valor em reais"
              autoFocus={autoFocusAmount} data-dialog-initial-focus={autoFocusAmount ? '' : undefined}
              aria-invalid={invalidField === 'amount' || undefined} aria-describedby={invalidField === 'amount' ? errorId : undefined}
              onChange={(event) => {
                if (isBrlAmountInput(event.target.value)) { setAmount(event.target.value); clearError(); }
              }}
              onBlur={() => { const cents = parseBrlAmount(amount); if (cents !== null) setAmount(formatBrlAmount(cents)); }} />
          </span>
        </label>
        <label className="field">
          <span>O que foi?</span>
          <input ref={titleRef} type="text" value={title} placeholder="Ex.: Conta de energia"
            maxLength={FINANCE_TITLE_MAX_LENGTH * 2} required disabled={isSaving} enterKeyHint="next"
            aria-invalid={invalidField === 'title' || undefined} aria-describedby={invalidField === 'title' ? errorId : undefined}
            onChange={(event) => { setTitle(event.target.value); clearError(); }} />
        </label>
        <div className="field">
          <span id={categoryLabelId}>Categoria</span>
          <button ref={categoryRef} type="button" className="finance-entry-category-trigger"
            disabled={isSaving || categoriesStatus !== 'ready'} aria-haspopup="dialog" aria-expanded={categoryOpen}
            aria-labelledby={`${categoryLabelId} ${categoryValueId}`} onClick={() => setCategoryOpen(true)}
            aria-busy={categoriesStatus === 'loading'} aria-invalid={invalidField === 'category' || undefined}
            aria-describedby={categoriesStatus === 'error' ? categoryErrorId : invalidField === 'category' ? errorId : undefined}>
            <span id={categoryValueId}>{categoriesStatus === 'loading' ? 'Carregando categorias…'
              : categoriesStatus === 'error' ? 'Categorias indisponíveis'
                : compatibleCategories.find((category) => category.id === categoryId)?.name ?? 'Sem categoria'}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
        </div>
        {categoryError ? (
          <div className="finance-entry-category-error">
            <p className="form-error" id={categoryErrorId} role="alert">{categoryError}</p>
            <Button type="button" variant="ghost" disabled={isSaving} onClick={categoryData.retry}>Tentar novamente</Button>
          </div>
        ) : null}
        <SegmentedControl label="Escopo da movimentação" value={scope} options={SCOPES} disabled={isSaving}
          onChange={(value) => changeClassification(type, value)} />
        {type === 'expense' ? (
          <div className="finance-fixed-fields">
            {!editingFixed ? (
              <div className="finance-fixed-toggle">
                <span id={`${errorId}-fixed`}>Gasto fixo</span>
                <button type="button" className="finance-fixed-switch" role="switch" aria-checked={isFixed}
                  aria-labelledby={`${errorId}-fixed`} disabled={isSaving} data-tab-swipe-ignore
                  onClick={() => { setIsFixed(value => !value); clearError(); }}><span aria-hidden="true" /></button>
              </div>
            ) : null}
            <div className={`finance-fixed-day${isFixed ? ' is-open' : ''}`} aria-hidden={!isFixed} inert={!isFixed}>
              <div className={`finance-fixed-day__content${editingFixed ? ' is-editing' : ''}`}>
                <label className="field">
                  <span>Dia do mês</span>
                  <input ref={dueDayRef} type="text" inputMode="numeric" value={dueDay} maxLength={2}
                    placeholder="Ex.: 5" required={isFixed} disabled={isSaving || !isFixed} aria-label="Dia do vencimento mensal"
                    aria-invalid={invalidField === 'due_day' || undefined} aria-describedby={invalidField === 'due_day' ? errorId : undefined}
                    onChange={event => { if (/^\d{0,2}$/.test(event.target.value)) { setDueDay(event.target.value); clearError(); } }} />
                  <small>{editingFixed ? 'Atualiza os próximos meses e os pendentes. Pagamentos já confirmados são preservados.'
                    : 'Repete todo mês. Dias 29, 30 e 31 usam o último dia quando o mês é mais curto. Só entra nas saídas após confirmar o pagamento.'}</small>
                </label>
              </div>
            </div>
          </div>
        ) : null}
        {error ? <p className="form-error" id={errorId} role="alert">{error}</p> : null}
        <footer className="finance-entry-form__footer">
          <Button type="submit" fullWidth isLoading={isSaving} disabled={categoriesStatus !== 'ready'}>
            {isSaving ? 'Salvando…' : editingFixed ? 'Salvar alterações' : 'Adicionar'}
          </Button>
        </footer>
      </form>
      {editingFixed?.owner_user_id === userId && onDeleteFixed ? <Button type="button" variant="danger" fullWidth
        disabled={isSaving} onClick={() => { if (!submittingRef.current) onDeleteFixed(editingFixed); }}>Excluir gasto fixo</Button> : null}
    </BottomSheet>
    <FinanceCategorySheet isOpen={isOpen && categoryOpen} categories={compatibleCategories} selectedId={categoryId}
      style={sheetStyle} onClose={() => setCategoryOpen(false)} onSelect={(id) => {
        setCategoryId(id);
        clearError();
        setCategoryOpen(false);
      }} />
    </>
  );
}
