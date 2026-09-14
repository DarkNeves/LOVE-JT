import type { PropsWithChildren } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export function PageTransition({ children }: PropsWithChildren) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className="page-transition"
      initial={reduceMotion ? false : { y: 3 }}
      animate={{ y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.16, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

export function TapCard({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      whileTap={reduceMotion ? undefined : { scale: 0.988 }}
      whileHover={reduceMotion ? undefined : { y: -1 }}
      transition={{ duration: 0.16 }}
    >
      {children}
    </motion.div>
  );
}
