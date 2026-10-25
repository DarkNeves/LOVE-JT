import { ArrowDownWideNarrow, Check } from 'lucide-react';
import { useState } from 'react';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { FinanceCreditSheet } from './FinanceCreditSheet';
import type { FinanceMovementSort } from './financeMonth';

const OPTIONS = [
  { id: 'newest', label: 'Mais recentes primeiro' },
  { id: 'oldest', label: 'Mais antigas primeiro' },
  { id: 'largest', label: 'Maior valor primeiro' },
  { id: 'smallest', label: 'Menor valor primeiro' },
] as const;

export function FinanceMovementSortControl({ value, onChange }: {
  value: FinanceMovementSort; onChange: (value: FinanceMovementSort) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = OPTIONS.find(option => option.id === value)!;
  return <>
    <button type="button" className="icon-button finance-movement-sort" aria-haspopup="dialog" aria-expanded={open}
      aria-label={`Ordenar movimentações: ${selected.label}`} title={`Ordenar: ${selected.label}`} onClick={() => setOpen(true)}>
      <ArrowDownWideNarrow size={19} aria-hidden="true" />
    </button>
    <FinanceCreditSheet isOpen={open} title="Ordenar movimentações" motionPreset="credit-selection" onClose={() => setOpen(false)}>
      <div className="finance-movement-sort-options" role="radiogroup" aria-label="Ordem das movimentações" onKeyDown={handleRadioGroupKeyDown}>
        {OPTIONS.map(option => <button key={option.id} type="button" role="radio" aria-checked={value === option.id}
          tabIndex={value === option.id ? 0 : -1} data-dialog-initial-focus={value === option.id ? '' : undefined}
          onClick={() => { onChange(option.id); setOpen(false); }}>
          <span>{option.label}</span>{value === option.id ? <Check size={18} aria-hidden="true" /> : null}
        </button>)}
      </div>
    </FinanceCreditSheet>
  </>;
}
