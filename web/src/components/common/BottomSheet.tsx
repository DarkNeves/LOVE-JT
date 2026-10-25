import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  type CSSProperties,
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  type RefObject,
  useRef
} from 'react';
import { createPortal } from 'react-dom';

import { useDialogFocus } from './useDialogFocus';
import { SheetDragHandle } from './SheetDragHandle';
import { isIOSDevice } from '../../utils/device';

interface BottomSheetProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  className?: string;
  backdropClassName?: string;
  motionPreset?: 'default' | 'profile' | 'quick-create' | 'finance' | 'credit' | 'finance-summary' | 'selection' | 'credit-selection';
  onExitComplete?: () => void;
  style?: CSSProperties;
  backdropStyle?: CSSProperties;
  backdropRef?: RefObject<HTMLDivElement | null>;
  header?: ReactNode;
  footer?: ReactNode;
  swipeToDismiss?: boolean;
  dismissDisabled?: boolean;
}

export function BottomSheet({
  isOpen,
  onClose,
  ariaLabel,
  className = '',
  backdropClassName = '',
  motionPreset = 'default',
  onExitComplete,
  style,
  backdropStyle,
  backdropRef,
  header,
  footer,
  swipeToDismiss = true,
  dismissDisabled = false,
  children
}: BottomSheetProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const openRef = useRef(isOpen);
  openRef.current = isOpen;
  const reduceMotion = useReducedMotion();
  const isQuickCreateMotion = motionPreset === 'quick-create';
  const isProfileMotion = motionPreset === 'profile';
  const isSelectionMotion = motionPreset === 'selection';
  const isSelectorMotion = isSelectionMotion || motionPreset === 'credit-selection' || motionPreset === 'finance-summary';
  const isCreditMotion = motionPreset === 'credit' || motionPreset === 'finance-summary' || motionPreset === 'credit-selection';
  const isFinanceMotion = motionPreset === 'finance' || isCreditMotion;
  const iosFinance = isFinanceMotion && motionPreset !== 'finance-summary' && isIOSDevice();
  const backdropEnterDuration = isCreditMotion ? 0.26 : isQuickCreateMotion ? 0.18 : isProfileMotion ? 0.28 : 0.2;
  const backdropExitDuration = isCreditMotion ? 0.24 : isQuickCreateMotion ? 0.26 : isProfileMotion ? 0.38 : 0.2;
  const selectorOpacity = isCreditMotion ? 0.96 : 0;
  const requestClose = () => { if (!dismissDisabled) onClose(); };
  useDialogFocus(sheetRef, isOpen, requestClose);

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) requestClose();
  };

  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {isOpen ? (
        <motion.div
          ref={backdropRef}
          className={`bottom-sheet-backdrop${isSelectorMotion ? ' bottom-sheet-backdrop--selector' : ''} ${backdropClassName}`.trim()}
          style={backdropStyle}
          onMouseDown={closeFromBackdrop}
          custom={Boolean(reduceMotion)}
          variants={{
            open: (reduced: boolean) => ({
              opacity: 1,
              transition: { duration: reduced ? 0 : backdropEnterDuration, ease: 'easeOut' }
            }),
            closed: (reduced: boolean) => ({
              opacity: isSelectorMotion ? 1 : isCreditMotion ? 0.96 : 0,
              transition: { duration: reduced ? 0 : backdropExitDuration, ease: 'easeOut' }
            })
          }}
          initial={reduceMotion || isSelectorMotion ? false : { opacity: isCreditMotion ? 0.96 : 0 }}
          animate="open"
          exit="closed"
        >
          {isSelectorMotion ? <motion.div className="bottom-sheet__scrim" aria-hidden="true"
            initial={reduceMotion ? false : { opacity: selectorOpacity }} animate="open" exit="closed" custom={Boolean(reduceMotion)}
            variants={{
              open: (reduced: boolean) => ({ opacity: 1, transition: { duration: reduced ? 0 : backdropEnterDuration, ease: 'easeOut' } }),
              closed: (reduced: boolean) => ({ opacity: selectorOpacity, transition: { duration: reduced ? 0 : backdropExitDuration, ease: 'easeOut' } }),
            }} /> : null}
          <motion.section
            ref={sheetRef}
            className={`bottom-sheet${header || footer ? ' bottom-sheet--fixed-header' : ''}${swipeToDismiss ? ' bottom-sheet--handle-drag' : ''}${isSelectorMotion ? ' bottom-sheet--selector' : ''} ${className}`.trim()}
            style={style}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            tabIndex={-1}
            custom={Boolean(reduceMotion)}
            variants={{
              open: (reduced: boolean) => ({
                // In Motion 11, a complete transform can use WAAPI; y alone uses
                // MainThreadAnimation even when CSS will-change is present.
                ...(isSelectorMotion ? { transform: 'translate3d(0, 0, 0)' } : { y: 0 }),
                opacity: 1,
                transition: { duration: reduced ? 0 : iosFinance ? 0.3 : isCreditMotion ? 0.26 : isProfileMotion ? 0.36 : 0.26, ease: iosFinance ? [0.24, 0.68, 0.22, 1] : isCreditMotion ? [0.22, 1, 0.36, 1] : isProfileMotion ? [0.16, 1, 0.3, 1] : isFinanceMotion ? [0.22, 0.65, 0.3, 1] : [0.24, 0.72, 0.22, 1],
                  ...(isSelectorMotion ? { opacity: { duration: reduced ? 0 : backdropEnterDuration, ease: 'easeOut' as const } } : {}) }
              }),
              closed: (reduced: boolean) => ({
                ...(isSelectorMotion ? { transform: `translate3d(0, ${reduced ? '0px' : isSelectionMotion ? '48px' : '100%'}, 0)` }
                  : { y: reduced ? 0 : isQuickCreateMotion ? 52 : '100%' }),
                opacity: isSelectorMotion ? selectorOpacity : isCreditMotion ? 0.96 : isQuickCreateMotion ? 0 : isProfileMotion ? 0.86 : 0.72,
                transition: {
                  duration: reduced ? 0 : isCreditMotion ? 0.24 : isQuickCreateMotion ? 0.21 : isProfileMotion ? 0.4 : 0.24,
                  ease: isQuickCreateMotion ? [0.4, 0, 1, 1] : isProfileMotion ? [0.16, 1, 0.3, 1] : [0.22, 1, 0.36, 1],
                  ...(isSelectorMotion ? { opacity: { duration: reduced ? 0 : backdropExitDuration, ease: 'easeOut' as const } } : {})
                }
              })
            }}
            initial={reduceMotion ? false : isSelectorMotion
              ? { transform: `translate3d(0, ${isSelectionMotion ? '48px' : '100%'}, 0)`, opacity: selectorOpacity }
              : { y: isQuickCreateMotion ? 68 : '100%', opacity: isCreditMotion ? 0.96 : 0.72 }}
            animate="open"
            exit="closed"
          >
            {swipeToDismiss ? <SheetDragHandle panelRef={sheetRef} openRef={openRef} onClose={requestClose} disabled={dismissDisabled} /> : null}
            {header ? <div className="bottom-sheet__header">{header}</div> : null}
            {header || footer ? <div className="bottom-sheet__body">{children}</div> : children}
            {footer ? <div className="bottom-sheet__footer">{footer}</div> : null}
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
