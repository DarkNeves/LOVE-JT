import {
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: ReactNode;
  overlay?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  backdropVariant?: 'default' | 'light-blur' | 'strong-blur';
  motionPreset?: 'default' | 'fast';
  resetScrollOnOpen?: boolean;
  className?: string;
  backdropClassName?: string;
}

const focusableSelector =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  footer,
  overlay,
  size = 'md',
  backdropVariant = 'default',
  motionPreset = 'default',
  resetScrollOnOpen = false,
  className,
  backdropClassName,
  children
}: ModalProps) {
  const reduceMotion = useReducedMotion();
  const fastMotion = motionPreset === 'fast';
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!isOpen || !resetScrollOnOpen || !panelRef.current) return;
    panelRef.current.scrollTop = 0;
  }, [isOpen, resetScrollOnOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;

      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(focusableSelector));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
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
          className={`modal-backdrop${backdropVariant === 'light-blur' ? ' modal-backdrop--light-blur' : ''}${backdropVariant === 'strong-blur' ? ' modal-backdrop--strong-blur' : ''}${backdropClassName ? ` ${backdropClassName}` : ''}`}
          onMouseDown={closeFromBackdrop}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : fastMotion ? 0.1 : 0.2 }}
        >
          <motion.div
            ref={panelRef}
            className={`modal-card modal-card--${size}${overlay ? ' has-local-overlay' : ''}${className ? ` ${className}` : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            aria-describedby={description ? 'modal-description' : undefined}
            initial={reduceMotion ? false : fastMotion
              ? { opacity: 0, scale: 0.99, y: 3 }
              : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion
              ? { opacity: 0 }
              : fastMotion ? { opacity: 0, scale: 0.995, y: 2 } : { opacity: 0, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : fastMotion ? 0.13 : 0.2, ease: 'easeOut' }}
          >
            <header className="modal-card__header">
              <div>
                <h2 id="modal-title">{title}</h2>
                {description ? <p id="modal-description">{description}</p> : null}
              </div>
              <button className="icon-button" type="button" onClick={onClose} aria-label="Fechar">
                <X size={20} />
              </button>
            </header>
            <div className="modal-card__body">{children}</div>
            {footer ? <footer className="modal-card__footer">{footer}</footer> : null}
            {overlay ? <div className="modal-card__overlay">{overlay}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
