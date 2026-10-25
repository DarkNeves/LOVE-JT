import { ArrowLeft, X } from 'lucide-react';
import type { PropsWithChildren, ReactNode } from 'react';
import { BottomSheet } from '../../components/common/BottomSheet';
import { useCreditSheetViewport } from './FinanceCreditFeedback';

/** Presentation only; focus, system back and motion stay with BottomSheet. */
export function FinanceCreditSheet({ isOpen, title, ariaLabel = title, onClose, closeLabel = 'Fechar', onBack, backLabel = 'Voltar', busy = false, action, fixedContent, roomy = false, stableHeight = false, className = '', motionPreset = 'credit', onExitComplete, children }: PropsWithChildren<{
  isOpen: boolean; title: string; ariaLabel?: string; onClose: () => void; closeLabel?: string;
  onBack?: () => void; backLabel?: string; busy?: boolean; action?: ReactNode; fixedContent?: ReactNode; roomy?: boolean; stableHeight?: boolean; className?: string;
  onExitComplete?: () => void;
  motionPreset?: 'credit' | 'finance-summary' | 'credit-selection';
}>) {
  const viewport = useCreditSheetViewport(isOpen);
  return <BottomSheet isOpen={isOpen} onClose={() => { if (!busy) onClose(); }} dismissDisabled={busy} ariaLabel={ariaLabel} motionPreset={motionPreset} onExitComplete={onExitComplete}
    className={`finance-credit-sheet ${className}`} backdropClassName="finance-credit-backdrop"
    style={{ ...viewport, ...(roomy && viewport ? { minHeight: Math.min(540, viewport.maxHeight) } : {}),
      ...(stableHeight || motionPreset === 'finance-summary' ? { height: viewport?.maxHeight ?? 'calc(100dvh - max(40px, env(safe-area-inset-top)))', minHeight: 0 } : {}) }}
    header={<><header className="finance-credit-sheet__header">
      {onBack ? <button type="button" className="icon-button" aria-label={backLabel} disabled={busy} onClick={onBack}><ArrowLeft size={20} /></button> : null}
      <h2>{title}</h2>{action}
      <button type="button" className="icon-button" data-dialog-initial-focus="" aria-label={closeLabel} disabled={busy} onClick={onClose}><X size={20} /></button>
    </header>{fixedContent}</>}>
    {children}
  </BottomSheet>;
}
