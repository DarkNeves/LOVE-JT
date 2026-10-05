import { useCallback, useEffect, useRef, useState } from 'react';
import { hasTopNativeDialogHistory } from './nativeDialogHistory';

/** A same-URL history entry closes the photo without navigating its feed. */
export function usePhotoMediaViewer<Photo>() {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [historyPending, setHistoryPending] = useState(false);
  const historyRef = useRef<{ token: string; url: string; previousState: unknown; requestedBack: boolean } | null>(null);

  const open = useCallback((nextPhoto: Photo) => {
    if (historyRef.current) return;
    const token = `photo-media:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const url = window.location.href;
    const previousState: unknown = window.history.state;
    historyRef.current = { token, url, previousState, requestedBack: false };
    window.history.pushState({ ...window.history.state, photoMediaViewer: token }, '', url);
    setPhoto(nextPhoto);
    setIsOpen(true);
    setHistoryPending(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    const entry = historyRef.current;
    if (entry && !entry.requestedBack && window.history.state?.photoMediaViewer === entry.token) {
      entry.requestedBack = true;
      window.history.back();
    }
  }, []);

  const listening = photo !== null || historyPending;
  useEffect(() => {
    if (!listening) return;
    const handleBack = (event: PopStateEvent) => {
      if (hasTopNativeDialogHistory()) return;
      const entry = historyRef.current;
      if (!entry || window.location.href !== entry.url || window.history.state?.photoMediaViewer === entry.token) return;
      event.stopImmediatePropagation();
      historyRef.current = null;
      setIsOpen(false);
      setHistoryPending(false);
    };
    window.addEventListener('popstate', handleBack, true);
    return () => {
      window.removeEventListener('popstate', handleBack, true);
      const entry = historyRef.current;
      if (entry && window.history.state?.photoMediaViewer === entry.token) {
        window.history.replaceState(entry.previousState, '', entry.url);
      }
      historyRef.current = null;
    };
  }, [listening]);

  const clear = useCallback(() => setPhoto(null), []);
  return { photo, isOpen, open, close, clear };
}
