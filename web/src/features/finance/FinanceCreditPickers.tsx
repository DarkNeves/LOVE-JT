import { Check, CreditCard } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FinanceCreditCard } from '../../types/domain';
import { Button } from '../../components/common/Button';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { creditIssuer, creditTextColor } from './financeCredit';
import { formatFinanceCents } from './financeMonth';
import { FinanceCreditSheet } from './FinanceCreditSheet';

export function FinanceCreditCardPicker({ isOpen, cards, selectedId, onSelect, onClose }: {
  isOpen: boolean; cards: FinanceCreditCard[]; selectedId: string; onSelect: (id: string) => void; onClose: () => void;
}) {
  return <FinanceCreditSheet isOpen={isOpen} title="Selecionar cartão" motionPreset="credit-selection" onClose={onClose} closeLabel="Fechar seleção de cartão">
    <div className="finance-credit-picker" role="radiogroup" aria-label="Cartões disponíveis" onKeyDown={handleRadioGroupKeyDown}>
      {cards.map(card => <button key={card.id} type="button" className="finance-credit-picker__card" role="radio" aria-checked={card.id === selectedId} data-card-id={card.id}
        tabIndex={selectedId ? card.id === selectedId ? 0 : -1 : 0} aria-label={`${card.name}, ${creditIssuer(card.issuer_code).name}`}
        onClick={() => onSelect(card.id)}>
        <span className="finance-credit-picker__swatch" style={{ backgroundColor: card.color_hex ?? creditIssuer(card.issuer_code).color, color: creditTextColor(card.color_hex ?? creditIssuer(card.issuer_code).color) }} aria-hidden="true"><CreditCard size={23} /></span>
        <span className="finance-credit-picker__label"><strong>{card.name}</strong><small>{creditIssuer(card.issuer_code).name}</small><small>Disponível {formatFinanceCents(BigInt(card.limit.available_limit_cents))}</small></span>
        {card.id === selectedId ? <Check size={18} aria-hidden="true" /> : null}
      </button>)}
    </div>
  </FinanceCreditSheet>;
}
export function FinanceCreditInstallmentPicker({ isOpen, value, onSelect, onClose }: {
  isOpen: boolean; value: number; onSelect: (count: number) => void; onClose: () => void;
}) {
  const [more, setMore] = useState(false), [custom, setCustom] = useState(''), [error, setError] = useState('');
  useEffect(() => { if (isOpen) { setMore(value > 12); setCustom(value > 12 ? String(value) : ''); setError(''); } }, [isOpen, value]);
  const confirm = () => {
    const count = Number(custom);
    if (!/^\d{1,3}$/.test(custom) || count < 13 || count > 120) { setError('Escolha de 13 a 120 parcelas.'); return; }
    onSelect(count);
  };
  return <FinanceCreditSheet isOpen={isOpen} title="Selecionar parcelas" motionPreset="credit-selection" onClose={onClose} closeLabel="Fechar seleção de parcelas">
    <div className="finance-credit-picker__installments" role="radiogroup" aria-label="Quantidade de parcelas" onKeyDown={handleRadioGroupKeyDown}>
      {Array.from({ length: 12 }, (_, index) => index + 1).map(count => <button type="button" role="radio" key={count} aria-checked={count === value}
        tabIndex={value <= 12 ? count === value ? 0 : -1 : count === 1 ? 0 : -1} onClick={() => onSelect(count)}>{count}x{count === value ? <Check size={14} aria-hidden="true" /> : null}</button>)}
    </div>
    {!more ? <Button variant="ghost" onClick={() => setMore(true)}>Mais parcelas</Button> : <div className="finance-credit-picker__more"><label className="field"><span>Quantidade de parcelas</span>
      <input aria-label="Mais parcelas" inputMode="numeric" maxLength={3} placeholder="De 13 a 120" value={custom} onChange={event => { if (/^\d{0,3}$/.test(event.target.value)) { setCustom(event.target.value); setError(''); } }} onKeyDown={event => { if (event.key === 'Enter') confirm(); }} /></label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}<Button fullWidth onClick={confirm}>Selecionar parcelas</Button></div>}
  </FinanceCreditSheet>;
}
