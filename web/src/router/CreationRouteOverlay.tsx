import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { useAnimatedRouteBack } from '../components/common/useAnimatedRouteBack';
import { hasOpenDialog, useRouteLayerFocus } from '../components/common/useDialogFocus';
import { MemoryComposerPage } from '../features/memories/MemoryComposerPage';
import { MonthlyGoalPage } from '../features/monthlyGoals/MonthlyGoalPage';
import { AgendaPage } from '../features/agenda/AgendaPage';
import { FinancePage } from '../features/finance/FinancePage';
import { SharedNotePage } from '../features/notes/SharedNotePage';
import type { QuickCreateAction } from '../features/create/CreateTogetherPage';
import { hasDialogHistory } from '../components/common/nativeDialogHistory';
import { isIOSDevice } from '../utils/device';

type CreationOverlayKind = 'memory' | 'goal' | 'agenda' | 'finance' | 'note';
export interface CreationRouteState {
  backgroundLocation?: Location;
  memoryMenuBehind?: boolean;
  quickCreateMenuBehind?: boolean;
  quickCreateAction?: QuickCreateAction;
}
export function creationOverlayMode(location: Location) {
  const state = location.state as CreationRouteState | null;
  if (!state?.backgroundLocation) return null;
  const mainBackground = ['/app/home', '/app/memories', '/app/agenda', '/app/finance', '/app/profile'].includes(state.backgroundLocation.pathname);
  const quickAction = state.quickCreateAction;
  const quickDestination = quickAction && { memory: '/app/memories/new', agenda: '/app/agenda', finance: '/app/finance', note: '/app/note' }[quickAction];
  if (quickAction && quickDestination === location.pathname && state.backgroundLocation.pathname.startsWith('/app/')) {
    return { kind: quickAction, backgroundLocation: state.backgroundLocation, menuBehind: Boolean(state.quickCreateMenuBehind) };
  }
  if (!mainBackground) return null;
  if (location.pathname === '/app/memories/new') return { kind: 'memory' as const, backgroundLocation: state.backgroundLocation, menuBehind: Boolean(state.memoryMenuBehind) };
  if (location.pathname === '/app/monthly-goal' && state.backgroundLocation.pathname === '/app/home') return { kind: 'goal' as const, backgroundLocation: state.backgroundLocation, menuBehind: false };
  return null;
}
/** Reuses existing native-route back/focus infrastructure; the background stays mounted. */
export function CreationRouteOverlay({ kind, menuBehind, onMenuCovered }: { kind: CreationOverlayKind; menuBehind: boolean; onMenuCovered: () => void }) {
  const navigate = useNavigate(), location = useLocation(), reduced = useReducedMotion();
  const quickDestination = Boolean((location.state as CreationRouteState | null)?.quickCreateAction);
  const layer = useRef<HTMLDivElement>(null), closing = useRef(false), finished = useRef(false), timer = useRef(0), entered = useRef(false);
  const historyFrame = useRef(0);
  const origin = useRef((location.state as CreationRouteState | null)?.backgroundLocation);
  const entryIndex = useRef(window.history.state?.idx);
  const [leaving, setLeaving] = useState(false);
  const nativeFinish = useRef<() => boolean>(() => false);
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    const launcher = menuBehind ? document.querySelector<HTMLElement>('.bottom-navigation-dock__create') : null;
    history.scrollRestoration = 'manual';
    return () => {
      history.scrollRestoration = previous;
      queueMicrotask(() => {
        if (!hasOpenDialog() && launcher?.isConnected && !launcher.closest('[inert]')) launcher.focus({ preventScroll: true });
      });
    };
  }, []);
  const finish = useCallback((): void => {
    if (finished.current) return;
    // A nested composer may still be restoring a POP; never traverse over it.
    if (quickDestination && hasDialogHistory()) {
      if (!historyFrame.current) historyFrame.current = requestAnimationFrame(() => { historyFrame.current = 0; finish(); });
      return;
    }
    finished.current = true; clearTimeout(timer.current);
    if (nativeFinish.current()) return;
    if (quickDestination && !(typeof entryIndex.current === 'number' && entryIndex.current > 0) && origin.current) {
      const background = origin.current;
      const search = new URLSearchParams(background.search); search.delete('quick-create');
      navigate({ pathname: background.pathname, search: search.size ? `?${search}` : '', hash: background.hash }, { replace: true, state: background.state });
    } else navigate(-1);
  }, [navigate, quickDestination]);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    // Early Back must uncover the original page, never the old action menu.
    // Do not replace history here: a native POP may already have traversed.
    onMenuCovered();
    if (reduced) { setLeaving(true); finish(); return; }
    if (layer.current) {
      const painted = getComputedStyle(layer.current);
      layer.current.style.setProperty('--creation-exit-start', painted.transform === 'none' ? 'translate3d(0,0,0)' : painted.transform);
      layer.current.style.setProperty('--creation-exit-opacity', painted.opacity);
    }
    setLeaving(true); timer.current = window.setTimeout(finish, 340);
  }, [finish, onMenuCovered, reduced]);
  useRouteLayerFocus(layer, close);
  nativeFinish.current = useAnimatedRouteBack(true, location.key, close, () => { clearTimeout(timer.current); cancelAnimationFrame(historyFrame.current); historyFrame.current = 0; closing.current = false; finished.current = false; setLeaving(false); });
  const enterComplete = useCallback(() => {
    if (entered.current || closing.current) return;
    entered.current = true;
    layer.current?.classList.add('is-entered');
    if (!menuBehind) return;
    onMenuCovered();
    // Dispose only the covered presentation. Replacing this route here would
    // invalidate the key already owned by a nested dialog's native Back entry.
  }, [menuBehind, onMenuCovered]);
  useLayoutEffect(() => {
    if (reduced || layer.current && getComputedStyle(layer.current).animationName === 'none') enterComplete();
  }, [enterComplete, reduced]);
  useEffect(() => {
    // Preserve the pre-existing fallback for non-menu creation routes only.
    if (menuBehind || reduced || entered.current) return;
    const fallback = window.setTimeout(enterComplete, 360);
    return () => window.clearTimeout(fallback);
  }, [enterComplete, menuBehind, reduced]);
  useEffect(() => () => { clearTimeout(timer.current); cancelAnimationFrame(historyFrame.current); }, []);
  return <div ref={layer} className={`creation-route-layer creation-route-layer--${kind}${isIOSDevice() ? ' is-ios' : ''}${leaving ? ' is-closing' : ''}`}
    role="main" tabIndex={-1} aria-busy={leaving} inert={menuBehind && leaving} onAnimationEnd={event => {
      if (event.target !== event.currentTarget) return;
      if ((event.animationName === 'creation-route-exit' || event.animationName === 'goal-route-exit') && leaving) finish();
      else if (event.animationName === 'creation-route-enter' || event.animationName === 'goal-route-enter') enterComplete();
    }}>
    {kind === 'memory' ? <MemoryComposerPage routeOverlay onRequestClose={close} />
      : kind === 'goal' ? <MonthlyGoalPage routeOverlay onRequestClose={close} />
        : kind === 'agenda' ? <AgendaPage initialComposerOpen onComposerClosed={close} />
          : kind === 'finance' ? <FinancePage initialComposerOpen onComposerClosed={close} />
            : <SharedNotePage onRequestClose={close} />}
  </div>;
}
