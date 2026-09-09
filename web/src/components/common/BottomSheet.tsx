import { AnimatePresence, motion } from 'framer-motion';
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
  style?: CSSProperties;
}

export function BottomSheet({ isOpen, onClose, ariaLabel, className = '', style, children }: BottomSheetProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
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
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          className="bottom-sheet-backdrop"
          onMouseDown={closeFromBackdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.section
            ref={sheetRef}
            className={`bottom-sheet ${className}`.trim()}
            style={style}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            initial={{ y: '100%', opacity: 0.72 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.72 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
