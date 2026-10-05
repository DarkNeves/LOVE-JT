import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CircleCheck } from 'lucide-react';
import { createPortal } from 'react-dom';

export function FinanceToast({ isOpen, message = 'Movimentação adicionada' }: { isOpen: boolean; message?: string }) {
  const reduceMotion = useReducedMotion();
  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <motion.div className="finance-toast" role="status" aria-live="polite" aria-atomic="true"
          initial={reduceMotion ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduceMotion ? 0 : -6 }} transition={{ duration: reduceMotion ? 0 : 0.16 }}>
          <CircleCheck size={18} aria-hidden="true" /><span>{message}</span>
        </motion.div>
      ) : null}
    </AnimatePresence>, document.body,
  );
}
