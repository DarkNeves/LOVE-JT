import { Check, X } from 'lucide-react';
import { memo, useMemo } from 'react';

import { BottomSheet } from '../../components/common/BottomSheet';
import type { FinanceCategory } from '../../types/domain';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';
import { financeCategoryIcon } from './financeCategoryIcons';
import { financeSheetBackdropStyle, useFinanceSheetViewport } from './financeSheetViewport';

export const FinanceCategorySheet = memo(function FinanceCategorySheet({ isOpen, categories, selectedId, onSelect, onClose }: {
  isOpen: boolean; categories: readonly FinanceCategory[]; selectedId: string;
  onSelect: (id: string) => void; onClose: () => void;
}) {
  const viewport = useFinanceSheetViewport(isOpen, true);
  const options = useMemo(() => [{ id: '', name: 'Sem categoria' }, ...categories], [categories]);
  const activeId = options.some((option) => option.id === selectedId) ? selectedId : '';
  // Keep the option subtree stable while visualViewport emits keyboard resize frames.
  const content = useMemo(() => (
      <div className="finance-category-options" role="radiogroup" aria-label="Categoria" onKeyDown={handleRadioGroupKeyDown}>
        {options.map((option) => {
          const Icon = financeCategoryIcon('code' in option ? option : undefined);
          return (
            <button key={option.id} type="button" role="radio" aria-checked={activeId === option.id}
              className={activeId === option.id ? 'is-selected' : undefined}
              data-dialog-initial-focus={activeId === option.id ? '' : undefined}
              tabIndex={activeId === option.id ? 0 : -1} onClick={() => onSelect(option.id)}>
              <span className="finance-category-option__label"><Icon size={19} aria-hidden="true" /><span>{option.name}</span></span>
              {activeId === option.id ? <Check size={18} aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
  ), [options, activeId, onSelect]);
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} ariaLabel="Selecionar categoria"
      className="finance-category-sheet" motionPreset="selection" backdropClassName="finance-composer-backdrop"
      backdropStyle={financeSheetBackdropStyle(viewport)} style={{ ...viewport, height: undefined }} header={<header className="finance-transaction-sheet__header">
        <h2>Categoria</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar categorias"><X size={18} aria-hidden="true" /></button>
      </header>}>
      {content}
    </BottomSheet>
  );
});
