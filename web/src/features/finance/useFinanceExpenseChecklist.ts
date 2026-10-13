import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import { FinanceExpenseChecklistStore } from './FinanceExpenseChecklistStore';
import { currentChecklistMonth } from './financeChecklistMonth';
export function useFinanceExpenseChecklist(userId: string, visible: boolean) {
  const { finance } = useAppServices();
  const [month, setMonth] = useState(currentChecklistMonth);
  const [currentMonth, setCurrentMonth] = useState(currentChecklistMonth);
  const priorCurrent = useRef(currentMonth);
  const cache = useMemo(() => new Map<string, FinanceExpenseChecklistStore>(), [finance, userId]);
  const getStore = (value: string) => {
    let stored = cache.get(value);
    if (!stored) { stored = new FinanceExpenseChecklistStore(finance, userId, value); cache.set(value, stored); }
    return stored;
  };
  const store = getStore(month);
  const state = useSyncExternalStore(store.subscribe, store.read, store.read);
  useEffect(() => {
    if (!visible) return;
    void store.ensure();
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      const next = currentChecklistMonth();
      if (next !== priorCurrent.current) {
        const previous = priorCurrent.current; priorCurrent.current = next; setCurrentMonth(next);
        setMonth(selected => selected === previous ? next : selected);
      }
      void store.ensure(true);
    };
    const timer = window.setInterval(() => { if (currentChecklistMonth() !== priorCurrent.current) refresh(); }, 30_000);
    if (currentChecklistMonth() !== priorCurrent.current) refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [store, visible]);
  return { store, getStore, month, currentMonth, setMonth, ...state };
}
