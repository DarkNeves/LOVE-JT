import { ChevronDown, X } from 'lucide-react';
import { lazy, Suspense, type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { BottomSheet } from '../../components/common/BottomSheet';
import { Button } from '../../components/common/Button';
import { useAppServices } from '../../services/AppServicesProvider';
import { ApiError } from '../../services/http';
import type { CreateFinanceTransactionInput, FinanceFixedExpense, FinanceFixedOccurrence, FinanceTransaction, FinanceTransactionScope, FinanceTransactionType, FinancePaymentMethod, CreditPurchaseResult, CreditRecurringRule } from '../../types/domain';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import {
  compatibleFinanceCategories, createFinanceEntryInput, FINANCE_TITLE_MAX_LENGTH,
  FinanceEntryError, formatBrlAmount, isBrlAmountInput, parseBrlAmount, withFinancePayer,
} from './financeEntry';
import { FinanceCategorySheet } from './FinanceCategorySheet';
import { useFinanceCategories } from './useFinanceCategories';
import { createFixedExpenseInput } from './financeFixed';
import { FinanceCreditStore } from './FinanceCreditStore';
import { createCreditPurchaseFields, CreditPurchaseAttempt, creditInstallmentPreview } from './financeCreditPurchase';
import { dateKeyInTimeZone } from '../../utils/date';
import { formatFinanceCents } from './financeMonth';
import { FinanceCreditCardPicker, FinanceCreditInstallmentPicker } from './FinanceCreditPickers';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import { FinanceConditionalFields } from './FinanceConditionalFields';
import { FinanceDateField } from './FinanceDateField';
import './financeCredit.css';
import './financeInteraction.css';
import { useFinanceTransactionViewport } from './financeSheetViewport';

const FinanceCreditComposer = lazy(() => import('./FinanceCreditComposer').then(module => ({ default: module.FinanceCreditComposer })));


function SegmentedControl<T extends string>({ label, value, options, disabled, onChange }: {
  label: string; value: T; options: readonly { id: T; label: string; disabled?: boolean }[];
  disabled: boolean; onChange: (value: T) => void;
}) {
  return (
    <div className="agenda-mode-switch finance-entry-switch" data-value={value}
      role="radiogroup" aria-label={label} data-tab-swipe-ignore onKeyDown={handleRadioGroupKeyDown}>
      <span className="agenda-mode-switch__indicator" aria-hidden="true" style={{ visibility: options.some(option => option.id === value) ? undefined : 'hidden',
        transform: `translateX(${Math.max(0, options.findIndex(option => option.id === value)) * 100}%)` }} />
      {options.map((option) => (
        <button key={option.id} type="button" role="radio" aria-checked={value === option.id}
          tabIndex={value === option.id || (!options.some(item => item.id === value) && option === options[0]) ? 0 : -1} disabled={disabled || option.disabled} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

const TYPES = [{ id: 'expense', label: 'Saída' }, { id: 'income', label: 'Entrada' }] as const;
const SCOPES = [{ id: 'personal', label: 'Só eu' }, { id: 'couple', label: 'Do casal' }] as const;
const PAYMENTS = [{ id: 'cash', label: 'Saldo' }, { id: 'credit_card', label: 'Cartão de crédito' }] as const;
const QUICK_PAYMENTS = [{ id: 'cash', label: 'Débito' }, { id: 'credit_card', label: 'Crédito' }] as const;
const SHARED_PAYMENTS = [{ id: 'cash', label: 'Saldo / débito' }, { id: 'credit_card', label: 'Cartão de crédito' }] as const;

function inputToUpdate({ room_id: _roomId, ...update }: CreateFinanceTransactionInput) { return update; }

export function FinanceTransactionSheet({ isOpen, roomId, userId, onClose, onSaved, onFixedSaved, editingFixed, onFixedEdited, onDeleteFixed, onExitComplete, autoFocusAmount = false,
  allowCredit = false, creditStore, initialPaymentMethod = 'cash', initialCardId = '', onCreditSaved, onIntegratedCreditSaved, editingRecurring, onRecurringEdited, partnerId = '', editingTransaction, quickCreateEntry = false }: {
  isOpen: boolean; roomId: string; userId: string; onClose: () => void; onSaved: (row: FinanceTransaction) => void;
  onFixedSaved: (row: FinanceFixedOccurrence) => void;
  editingFixed?: FinanceFixedExpense | null; onFixedEdited?: (definition: FinanceFixedExpense) => void;
  onDeleteFixed?: (definition: FinanceFixedExpense) => void; onExitComplete?: () => void; quickCreateEntry?: boolean;
  autoFocusAmount?: boolean;
  allowCredit?: boolean; creditStore?: FinanceCreditStore; initialPaymentMethod?: FinancePaymentMethod; initialCardId?: string;
  onCreditSaved?: (result: CreditPurchaseResult) => void;
  onIntegratedCreditSaved?: (saved: import('../../types/domain').SharedCreditPurchaseResult | import('../../types/domain').CreditFixedResult) => void;
  editingRecurring?: CreditRecurringRule | null; onRecurringEdited?: (rule: CreditRecurringRule) => void;
  partnerId?: string; editingTransaction?: FinanceTransaction | null;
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
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('cash');
  const [payerId, setPayerId] = useState('');
  const payerRef = useRef<HTMLDivElement>(null);
  const [cardId, setCardId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => dateKeyInTimeZone(new Date().toISOString(), 'America/Manaus'));
  const [installmentCount, setInstallmentCount] = useState(1), [recurring, setRecurring] = useState(false), [recurrenceDay, setRecurrenceDay] = useState('');
  const preview = creditInstallmentPreview(parseBrlAmount(amount) ?? 0, installmentCount);
  const [addingCard, setAddingCard] = useState(false), [cardBusy, setCardBusy] = useState(false);
  const [cardPickerOpen, setCardPickerOpen] = useState(false), [installmentPickerOpen, setInstallmentPickerOpen] = useState(false);
  const [, renderCredit] = useState(0);
  const attempt = useRef(new CreditPurchaseAttempt());
  const cardRef = useRef<HTMLButtonElement>(null), dateRef = useRef<HTMLButtonElement>(null);
  const [fieldsMotion, setFieldsMotion] = useState(false);
  const sharedContext = type === 'expense' && scope === 'couple' && !editingFixed && !editingRecurring;
  const sharedExpense = sharedContext && (!isFixed || paymentMethod === 'credit_card');
  const ownSharedCredit = sharedContext && payerId === userId && paymentMethod === 'credit_card' && !editingTransaction;
  const creditEligible = Boolean(creditStore && onCreditSaved) && !editingFixed && !editingTransaction && type === 'expense'
    && ((allowCredit && scope === 'personal') || ownSharedCredit || Boolean(editingRecurring));
  const isCredit = creditEligible && paymentMethod === 'credit_card';
  const cardData = creditStore?.read();
  const selectedCard = cardData?.cards.find(card => card.id === cardId);
  const canPrepareCards = Boolean(creditStore && onCreditSaved) && !editingFixed && !editingTransaction && type === 'expense'
    && ((allowCredit && scope === 'personal') || (sharedContext && payerId === userId) || Boolean(editingRecurring));
  useEffect(() => creditStore?.subscribe(() => renderCredit(value => value + 1)), [creditStore]);
  useEffect(() => {
    if (!isOpen || !canPrepareCards) return;
    const refresh = () => { if (document.visibilityState === 'visible') void creditStore?.ensureCards(); };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [creditStore, isOpen, canPrepareCards]);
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
  const formId = useId();
  const { backdropRef, backdropStyle, sheetStyle } = useFinanceTransactionViewport(isOpen);
  const compatibleCategories = useMemo(() => compatibleFinanceCategories(categories, type, scope, roomId), [categories, type, scope, roomId]);
  const closeCategories = useCallback(() => setCategoryOpen(false), []);
  const selectCategory = useCallback((id: string) => {
    setCategoryId(id);
    setError(null);
    setInvalidField(null);
    setCategoryOpen(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setFieldsMotion(false);
    setType(editingTransaction?.type ?? 'expense');
    setScope(editingTransaction?.scope ?? editingFixed?.scope ?? editingRecurring?.fixed_scope ?? 'personal');
    setAmount(editingTransaction ? formatBrlAmount(editingTransaction.amount_cents) : editingFixed ? formatBrlAmount(editingFixed.amount_cents) : editingRecurring ? formatBrlAmount(editingRecurring.amount_cents) : '');
    setTitle(editingTransaction?.title ?? editingFixed?.title ?? editingRecurring?.title ?? '');
    setIsFixed(Boolean(editingFixed || editingRecurring?.fixed_scope));
    setDueDay(String(editingFixed?.due_day ?? editingRecurring?.recurrence_day ?? new Date().getDate()));
    setCategoryId(editingTransaction?.category_id ?? editingFixed?.category_id ?? editingRecurring?.category_id ?? '');
    setCategoryOpen(false);
    setCardPickerOpen(false); setInstallmentPickerOpen(false);
    setError(null);
    setInvalidField(null);
    setPaymentMethod(editingTransaction?.payment_method ?? (editingRecurring ? 'credit_card' : allowCredit && !editingFixed ? initialPaymentMethod : 'cash'));
    setPayerId(editingTransaction?.payer_user_id ?? '');
    setCardId(editingRecurring?.card_id ?? initialCardId); setPurchaseDate(dateKeyInTimeZone(new Date().toISOString(), 'America/Manaus')); setAddingCard(false);
    setInstallmentCount(1); setRecurring(Boolean(editingRecurring)); setRecurrenceDay(String(editingRecurring?.recurrence_day ?? new Date().getDate()));
    attempt.current = new CreditPurchaseAttempt();
  }, [isOpen, editingFixed, editingRecurring, editingTransaction, initialPaymentMethod, initialCardId, allowCredit, userId]);

  useEffect(() => {
    if (isOpen && cardId && !selectedCard && (cardData?.ready || cardData?.cardsError)) {
      // Opening/editing may have queued a new initial ID in the same commit.
      setCardId(current => cardData?.cards.some(card => card.id === current) ? current : '');
      setCardPickerOpen(false);
    }
  }, [isOpen, cardId, selectedCard, cardData?.ready, cardData?.cardsError]);

  const requestClose = () => { if (!submittingRef.current && !cardBusy) onClose(); };
  const clearError = () => { setError(null); setInvalidField(null); };
  const changeClassification = (nextType: FinanceTransactionType, nextScope: FinanceTransactionScope) => {
    setFieldsMotion(true);
    setType(nextType);
    if (nextType !== type || nextScope !== scope) setPaymentMethod('cash');
    if (nextScope !== scope) setRecurring(false);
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
    let creditInput;
    try {
      input = createFinanceEntryInput({ type, scope, amount, title, categoryId }, roomId, categories);
      if (sharedExpense || editingTransaction) {
        input = withFinancePayer(input, payerId, paymentMethod, userId, partnerId, Boolean(editingTransaction && !editingTransaction.payer_user_id));
      }
      if (editingTransaction) input = { ...input, occurred_at: editingTransaction.occurred_at, notes: editingTransaction.notes };
      if (isCredit) {
        if (isFixed && (!/^\d{1,2}$/.test(dueDay) || Number(dueDay) < 1 || Number(dueDay) > 31)) throw new FinanceEntryError('due_day', 'Informe um dia do mês de 1 a 31.');
        if (recurring && (!/^\d{1,2}$/.test(recurrenceDay) || Number(recurrenceDay) < 1 || Number(recurrenceDay) > 31)) throw new FinanceEntryError('date', 'Informe um dia da recorrência de 1 a 31.');
        creditInput = attempt.current.input(createCreditPurchaseFields({ type, scope: 'personal', amount, title, categoryId, cardId, purchaseDate, installmentCount: recurring || isFixed ? 1 : installmentCount }, roomId, userId, categories, cardData?.cards ?? []));
      }
      else if (isFixed && type === 'expense') fixedInput = createFixedExpenseInput(input, dueDay);
    } catch (reason) {
      if (reason instanceof FinanceEntryError) {
        setError(reason.message);
        setInvalidField(reason.field);
        const control = reason.field === 'payer' ? payerRef.current?.querySelector<HTMLButtonElement>('button') : reason.field === 'amount' ? amountRef.current
          : reason.field === 'title' ? titleRef.current : reason.field === 'due_day' ? dueDayRef.current
            : reason.field === 'card' ? cardRef.current : reason.field === 'date' ? dateRef.current : categoryRef.current;
        control?.focus();
      }
      return;
    }
    submittingRef.current = true;
    setIsSaving(true);
    try {
      if (creditInput) {
        const fields = { title: creditInput.title, category_id: creditInput.category_id, amount_cents: creditInput.total_amount_cents, recurrence_day: Number(isFixed ? dueDay : recurrenceDay) };
        if (editingRecurring) {
          const rule = await finance.editCreditRecurring(editingRecurring.id, fields);
          if (mountedRef.current) onRecurringEdited?.(rule);
        } else if (isFixed) {
          const saved = await finance.createCreditFixed(attempt.current.input({ ...fields, room_id: roomId, scope, card_id: cardId, starts_on: purchaseDate }));
          if (mountedRef.current) { creditStore?.acceptRecurring(saved.rule); onIntegratedCreditSaved?.(saved); }
        } else if (ownSharedCredit) {
          const saved = await finance.createSharedCreditPurchase(attempt.current.input({ ...creditInput, room_id: roomId, payer_user_id: userId }));
          if (mountedRef.current) onIntegratedCreditSaved?.(saved);
        } else if (recurring) {
          const saved = await finance.createCreditRecurring(attempt.current.input({ ...fields, card_id: cardId, starts_on: purchaseDate }));
          if (mountedRef.current) { creditStore?.acceptRecurring(saved.rule); onCreditSaved?.(saved.result); }
        } else {
          const saved = await finance.createCreditPurchase(creditInput);
          if (mountedRef.current) onCreditSaved?.(saved);
        }
      } else if (fixedInput && editingFixed) {
        const { room_id: _room, start_month: _month, ...update } = fixedInput;
        const saved = await finance.editFixedExpense(editingFixed.id, update);
        if (mountedRef.current) onFixedEdited?.(saved);
      } else if (fixedInput) {
        const saved = await finance.createFixedExpense(fixedInput);
        if (mountedRef.current) onFixedSaved(saved);
      } else {
        const saved = editingTransaction ? await finance.update(editingTransaction.id, inputToUpdate(input)) : await finance.create(input);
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
    <BottomSheet isOpen={isOpen} onClose={requestClose} ariaLabel={editingTransaction ? 'Editar movimentação' : editingRecurring ? 'Editar recorrência' : editingFixed ? 'Editar gasto fixo' : 'Nova movimentação'}
      dismissDisabled={isSaving || cardBusy}
      className={`finance-transaction-sheet${isCredit ? ' finance-transaction-sheet--credit' : ''}`} style={sheetStyle} onExitComplete={onExitComplete} motionPreset={isCredit ? 'credit' : 'finance'}
      backdropClassName="finance-composer-backdrop" backdropRef={backdropRef} backdropStyle={backdropStyle}
      footer={<footer className="finance-entry-form__footer">
        <Button type="submit" form={formId} fullWidth isLoading={isSaving} disabled={categoriesStatus !== 'ready' || (isCredit && !cardData?.ready)}>
          {isSaving ? 'Salvando…' : editingTransaction || editingFixed || editingRecurring ? 'Salvar alterações' : 'Adicionar'}
        </Button>
      </footer>}
      header={<><header className="finance-transaction-sheet__header">
        <h2>{editingTransaction ? 'Editar movimentação' : editingRecurring ? 'Editar recorrência' : editingFixed ? 'Editar gasto fixo' : 'Nova movimentação'}</h2>
        <button type="button" className="icon-button" onClick={requestClose} disabled={isSaving}
          data-dialog-initial-focus={!autoFocusAmount ? '' : undefined}
          aria-label="Fechar nova movimentação"><X size={18} aria-hidden="true" /></button>
      </header>
      {!editingFixed && !editingRecurring && !editingTransaction ? <div className="finance-entry-type"><SegmentedControl label="Tipo de movimentação" value={type} options={TYPES} disabled={isSaving}
        onChange={(value) => changeClassification(value, scope)} /></div> : null}
      </>}>
      <form id={formId} className="form-stack finance-entry-form" onSubmit={submit} noValidate aria-busy={isSaving}>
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
        {!editingRecurring ? <SegmentedControl label="Escopo da movimentação" value={scope} options={SCOPES} disabled={isSaving || Boolean(editingTransaction)}
          onChange={(value) => changeClassification(type, value)} /> : null}
        <FinanceConditionalFields animateChanges={fieldsMotion}
          contentKey={`${type}:${scope}:${isCredit}:${sharedExpense}:${Boolean(payerId)}:${recurring}:${isFixed}`}>
        {sharedExpense ? <div ref={payerRef} className="field finance-shared-payer"><span>Quem pagou?</span>
          <SegmentedControl label="Quem pagou?" value={payerId} options={[{ id: userId, label: 'Eu' }, { id: partnerId || 'missing-partner', label: 'Parceiro(a)', disabled: !partnerId }]}
            disabled={isSaving} onChange={value => { if (value !== 'missing-partner') { setFieldsMotion(true); setPayerId(value); if (value !== userId && paymentMethod === 'credit_card') setIsFixed(false); clearError(); } }} />
          {!partnerId ? <small>Seu parceiro ainda não está disponível para este lançamento.</small> : null}
          {!payerId && editingTransaction ? <small>Pagador não informado neste lançamento. Selecione apenas se souber quem pagou.</small> : null}
          {payerId ? <><span>Forma de pagamento</span><SegmentedControl label="Forma de pagamento" value={paymentMethod} options={SHARED_PAYMENTS}
            disabled={isSaving} onChange={value => { setFieldsMotion(true); setPaymentMethod(value); if (value === 'credit_card' && payerId !== userId) setIsFixed(false); clearError(); }} />
            {paymentMethod === 'credit_card' && !ownSharedCredit ? <small>Indicação neste gasto compartilhado. Não cria compra ou fatura em um cartão privado.</small> : null}</> : null}
        </div> : null}
        {creditEligible && !sharedExpense && !editingRecurring ? <div className="field"><span>Forma de pagamento</span>
          <SegmentedControl label="Forma de pagamento" value={paymentMethod} options={quickCreateEntry ? QUICK_PAYMENTS : PAYMENTS} disabled={isSaving}
            onChange={value => { setFieldsMotion(true); setPaymentMethod(value); clearError(); }} />
          {quickCreateEntry && paymentMethod === 'cash' ? <small>Débito usa o lançamento normal de saldo/conta, sem vínculo com fatura.</small> : null}
        </div> : null}
        {isCredit ? <div className="finance-credit-entry-fields is-open">
          <div className="finance-credit-entry-fields__content">
            {isCredit && cardData?.cardsError ? <p className="form-error" role="alert">{cardData.cardsError}
              <Button type="button" variant="ghost" onClick={() => void creditStore?.ensureCards(true)}>Tentar novamente</Button></p> : null}
            {isCredit && !cardData?.ready && !cardData?.cardsError ? <p role="status">Carregando cartões…</p> : null}
            {isCredit && cardData?.ready && !cardData.cards.length ? <div><p>Nenhum cartão cadastrado.</p>
              <Button type="button" variant="secondary" onClick={() => setAddingCard(true)}>Adicionar cartão</Button></div> : null}
            {isCredit && cardData?.cards.length ? <div className="field"><span>{ownSharedCredit ? 'Qual cartão?' : 'Cartão'}</span>
              <button ref={cardRef} type="button" className="finance-credit-select" aria-label={ownSharedCredit ? 'Qual cartão?' : 'Cartão'} aria-haspopup="dialog" disabled={isSaving || Boolean(editingRecurring)} aria-invalid={invalidField === 'card' || undefined}
                aria-describedby={invalidField === 'card' ? errorId : undefined} onClick={() => setCardPickerOpen(true)}>
                <span>{selectedCard?.name ?? 'Selecione um cartão'}</span><ChevronDown size={18} aria-hidden="true" />
              </button>
              {selectedCard ? <small>Disponível: {formatFinanceCents(BigInt(selectedCard.limit.available_limit_cents))}</small> : null}
            </div> : null}
            {isCredit ? <>{!editingRecurring ? <FinanceDateField inputRef={dateRef} value={purchaseDate} disabled={isSaving}
              label={isFixed ? 'Data de início' : 'Data da compra'}
              invalid={invalidField === 'date'} describedBy={invalidField === 'date' ? errorId : undefined}
              onChange={value => { setPurchaseDate(value); if (!recurring) setRecurrenceDay(String(Number(value.slice(8,10)))); clearError(); }} /> : null}
              {!recurring && !isFixed ? <div className="field"><span>Parcelas</span><button type="button" className="finance-credit-select" aria-label="Parcelas" aria-haspopup="dialog" disabled={isSaving}
                onClick={() => setInstallmentPickerOpen(true)}><span>{installmentCount}x</span><ChevronDown size={18} aria-hidden="true" /></button>
                <small className="finance-credit-installment-preview">{preview.map(row => `${row.count}x de ${formatFinanceCents(row.amount)}`).join(' · ')}</small></div>
                : <p className="finance-credit-hint">{isFixed ? 'A compra mensal em 1x será registrada após confirmar em Programados.' : 'Uma cobrança mensal, em 1x.'}</p>}
              {!isFixed && scope === 'personal' ? <div className="finance-fixed-toggle"><span id={`${errorId}-recurring`}>Recorrente</span>
                <button type="button" role="switch" className="finance-fixed-switch" aria-checked={recurring} aria-labelledby={`${errorId}-recurring`}
                  disabled={isSaving || Boolean(editingRecurring)} onClick={() => { setFieldsMotion(true); setRecurring(value => !value); setInstallmentCount(1); setRecurrenceDay(String(Number(purchaseDate.slice(8,10)))); clearError(); }}><span aria-hidden="true" /></button></div> : null}
              {recurring && !isFixed ? <label className="field"><span>Dia da recorrência</span><input type="text" inputMode="numeric" value={recurrenceDay} maxLength={2}
                disabled={isSaving} aria-label="Dia da recorrência" onChange={event => { if (/^\d{0,2}$/.test(event.target.value)) { setRecurrenceDay(event.target.value); clearError(); } }} />
                <small>{editingRecurring ? 'Alterações valem a partir do próximo mês. O histórico permanece igual.' : 'Dias 29, 30 e 31 usam o último dia em meses mais curtos. A primeira compra será registrada na data escolhida.'}</small></label> : null}
            </> : null}
          </div>
        </div> : null}
        {type === 'expense' && !editingTransaction && (!editingRecurring || isFixed) && (!sharedExpense || paymentMethod !== 'credit_card' || ownSharedCredit) ? (
          <div className="finance-fixed-fields">
            {!editingFixed ? (
              <div className="finance-fixed-toggle">
                <span id={`${errorId}-fixed`}>Gasto fixo</span>
                <button type="button" className="finance-fixed-switch" role="switch" aria-checked={isFixed}
                  aria-labelledby={`${errorId}-fixed`} disabled={isSaving || Boolean(editingRecurring)} data-tab-swipe-ignore
                  onClick={() => { setFieldsMotion(true); setIsFixed(value => !value); setRecurring(false); setInstallmentCount(1); clearError(); }}><span aria-hidden="true" /></button>
              </div>
            ) : null}
            <div className={`finance-fixed-day${isFixed ? ' is-open' : ''}`} aria-hidden={!isFixed} inert={!isFixed}>
              <div className={`finance-fixed-day__content${editingFixed ? ' is-editing' : ''}`}>
                <label className="field">
                  <span>{isCredit ? 'Dia da cobrança' : 'Dia do mês'}</span>
                  <input ref={dueDayRef} type="text" inputMode="numeric" value={dueDay} maxLength={2}
                    placeholder="Ex.: 5" required={isFixed} disabled={isSaving || !isFixed} aria-label={isCredit ? 'Dia da cobrança' : 'Dia do vencimento mensal'}
                    aria-invalid={invalidField === 'due_day' || undefined} aria-describedby={invalidField === 'due_day' ? errorId : undefined}
                    onChange={event => { if (/^\d{0,2}$/.test(event.target.value)) { setDueDay(event.target.value); clearError(); } }} />
                  <small>{editingFixed ? 'Atualiza os próximos meses e os pendentes. Pagamentos já confirmados são preservados.'
                  : isCredit ? 'Fica pendente em Programados. A partir deste dia, Já foi pago? registra a compra no cartão. O pagamento da fatura é separado.'
                    : 'Repete todo mês. Dias 29, 30 e 31 usam o último dia quando o mês é mais curto. Só entra nas saídas após confirmar o pagamento.'}</small>
                </label>
              </div>
            </div>
          </div>
        ) : null}
        </FinanceConditionalFields>
        {error ? <p className="form-error" id={errorId} role="alert">{error}</p> : null}
      </form>
      {editingFixed?.owner_user_id === userId && onDeleteFixed ? <Button type="button" variant="danger" fullWidth
        disabled={isSaving} onClick={() => { if (!submittingRef.current) onDeleteFixed(editingFixed); }}>Excluir gasto fixo</Button> : null}
    </BottomSheet>
    <FinanceCategorySheet isOpen={isOpen && categoryOpen} categories={compatibleCategories} selectedId={categoryId}
      onClose={closeCategories} onSelect={selectCategory} />
    <FinanceCreditCardPicker isOpen={isOpen && isCredit && cardPickerOpen} cards={cardData?.cards ?? []} selectedId={cardId}
      onClose={() => setCardPickerOpen(false)} onSelect={id => { setCardId(id); clearError(); setCardPickerOpen(false); }} />
    <FinanceCreditInstallmentPicker isOpen={isOpen && isCredit && !recurring && installmentPickerOpen} value={installmentCount}
      onClose={() => setInstallmentPickerOpen(false)} onSelect={count => { setInstallmentCount(count); clearError(); setInstallmentPickerOpen(false); }} />
    {addingCard && creditStore ? <FinanceCreditSheet isOpen={isOpen && addingCard} onClose={() => { if (!cardBusy) setAddingCard(false); }}
      title="Adicionar cartão" closeLabel="Fechar cadastro de cartão" busy={cardBusy}>
      <Suspense fallback={<p role="status">Abrindo cadastro…</p>}><FinanceCreditComposer roomId={roomId} onBusy={setCardBusy}
        onSaved={card => { creditStore.acceptSaved(card); setCardId(card.id); setAddingCard(false); clearError(); }} /></Suspense>
    </FinanceCreditSheet> : null}
    </>
  );
}
