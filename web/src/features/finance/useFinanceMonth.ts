import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import type { ListFinanceTransactionsInput } from '../../types/domain';
import { financeMonthRange } from './financeMonth';
import { FinanceMonthStore } from './FinanceMonthStore';

export function useFinanceMonth(roomId: string, userId: string, view: ListFinanceTransactionsInput['view'], month: Date) {
  const { finance } = useAppServices();
  const { from, to } = financeMonthRange(month);
  const storeRef = useRef<FinanceMonthStore | null>(null);
  const serviceRef = useRef(finance);
  if (!storeRef.current || storeRef.current.roomId !== roomId || storeRef.current.userId !== userId || serviceRef.current !== finance) {
    storeRef.current = new FinanceMonthStore(finance, roomId, userId);
    serviceRef.current = finance;
  }
  const store = storeRef.current;
  const [, render] = useState(0);
  useEffect(() => {
    store.activate();
    const unsubscribe = store.subscribe(() => render((value) => value + 1));
    return () => { unsubscribe(); store.deactivate(); };
  }, [store]);
  useEffect(() => {
    const query = { room_id: roomId, view, from, to };
    void store.ensure(query);
    // Warm the other view without switching visible data or loading history.
    void store.ensure({ ...query, view: view === 'mine' ? 'couple' : 'mine' });
  }, [from, roomId, store, to, view]);
  const refresh = useCallback(() => { void store.ensure({ room_id: roomId, view, from, to }, true); }, [from, roomId, store, to, view]);
  const acceptSaved = useCallback((row: Parameters<FinanceMonthStore['acceptSaved']>[0]) => store.acceptSaved(row), [store]);
  const acceptDeleted = useCallback((row: Parameters<FinanceMonthStore['acceptDeleted']>[0]) => store.acceptDeleted(row), [store]);
  return { ...store.read({ room_id: roomId, view, from, to }), refresh, acceptSaved, acceptDeleted };
}
