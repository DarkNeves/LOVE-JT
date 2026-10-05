import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import { financeMonthRange } from './financeMonth';
import { FinanceFixedStore } from './FinanceFixedStore';

export function useFinanceFixed(roomId: string, userId: string, view: 'mine' | 'couple', date: Date) {
  const { finance } = useAppServices();
  const month = financeMonthRange(date).from;
  const storeRef = useRef<FinanceFixedStore | null>(null);
  const serviceRef = useRef(finance);
  if (!storeRef.current || storeRef.current.roomId !== roomId || storeRef.current.userId !== userId || serviceRef.current !== finance) {
    storeRef.current = new FinanceFixedStore(finance, roomId, userId);
    serviceRef.current = finance;
  }
  const store = storeRef.current;
  const [, render] = useState(0);
  useEffect(() => {
    store.activate();
    const unsubscribe = store.subscribe(() => render(value => value + 1));
    return () => { unsubscribe(); store.deactivate(); };
  }, [store]);
  useEffect(() => {
    const query = { room_id: roomId, month, view };
    void store.ensure(query);
    void store.ensure({ ...query, view: view === 'mine' ? 'couple' : 'mine' });
    const refreshVisible = () => { if (document.visibilityState === 'visible') void store.ensure(query); };
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => { window.removeEventListener('focus', refreshVisible); document.removeEventListener('visibilitychange', refreshVisible); };
  }, [month, roomId, store, view]);
  const refresh = useCallback(() => { void store.ensure({ room_id: roomId, month, view }, true); }, [month, roomId, store, view]);
  const acceptSaved = useCallback((row: Parameters<FinanceFixedStore['acceptSaved']>[0], created = false, reversed = false) => store.acceptSaved(row, created, reversed), [store]);
  const acceptEdited = useCallback((definition: Parameters<FinanceFixedStore['acceptEdited']>[0]) => store.acceptEdited(definition, month), [store, month]);
  const acceptDeleted = useCallback((definition: Parameters<FinanceFixedStore['acceptDeleted']>[0]) => store.acceptDeleted(definition), [store]);
  return { ...store.read({ room_id: roomId, month, view }), refresh, acceptSaved, acceptEdited, acceptDeleted };
}
