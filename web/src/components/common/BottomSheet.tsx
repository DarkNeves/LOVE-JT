import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  type CSSProperties,
  type MouseEvent,
  type PropsWithChildren,
  useEffect,
  useRef
} from 'react';
import { createPortal } from 'react-dom';

const focusableSelector = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface BottomSheetProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  className?: string;
  backdropClassName?: string;
  motionPreset?: 'default' | 'quick-create';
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
  const onCloseRef = useRef(onClose);
  const reduceMotion = useReducedMotion();
  const isQuickCreateMotion = motionPreset === 'quick-create';
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => sheetRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      previousFocus?.focus();
    };
  }, [isOpen]);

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
              transition: { duration: reduced ? 0 : isQuickCreateMotion ? 0.18 : 0.2, ease: 'easeOut' }
            }),
            closed: (reduced: boolean) => ({
              opacity: 0,
              transition: { duration: reduced ? 0 : isQuickCreateMotion ? 0.26 : 0.2, ease: 'easeOut' }
            })
          }}
          initial={reduceMotion ? false : { opacity: 0 }}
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
            custom={Boolean(reduceMotion)}
            variants={{
              open: (reduced: boolean) => ({
                y: 0,
                opacity: 1,
                transition: { duration: reduced ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }
              }),
              closed: (reduced: boolean) => ({
                y: reduced ? 0 : isQuickCreateMotion ? 52 : '100%',
                opacity: isQuickCreateMotion ? 0 : 0.72,
                transition: {
                  duration: reduced ? 0 : isQuickCreateMotion ? 0.21 : 0.24,
                  ease: isQuickCreateMotion ? [0.4, 0, 1, 1] : [0.22, 1, 0.36, 1]
                }
              })
            }}
            initial={reduceMotion ? false : { y: isQuickCreateMotion ? 68 : '100%', opacity: 0.72 }}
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
