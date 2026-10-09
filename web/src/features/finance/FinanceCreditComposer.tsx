import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { Button } from '../../components/common/Button';
import { LOVE_COLOR_PRESETS, LoveColorPicker } from '../../components/common/LoveColorPicker';
import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceCreditCard } from '../../types/domain';
import { CREDIT_ISSUERS, createCreditCardFields, creditDraft, creditTextColor } from './financeCredit';
import { isBrlAmountInput } from './financeEntry';
import { FinancePhysicalCard } from './FinancePhysicalCard';

export function FinanceCreditComposer({ roomId, card, onSaved, onBusy }: {
  roomId: string; card?: FinanceCreditCard; onSaved: (card: FinanceCreditCard) => void; onBusy: (busy: boolean) => void;
}) {
  const { finance } = useAppServices();
  const [draft, setDraft] = useState(() => creditDraft(card));
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const change = (field: keyof typeof draft, value: string) => { setDraft(current => ({ ...current, [field]: value })); setError(''); };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (submitting.current) return;
    let fields;
    try { fields = createCreditCardFields(draft); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Confira os campos.'); return; }
    submitting.current = true; setSaving(true); onBusy(true); setError('');
    try {
      // Brand is not an editable field in this sheet; keep existing history metadata.
      fields.brand = card?.brand ?? null;
      const saved = card ? await finance.editCreditCard(card.id, fields) : await finance.createCreditCard({ ...fields, room_id: roomId });
      if (mounted.current) onSaved(saved);
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'Não foi possível salvar o cartão. Tente novamente.'); }
    finally { submitting.current = false; if (mounted.current) { setSaving(false); onBusy(false); } }
  };
  return <form className="form-stack finance-credit-form" onSubmit={submit} noValidate aria-busy={saving}>
    <div className="finance-credit-form__preview" aria-label="Prévia do cartão">
      <FinancePhysicalCard card={{ name: draft.name, issuer_code: draft.issuer, color_hex: draft.color, last4: draft.last4, brand: card?.brand ?? null }} />
    </div>
    <fieldset disabled={saving} className="finance-credit-fields">
      <legend className="sr-only">Dados do cartão</legend>
      <div className="field"><span>Instituição</span><div className="finance-credit-presets" role="radiogroup" aria-label="Instituição" onKeyDown={handleRadioGroupKeyDown}>
        {!CREDIT_ISSUERS.some(option => option.code === draft.issuer) ? <span className="finance-credit-hint">{draft.issuer}</span> : null}
        {CREDIT_ISSUERS.map((option, index) => <button type="button" key={option.code} role="radio" aria-checked={draft.issuer === option.code}
          tabIndex={draft.issuer === option.code || (index === 0 && !CREDIT_ISSUERS.some(item => item.code === draft.issuer)) ? 0 : -1} onClick={() => { setDraft(current => ({ ...current, issuer: option.code, color: option.color })); setError(''); }}>
          <span style={{ backgroundColor: option.color }} aria-hidden="true" />{option.name}{draft.issuer === option.code ? <Check size={14} aria-hidden="true" /> : null}
        </button>)}
      </div></div>
      <label className="field"><span>Nome do cartão</span><input value={draft.name} maxLength={320} placeholder="Meu Nubank" required
        autoComplete="off" onChange={event => change('name', event.target.value)} /></label>
      <div className="finance-credit-form__row">
        <label className="field"><span>Final do cartão <small>(opcional)</small></span><input value={draft.last4} inputMode="numeric" maxLength={4}
          autoComplete="off" placeholder="1234" onChange={event => { if (/^\d{0,4}$/.test(event.target.value)) change('last4', event.target.value); }} /></label>
        <label className="field"><span>Limite (R$)</span><input value={draft.amount} inputMode="decimal" lang="pt-BR" placeholder="2000,00" maxLength={32}
          required autoComplete="off" onChange={event => { if (isBrlAmountInput(event.target.value)) change('amount', event.target.value); }} /></label>
      </div>
      <div className="finance-credit-form__row">
        <label className="field"><span>Fecha dia</span><input value={draft.closing} inputMode="numeric" placeholder="08" maxLength={2}
          required onChange={event => { if (/^\d{0,2}$/.test(event.target.value)) change('closing', event.target.value); }} /></label>
        <label className="field"><span>Vence dia</span><input value={draft.due} inputMode="numeric" placeholder="15" maxLength={2}
          required onChange={event => { if (/^\d{0,2}$/.test(event.target.value)) change('due', event.target.value); }} /></label>
      </div>
      <div className="field"><span>Cor do cartão</span><div className="finance-credit-colors" role="radiogroup" aria-label="Cor do cartão" onKeyDown={handleRadioGroupKeyDown}>
        {LOVE_COLOR_PRESETS.map((option, index) => <button type="button" key={option.value} role="radio" aria-label={option.label} aria-checked={draft.color === option.value}
          tabIndex={draft.color === option.value || (index === 0 && !LOVE_COLOR_PRESETS.some(item => item.value === draft.color)) ? 0 : -1} onClick={() => change('color', option.value!)}>
          <span style={{ backgroundColor: option.value!, color: creditTextColor(option.value!) }}>{draft.color === option.value ? <Check size={16} aria-hidden="true" /> : null}</span>
        </button>)}
      </div></div>
      <LoveColorPicker label="Cor personalizada" value={draft.color} previewColor={draft.color} options={LOVE_COLOR_PRESETS}
        customColor={draft.color} customSelected={!LOVE_COLOR_PRESETS.some(option => option.value === draft.color)} disabled={saving}
        onSelect={color => { if (color) change('color', color); }} onCustomColorChange={color => change('color', color)} panelPresentation="bottom-sheet" />
    </fieldset>
    {card?.has_history ? <p className="finance-credit-hint">As novas datas valem para novos ciclos. Suas faturas anteriores permanecem iguais.</p> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    <footer className="finance-entry-form__footer"><Button type="submit" isLoading={saving}>{card ? 'Salvar alterações' : 'Adicionar cartão'}</Button></footer>
  </form>;
}
