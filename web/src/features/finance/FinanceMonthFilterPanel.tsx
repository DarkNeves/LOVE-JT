import { motion, useReducedMotion } from 'framer-motion';
import { type PropsWithChildren } from 'react';

/** Local presentation state only; filtering and financial totals stay with the summary. */
export function FinanceMonthFilterPanel({ filter, children }: PropsWithChildren<{ filter: string }>) {
  const reduced = useReducedMotion();
  // Natural height; only a user filter change fades. Initial sheet entrance is one animation.
  return <div className="finance-month-filter-panel"><motion.div key={filter} data-summary-filter={filter}
    initial={false} animate={{ opacity: 1 }} transition={{ duration: reduced ? 0 : .16 }}>
    <div className="finance-month-filter-content">{children}</div>
  </motion.div></div>;
}
