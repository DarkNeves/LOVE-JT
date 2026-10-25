import type { Session } from '@supabase/supabase-js';
import { useEffect, useMemo, useState } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import type { FinanceService } from '../../services/finance';
import { sessionDataContextEpoch } from '../../utils/sessionDataCache';
import { useSupabaseAuth } from '../auth/SupabaseAuthProvider';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { FinanceCreditStore } from './FinanceCreditStore';

// Share the existing store, never a second card array. One current room/membership
// per session; weak keys and no browser persistence avoid retaining session history.
const sessionStores = new WeakMap<Session, { finance: FinanceService; context: string; store: FinanceCreditStore }>();

export function useFinanceCreditCards(roomId: string, userId: string, enabled: boolean) {
  const { finance } = useAppServices();
  const { session, status } = useSupabaseAuth();
  const { room, status: bootstrapStatus } = useSessionBootstrap();
  const authorized = status === 'signed-in' && session?.user.id === userId && bootstrapStatus === 'ready'
    && room?.room_id === roomId && room.filled && (room.user_1 === userId || room.user_2 === userId);
  const context = authorized ? JSON.stringify([roomId, userId, room?.user_1, room?.user_2, sessionDataContextEpoch()]) : '';
  const store = useMemo(() => {
    if (!session || !context) {
      if (session) sessionStores.delete(session);
      return new FinanceCreditStore(finance, '', '');
    }
    const cached = sessionStores.get(session);
    if (cached?.finance === finance && cached.context === context) return cached.store;
    const next = new FinanceCreditStore(finance, roomId, userId);
    sessionStores.set(session, { finance, context, store: next });
    return next;
  }, [finance, session, context, roomId, userId]);
  const [, render] = useState(0);
  useEffect(() => {
    const unsubscribe = store.subscribe(() => render(value => value + 1));
    // Reconcile a confirmation that arrived between render and subscription.
    render(value => value + 1);
    return unsubscribe;
  }, [store]);
  useEffect(() => {
    if (!enabled) return;
    void store.ensureSummary();
    const refresh = () => { if (document.visibilityState === 'visible') void store.ensureSummary(); };
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [store, enabled]);
  return { ...store.read(), store };
}
