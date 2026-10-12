import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { type PropsWithChildren, useCallback, useLayoutEffect, useRef, useState } from 'react';

function MeasuredContent({ children, onHeight }: PropsWithChildren<{ onHeight: (height: number) => void }>) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Observe the content, never the animated container: no measurement per animation frame.
    const measure = () => onHeight(element.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [onHeight]);
  return <div ref={ref} className="finance-month-filter-content">{children}</div>;
}

/** Local presentation state only; filtering and financial totals stay with the summary. */
export function FinanceMonthFilterPanel({ filter, children }: PropsWithChildren<{ filter: string }>) {
  const reduced = useReducedMotion();
  const [measurement, setMeasurement] = useState<{ height: number; animate: boolean }>();
  const onHeight = useCallback((height: number) => setMeasurement(previous =>
    previous && Math.abs(previous.height - height) < .5 ? previous : { height, animate: previous !== undefined }
  ), []);
  return <motion.div className="finance-month-filter-panel" initial={false}
    animate={measurement === undefined ? {} : { height: measurement.height }}
    transition={{ duration: reduced || !measurement?.animate ? 0 : .16, ease: [.22, 1, .36, 1] }}>
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={filter} data-summary-filter={filter}
        initial={reduced ? false : { y: 8, opacity: .96 }} animate={{ y: 0, opacity: 1 }}
        exit={{ y: reduced ? 0 : -3, opacity: reduced ? 1 : .97, transition: { duration: reduced ? 0 : .08 } }}
        transition={{ duration: reduced ? 0 : .16, ease: [.22, 1, .36, 1] }}>
        <MeasuredContent onHeight={onHeight}>{children}</MeasuredContent>
      </motion.div>
    </AnimatePresence>
  </motion.div>;
}
