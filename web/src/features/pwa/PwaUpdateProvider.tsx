import { RefreshCw } from 'lucide-react';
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
import { resolvePendingPwaVersion, updatePwaAndReload } from '../../services/pwaUpdate';

interface PwaUpdateValue {
  isCheckingUpdate: boolean;
  checkForUpdate: () => Promise<void>;
}

const PwaUpdateContext = createContext<PwaUpdateValue | null>(null);

export function PwaUpdateProvider({ children }: PropsWithChildren) {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const checkingUpdateRef = useRef(false);
  const applyingUpdateRef = useRef(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [pendingVersion, setPendingVersion] = useState<string | null>(null);

  const revealUpdate = useCallback(() => {
    setUpdateAvailable(true);
    setNoticeDismissed(false);
    setPendingVersion(null);
    void resolvePendingPwaVersion().then(setPendingVersion);
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    let registration: ServiceWorkerRegistration | null = null;
    let installing: ServiceWorker | null = null;
    let announcedWorker: ServiceWorker | null = null;
    const announceWaiting = () => {
      const waiting = registration?.waiting;
      if (!waiting || waiting === announcedWorker || !navigator.serviceWorker.controller) return;
      announcedWorker = waiting;
      revealUpdate();
    };
    const watchInstalling = () => {
      installing?.removeEventListener('statechange', announceWaiting);
      installing = registration?.installing ?? null;
      installing?.addEventListener('statechange', announceWaiting);
      announceWaiting();
    };
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
      updateViaCache: 'none'
    }).then((next) => {
      if (cancelled) return;
      registration = next;
      registrationRef.current = next;
      next.addEventListener('updatefound', watchInstalling);
      watchInstalling();
    }).catch(() => {
      if (!cancelled) console.warn('Love JT service worker registration failed.');
    });
    return () => {
      cancelled = true;
      registration?.removeEventListener('updatefound', watchInstalling);
      installing?.removeEventListener('statechange', announceWaiting);
      registrationRef.current = null;
    };
  }, [revealUpdate]);

  const checkForUpdate = useCallback(async () => {
    if (checkingUpdateRef.current || !('serviceWorker' in navigator)) return;
    checkingUpdateRef.current = true;
    setIsCheckingUpdate(true);

    try {
      const registration = registrationRef.current
        ?? await navigator.serviceWorker.getRegistration();
      await registration?.update();
    } catch {
      console.warn('Love JT update check failed.');
    } finally {
      checkingUpdateRef.current = false;
      setIsCheckingUpdate(false);
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    if (applyingUpdateRef.current) return;

    applyingUpdateRef.current = true;
    setIsApplyingUpdate(true);
    try {
      await updatePwaAndReload();
    } catch {
      applyingUpdateRef.current = false;
      setIsApplyingUpdate(false);
      console.warn('Love JT update activation failed.');
    }
  }, []);

  const value = useMemo<PwaUpdateValue>(() => ({
    isCheckingUpdate,
    checkForUpdate
  }), [checkForUpdate, isCheckingUpdate]);

  const showNotice = updateAvailable && !noticeDismissed;

  return (
    <PwaUpdateContext.Provider value={value}>
      {children}
      {showNotice ? (
        <aside className="pwa-update-notice" role="status" aria-live="polite" aria-label="Atualização do Love JT disponível">
          <span className="pwa-update-notice__icon" aria-hidden="true"><RefreshCw /></span>
          <div className="pwa-update-notice__copy">
            <strong>Nova atualização disponível</strong>
            <span>{pendingVersion ? `Versão ${pendingVersion}` : 'Versão mais recente'}</span>
          </div>
          <div className="pwa-update-notice__actions">
            <button type="button" className="pwa-update-notice__later" disabled={isApplyingUpdate} onClick={() => setNoticeDismissed(true)}>
              Depois
            </button>
            <button type="button" className="pwa-update-notice__apply" disabled={isApplyingUpdate} onClick={() => void applyUpdate()}>
              {isApplyingUpdate ? 'Atualizando…' : 'Atualizar agora'}
            </button>
          </div>
        </aside>
      ) : null}
    </PwaUpdateContext.Provider>
  );
}

export function usePwaUpdate() {
  const value = useContext(PwaUpdateContext);
  if (!value) throw new Error('usePwaUpdate must be used inside PwaUpdateProvider.');
  return value;
}
