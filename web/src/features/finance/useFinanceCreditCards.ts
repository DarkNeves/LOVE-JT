import { useEffect, useRef, useState } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import { FinanceCreditStore } from './FinanceCreditStore';

export function useFinanceCreditCards(roomId: string, userId: string, enabled: boolean) {
  const { finance } = useAppServices();
  const ref = useRef<{ finance: typeof finance; store: FinanceCreditStore } | null>(null);
  if (!ref.current || ref.current.finance !== finance || ref.current.store.roomId !== roomId || ref.current.store.userId !== userId) {
    ref.current = { finance, store: new FinanceCreditStore(finance, roomId, userId) };
  }
  const store = ref.current.store;
  const [, render] = useState(0);
  useEffect(() => store.subscribe(() => render(value => value + 1)), [store]);
  useEffect(() => {
    if (!enabled) return;
    void store.ensureSummary();
    const refresh = () => { if (document.visibilityState === 'visible') void store.ensureSummary(); };
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [store, enabled]);
  return { ...store.read(), store };
}
