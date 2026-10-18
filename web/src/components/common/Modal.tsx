import {
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useDialogFocus } from './useDialogFocus';

interface ModalProps extends PropsWithChildren {
  isOpen: boolean;
  onClose: () => void;
  onExitComplete?: () => void;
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

export function Modal({
  isOpen,
  onClose,
  onExitComplete,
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
  const titleId = useId();
  const descriptionId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const overlayLauncherRef = useRef<HTMLElement | null>(null);
  const overlayWasOpenRef = useRef(false);
  const openRef = useRef(isOpen);
  openRef.current = isOpen;
  if (overlay && !overlayWasOpenRef.current) {
    overlayLauncherRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  overlayWasOpenRef.current = Boolean(overlay);
  useDialogFocus(panelRef, isOpen, onClose);

  useLayoutEffect(() => {
    if (!isOpen || !overlay) return;
    const previousFocus = overlayLauncherRef.current;
    overlayRef.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus({ preventScroll: true });
    return () => {
      if (openRef.current && previousFocus?.isConnected && !previousFocus.closest('[inert]')) previousFocus.focus({ preventScroll: true });
    };
  }, [isOpen, Boolean(overlay)]);

  useLayoutEffect(() => {
    if (!isOpen || !resetScrollOnOpen || !panelRef.current) return;
    panelRef.current.scrollTop = 0;
  }, [isOpen, resetScrollOnOpen]);

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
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
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            initial={reduceMotion ? false : fastMotion
              ? { opacity: 0, scale: 0.99, y: 3 }
              : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion
              ? { opacity: 0 }
              : fastMotion ? { opacity: 0, scale: 0.995, y: 2 } : { opacity: 0, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : fastMotion ? 0.13 : 0.2, ease: 'easeOut' }}
          >
            <header className="modal-card__header" inert={overlay ? true : undefined}>
              <div>
                <h2 id={titleId}>{title}</h2>
                {description ? <p id={descriptionId}>{description}</p> : null}
              </div>
              <button className="icon-button" type="button" onClick={onClose} aria-label="Fechar">
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="modal-card__body" inert={overlay ? true : undefined}>{children}</div>
            {footer ? <footer className="modal-card__footer" inert={overlay ? true : undefined}>{footer}</footer> : null}
            {overlay ? <div ref={overlayRef} className="modal-card__overlay">{overlay}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
