import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  type CSSProperties,
  type MouseEvent,
  type PropsWithChildren,
  useRef
} from 'react';
import { createPortal } from 'react-dom';

import { useDialogFocus } from './useDialogFocus';

interface BottomSheetProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  className?: string;
  backdropClassName?: string;
  motionPreset?: 'default' | 'profile' | 'quick-create' | 'finance' | 'credit';
  onExitComplete?: () => void;
  style?: CSSProperties;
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
  children
}: BottomSheetProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const isQuickCreateMotion = motionPreset === 'quick-create';
  const isProfileMotion = motionPreset === 'profile';
  const isCreditMotion = motionPreset === 'credit';
  const isFinanceMotion = motionPreset === 'finance' || isCreditMotion;
  useDialogFocus(sheetRef, isOpen, onClose);

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {isOpen ? (
        <motion.div
          className={`bottom-sheet-backdrop ${backdropClassName}`.trim()}
          onMouseDown={closeFromBackdrop}
          custom={Boolean(reduceMotion)}
          variants={{
            open: (reduced: boolean) => ({
              opacity: 1,
              transition: { duration: reduced ? 0 : isQuickCreateMotion ? 0.18 : isProfileMotion ? 0.28 : 0.2, ease: 'easeOut' }
            }),
            closed: (reduced: boolean) => ({
              opacity: isCreditMotion ? 0.96 : 0,
              transition: { duration: reduced ? 0 : isQuickCreateMotion ? 0.26 : isProfileMotion ? 0.38 : 0.2, ease: 'easeOut' }
            })
          }}
          initial={reduceMotion ? false : { opacity: isCreditMotion ? 0.96 : 0 }}
          animate="open"
          exit="closed"
        >
          <motion.section
            ref={sheetRef}
            className={`bottom-sheet ${className}`.trim()}
            style={style}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            tabIndex={-1}
            custom={Boolean(reduceMotion)}
            variants={{
              open: (reduced: boolean) => ({
                y: 0,
                opacity: 1,
                transition: { duration: reduced ? 0 : isProfileMotion ? 0.36 : isFinanceMotion ? 0.26 : 0.24, ease: isProfileMotion ? [0.16, 1, 0.3, 1] : isFinanceMotion ? [0.22, 0.65, 0.3, 1] : [0.22, 1, 0.36, 1] }
              }),
              closed: (reduced: boolean) => ({
                y: reduced ? 0 : isQuickCreateMotion ? 52 : '100%',
                opacity: isCreditMotion ? 0.96 : isQuickCreateMotion ? 0 : isProfileMotion ? 0.86 : 0.72,
                transition: {
                  duration: reduced ? 0 : isQuickCreateMotion ? 0.21 : isProfileMotion ? 0.4 : 0.24,
                  ease: isQuickCreateMotion ? [0.4, 0, 1, 1] : isProfileMotion ? [0.16, 1, 0.3, 1] : [0.22, 1, 0.36, 1]
                }
              })
            }}
            initial={reduceMotion ? false : { y: isCreditMotion ? 8 : isQuickCreateMotion ? 68 : '100%', opacity: isCreditMotion ? 0.96 : 0.72 }}
            animate="open"
            exit="closed"
          >
            {children}
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
