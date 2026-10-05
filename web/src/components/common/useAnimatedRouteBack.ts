import { useCallback, useLayoutEffect, useRef } from 'react';
import { hasDialogHistory, isReplayedNavigation, replayNativeNavigation } from './nativeDialogHistory';
import { hasOpenDialog } from './useDialogFocus';

/** Defer only Router notification: native history has already traversed. */
export function useAnimatedRouteBack(active: boolean, locationKey: string, onClose: () => void, onCancel: () => void) {
  const pending = useRef(false);
  const completed = useRef(false);
  const callbacks = useRef({ onClose, onCancel });
  callbacks.current = { onClose, onCancel };
  useLayoutEffect(() => {
    pending.current = false;
    completed.current = false;
    if (!active) return;
    const handlePop = (event: PopStateEvent) => {
      if (completed.current || isReplayedNavigation(event) || hasDialogHistory() || hasOpenDialog()) return;
      if (event.state?.key === locationKey) {
        if (pending.current) { pending.current = false; callbacks.current.onCancel(); }
        return;
      }
      event.stopImmediatePropagation();
      pending.current = true;
      callbacks.current.onClose();
    };
    window.addEventListener('popstate', handlePop, true);
    return () => window.removeEventListener('popstate', handlePop, true);
  }, [active, locationKey]);
  return useCallback(() => {
    completed.current = true;
    if (!pending.current) return false;
    pending.current = false;
    replayNativeNavigation();
    return true;
  }, []);
}
