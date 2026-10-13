import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { useAnimatedRouteBack } from '../components/common/useAnimatedRouteBack';
import { useRouteLayerFocus } from '../components/common/useDialogFocus';
import { MemoryComposerPage } from '../features/memories/MemoryComposerPage';
import { MonthlyGoalPage } from '../features/monthlyGoals/MonthlyGoalPage';
import { isIOSDevice } from '../utils/device';

export interface CreationRouteState { backgroundLocation?: Location; memoryMenuBehind?: boolean }
export function creationOverlayMode(location: Location) {
  const state = location.state as CreationRouteState | null;
  if (!state?.backgroundLocation || !['/app/home', '/app/memories', '/app/agenda', '/app/finance', '/app/profile'].includes(state.backgroundLocation.pathname)) return null;
  if (location.pathname === '/app/memories/new') return { kind: 'memory' as const, backgroundLocation: state.backgroundLocation, menuBehind: Boolean(state.memoryMenuBehind) };
  if (location.pathname === '/app/monthly-goal' && state.backgroundLocation.pathname === '/app/home') return { kind: 'goal' as const, backgroundLocation: state.backgroundLocation, menuBehind: false };
  return null;
}
/** Reuses existing native-route back/focus infrastructure; the background stays mounted. */
export function CreationRouteOverlay({ kind, menuBehind }: { kind: 'memory' | 'goal'; menuBehind: boolean }) {
  const navigate = useNavigate(), location = useLocation(), reduced = useReducedMotion();
  const layer = useRef<HTMLDivElement>(null), closing = useRef(false), finished = useRef(false), timer = useRef(0), entered = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const nativeFinish = useRef<() => boolean>(() => false);
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = previous; };
  }, []);
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true; clearTimeout(timer.current);
    if (!nativeFinish.current()) navigate(-1);
  }, [navigate]);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (reduced) { finish(); return; }
    if (layer.current) {
      const painted = getComputedStyle(layer.current);
      layer.current.style.setProperty('--creation-exit-start', painted.transform === 'none' ? 'translate3d(0,0,0)' : painted.transform);
      layer.current.style.setProperty('--creation-exit-opacity', painted.opacity);
    }
    setLeaving(true); timer.current = window.setTimeout(finish, 340);
  }, [finish, reduced]);
  useRouteLayerFocus(layer, close);
  nativeFinish.current = useAnimatedRouteBack(true, location.key, close, () => { clearTimeout(timer.current); closing.current = false; finished.current = false; setLeaving(false); });
  const enterComplete = useCallback(() => {
    if (entered.current || closing.current) return;
    entered.current = true;
    layer.current?.classList.add('is-entered');
    if (!menuBehind) return;
    const state = location.state as CreationRouteState;
    const background = state.backgroundLocation!;
    const search = new URLSearchParams(background.search); search.delete('quick-create');
    // Replace the same route entry, never add another Back step or remount the draft.
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true,
      state: { ...state, memoryMenuBehind: false, backgroundLocation: { ...background, search: search.size ? `?${search}` : '' } } });
  }, [location, menuBehind, navigate]);
  useLayoutEffect(() => { if (reduced) enterComplete(); }, [enterComplete, reduced]);
  useEffect(() => {
    if (reduced || entered.current) return;
    const fallback = window.setTimeout(enterComplete, 360);
    return () => window.clearTimeout(fallback);
  }, [enterComplete, reduced]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <div ref={layer} className={`creation-route-layer creation-route-layer--${kind}${isIOSDevice() ? ' is-ios' : ''}${leaving ? ' is-closing' : ''}`}
    role="main" tabIndex={-1} aria-busy={leaving} onAnimationEnd={event => {
      if (event.target !== event.currentTarget) return;
      if ((event.animationName === 'creation-route-exit' || event.animationName === 'goal-route-exit') && leaving) finish();
      else if (event.animationName === 'creation-route-enter' || event.animationName === 'goal-route-enter') enterComplete();
    }}>
    {kind === 'memory' ? <MemoryComposerPage routeOverlay onRequestClose={close} /> : <MonthlyGoalPage routeOverlay onRequestClose={close} />}
  </div>;
}
