import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceTransaction, ListFinanceTransactionsInput } from '../../types/domain';
import { financeMonthRange } from './financeMonth';
import { FinanceMonthStore } from './FinanceMonthStore';

export function useFinanceMonth(roomId: string, userId: string, view: ListFinanceTransactionsInput['view'], month: Date, visible = true) {
  const { finance } = useAppServices();
  const { from, to } = financeMonthRange(month);
  const storeRef = useRef<FinanceMonthStore | null>(null);
  const serviceRef = useRef(finance);
  if (!storeRef.current || storeRef.current.roomId !== roomId || storeRef.current.userId !== userId || serviceRef.current !== finance) {
    storeRef.current = new FinanceMonthStore(finance, roomId, userId);
    serviceRef.current = finance;
  }
  const store = storeRef.current;
  const [confirmation, setConfirmation] = useState<{ store: FinanceMonthStore; row: FinanceTransaction } | null>(null);
  const [, render] = useState(0);
  useEffect(() => {
    store.activate();
    const unsubscribe = store.subscribe(() => render((value) => value + 1));
    const unsubscribeWrites = finance.subscribeTransactions(row => {
      if (row.room_id !== roomId || row.owner_user_id !== userId) return;
      store.acceptSaved(row);
      setConfirmation({ store, row });
    });
    return () => { unsubscribeWrites(); unsubscribe(); store.deactivate(); };
  }, [finance, roomId, store, userId]);
  useEffect(() => {
    if (!visible) return;
    const query = { room_id: roomId, view, from, to };
    void store.ensure(query, true);
    // Warm the other view without switching visible data or loading history.
    void store.ensure({ ...query, view: view === 'mine' ? 'couple' : 'mine' });
    const refreshVisible = () => { if (document.visibilityState === 'visible') void store.ensure(query, true); };
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => { window.removeEventListener('focus', refreshVisible); document.removeEventListener('visibilitychange', refreshVisible); };
  }, [from, roomId, store, to, view, visible]);
  const refresh = useCallback(() => { void store.ensure({ room_id: roomId, view, from, to }, true); }, [from, roomId, store, to, view]);
  const acceptSaved = useCallback((row: Parameters<FinanceMonthStore['acceptSaved']>[0]) => store.acceptSaved(row), [store]);
  const acceptDeleted = useCallback((row: Parameters<FinanceMonthStore['acceptDeleted']>[0]) => store.acceptDeleted(row), [store]);
  return { ...store.read({ room_id: roomId, view, from, to }), refresh, acceptSaved, acceptDeleted,
    lastSaved: confirmation?.store === store ? confirmation.row : null };
}
