import { Heart, RefreshCw } from 'lucide-react';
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
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../../components/common/useDialogFocus';
import type { AppBuildManifest } from '../../config/appVersion';
import {
  dismissPwaUpdateNotice,
  isPwaUpdateNoticeDismissed,
  PWA_UPDATE_ERROR,
  registerPwaOnce,
  resolvePendingPwaBuild,
  updatePwaAndReload
} from '../../services/pwaUpdate';

interface PwaUpdateValue {
  isCheckingUpdate: boolean;
  checkForUpdate: () => Promise<void>;
  setHomeReady: (ready: boolean) => void;
}

const PwaUpdateContext = createContext<PwaUpdateValue | null>(null);

export function PwaUpdateProvider({ children }: PropsWithChildren) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const applyingUpdateRef = useRef(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(import.meta.env.PROD);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(isPwaUpdateNoticeDismissed);
  const [pendingBuild, setPendingBuild] = useState<AppBuildManifest | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [homeReady, setHomeReady] = useState(false);
  useDialogFocus(overlayRef, isApplyingUpdate, () => undefined);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let cancelled = false;
    void registerPwaOnce();
    // Only this boot snapshot can show the notice. Background SW installations
    // never announce a newer deployment halfway through the document's lifetime.
    void resolvePendingPwaBuild().then((build) => {
      if (!cancelled) setPendingBuild(build);
    }).finally(() => {
      if (!cancelled) setIsCheckingUpdate(false);
    });
    return () => { cancelled = true; };
  }, []);

  const checkForUpdate = useCallback(async () => {
    // Preserve the context API without issuing a second manifest request.
    await resolvePendingPwaBuild();
  }, []);

  const applyUpdate = useCallback(async () => {
    if (applyingUpdateRef.current || !pendingBuild) return;

    applyingUpdateRef.current = true;
    setIsApplyingUpdate(true);
    setUpdateError(null);
    try {
      await updatePwaAndReload(pendingBuild.buildId);
    } catch {
      applyingUpdateRef.current = false;
      setIsApplyingUpdate(false);
      setUpdateError(PWA_UPDATE_ERROR);
    }
  }, [pendingBuild]);

  const value = useMemo<PwaUpdateValue>(() => ({
    isCheckingUpdate,
    checkForUpdate,
    setHomeReady
  }), [checkForUpdate, isCheckingUpdate]);

  const showNotice = homeReady && Boolean(pendingBuild) && !noticeDismissed && !isApplyingUpdate;

  return (
    <PwaUpdateContext.Provider value={value}>
      {children}
      {showNotice ? (
        <aside className="pwa-update-notice" role="status" aria-live="polite" aria-label="Atualização do Love JT disponível">
          <span className="pwa-update-notice__icon" aria-hidden="true"><RefreshCw /></span>
          <div className="pwa-update-notice__copy">
            <strong>Nova atualização disponível</strong>
            <span>Uma versão mais recente do Love JT está pronta.</span>
            {updateError ? <span role="alert">{updateError}</span> : null}
          </div>
          <div className="pwa-update-notice__actions">
            <button type="button" className="pwa-update-notice__later" disabled={isApplyingUpdate} onClick={() => {
              dismissPwaUpdateNotice();
              setNoticeDismissed(true);
            }}>
              Depois
            </button>
            <button type="button" className="pwa-update-notice__apply" disabled={isApplyingUpdate} onClick={() => void applyUpdate()}>
              {isApplyingUpdate ? 'Atualizando…' : 'Atualizar agora'}
            </button>
          </div>
        </aside>
      ) : null}
      {isApplyingUpdate ? createPortal(
        <div ref={overlayRef} className="pwa-update-overlay" role="dialog" aria-modal="true" aria-label="Atualizando o Love JT" tabIndex={-1}>
          <span className="pwa-update-overlay__heart" aria-hidden="true"><Heart fill="currentColor" /></span>
          <strong>Atualizando o Love JT</strong>
          <span role="status">Preparando a nova versão…</span>
        </div>,
        document.body
      ) : null}
    </PwaUpdateContext.Provider>
  );
}

export function usePwaUpdate() {
  const value = useContext(PwaUpdateContext);
  if (!value) throw new Error('usePwaUpdate must be used inside PwaUpdateProvider.');
  return value;
}
