import { useLayoutEffect, useRef, type PropsWithChildren } from 'react';

/** Local presentation state only; filtering and financial totals stay with the summary. */
export function FinanceMonthFilterPanel({ filter, children }: PropsWithChildren<{ filter: string }>) {
  const region = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (region.current) region.current.scrollTop = 0; }, [filter]);
  return <div ref={region} className="finance-month-filter-panel" data-summary-filter={filter}>
    <div className="finance-month-filter-content">{children}</div>
  </div>;
}
