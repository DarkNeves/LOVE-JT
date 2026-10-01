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
import { registerSW } from 'virtual:pwa-register';

import { resolvePendingPwaVersion } from '../../services/pwaUpdate';

interface PwaUpdateValue {
  isCheckingUpdate: boolean;
  checkForUpdate: () => Promise<void>;
}

type UpdateServiceWorker = (reloadPage?: boolean) => Promise<void>;

const PwaUpdateContext = createContext<PwaUpdateValue | null>(null);

export function PwaUpdateProvider({ children }: PropsWithChildren) {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateServiceWorkerRef = useRef<UpdateServiceWorker | null>(null);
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
    if (!import.meta.env.PROD) return;

    updateServiceWorkerRef.current = registerSW({
      immediate: true,
      onNeedRefresh: revealUpdate,
      onRegisteredSW(_serviceWorkerUrl, registration) {
        registrationRef.current = registration ?? null;
      },
      onRegisterError(error) {
        console.warn('Love JT service worker registration failed.', error);
      }
    });
  }, [revealUpdate]);

  const checkForUpdate = useCallback(async () => {
    if (checkingUpdateRef.current || !('serviceWorker' in navigator)) return;
    checkingUpdateRef.current = true;
    setIsCheckingUpdate(true);

    try {
      const registration = registrationRef.current
        ?? await navigator.serviceWorker.getRegistration();
      await registration?.update();
    } catch (error) {
      console.warn('Love JT update check failed.', error);
    } finally {
      checkingUpdateRef.current = false;
      setIsCheckingUpdate(false);
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    const updateServiceWorker = updateServiceWorkerRef.current;
    if (!updateServiceWorker || applyingUpdateRef.current) return;

    applyingUpdateRef.current = true;
    setIsApplyingUpdate(true);
    try {
      await updateServiceWorker(true);
    } catch (error) {
      applyingUpdateRef.current = false;
      setIsApplyingUpdate(false);
      console.warn('Love JT update activation failed.', error);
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
