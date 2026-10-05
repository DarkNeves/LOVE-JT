import { Check, X } from 'lucide-react';
import type { CSSProperties } from 'react';

import { BottomSheet } from '../../components/common/BottomSheet';
import type { FinanceCategory } from '../../types/domain';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { financeCategoryIcon } from './financeCategoryIcons';

export function FinanceCategorySheet({ isOpen, categories, selectedId, onSelect, onClose, style }: {
  isOpen: boolean; categories: readonly FinanceCategory[]; selectedId: string;
  onSelect: (id: string) => void; onClose: () => void; style?: CSSProperties;
}) {
  const options = [{ id: '', name: 'Sem categoria' }, ...categories];
  const activeId = options.some((option) => option.id === selectedId) ? selectedId : '';
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} ariaLabel="Selecionar categoria"
      className="finance-category-sheet" style={style}>
      <span className="memory-options-sheet__handle" aria-hidden="true" />
      <header className="finance-transaction-sheet__header">
        <h2>Categoria</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar categorias"><X size={18} aria-hidden="true" /></button>
      </header>
      <div className="finance-category-options" role="radiogroup" aria-label="Categoria" onKeyDown={handleRadioGroupKeyDown}>
        {options.map((option) => {
          const Icon = financeCategoryIcon('code' in option ? option : undefined);
          return (
            <button key={option.id} type="button" role="radio" aria-checked={activeId === option.id}
              className={activeId === option.id ? 'is-selected' : undefined}
              data-dialog-initial-focus={activeId === option.id ? '' : undefined}
              tabIndex={activeId === option.id ? 0 : -1} onClick={() => onSelect(option.id)}>
              <span className="finance-category-option__label"><Icon size={19} aria-hidden="true" />{option.name}</span>
              {activeId === option.id ? <Check size={18} aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}
