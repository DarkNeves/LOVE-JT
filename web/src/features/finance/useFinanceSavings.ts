import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import { FinanceSavingsStore } from './FinanceSavingsStore';
import type { FinanceSavingsSnapshot } from '../../types/domain';

export function useFinanceSavings(roomId: string, userId: string, enabled: boolean) {
  const { finance } = useAppServices();
  const storeRef = useRef<FinanceSavingsStore | null>(null);
  const serviceRef = useRef(finance);
  if (!storeRef.current || storeRef.current.roomId !== roomId || storeRef.current.userId !== userId || serviceRef.current !== finance) {
    storeRef.current = new FinanceSavingsStore(finance, roomId, userId);
    serviceRef.current = finance;
  }
  const store = storeRef.current;
  const [, render] = useState(0);
  useEffect(() => store.subscribe(() => render(value => value + 1)), [store]);
  useEffect(() => {
    if (!enabled) return;
    void store.ensure();
    const refresh = () => { if (document.visibilityState === 'visible') void store.ensure(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [enabled, store]);
  const refresh = useCallback(() => { if (enabled) void store.ensure(true); }, [enabled, store]);
  const accept = useCallback((snapshot: FinanceSavingsSnapshot) => store.accept(snapshot), [store]);
  return { ...store.read(), refresh, accept };
}
