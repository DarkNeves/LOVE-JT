import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

import { supabase } from '../../services/supabase';
import { clearAllSessionData } from '../../utils/sessionDataCache';

type AuthStatus = 'loading' | 'signed-out' | 'signed-in';

interface SupabaseAuthValue {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  isPasswordRecovery: boolean;
  getAccessToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
}

const SupabaseAuthContext = createContext<SupabaseAuthValue | null>(null);

export function SupabaseAuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    let active = true;
    const applySession = (nextSession: Session | null) => {
      if (!active) return;
      if (!nextSession || sessionRef.current?.user.id !== nextSession.user.id) clearAllSessionData();
      sessionRef.current = nextSession;
      setSession(nextSession);
      setStatus(nextSession ? 'signed-in' : 'signed-out');
    };

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      applySession(nextSession);
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
      if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') setIsPasswordRecovery(false);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      applySession(error ? null : data.session);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const getAccessToken = useCallback(async () => sessionRef.current?.access_token ?? null, []);
  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  const value = useMemo<SupabaseAuthValue>(() => ({
    status,
    session,
    user: session?.user ?? null,
    isPasswordRecovery,
    getAccessToken,
    signOut
  }), [getAccessToken, isPasswordRecovery, session, signOut, status]);

  return <SupabaseAuthContext.Provider value={value}>{children}</SupabaseAuthContext.Provider>;
}

export function useSupabaseAuth() {
  const value = useContext(SupabaseAuthContext);
  if (!value) throw new Error('useSupabaseAuth must be used inside SupabaseAuthProvider.');
  return value;
}
