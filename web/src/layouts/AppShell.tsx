import { CalendarDays, Heart, Images, UserRound, type LucideIcon } from 'lucide-react';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import { Outlet, UNSAFE_LocationContext, useLocation, useNavigate } from 'react-router-dom';

import { BottomNavigation } from '../components/navigation/BottomNavigation';
import {
  QuickCreateSheet,
  type QuickCreateAction
} from '../features/create/CreateTogetherPage';
import { FEED_PINCH_EVENT, type FeedPinchDetail } from '../features/profile/ProfileFeedPinchZoom';

interface MainTab {
  path: string;
  label: string;
  icon: LucideIcon;
}

interface SwipeGesture {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  axis: 'x' | 'y' | null;
}

interface SwipeHandoff {
  tab: MainTab;
  isRevealing: boolean;
}

interface ElasticPullGesture {
  touchIdentifier: number;
  startX: number;
  startY: number;
  lastY: number;
  axis: 'x' | 'y' | null;
  elasticStartY: number | null;
  verticalScrollOwners: Element[];
  isActive: boolean;
}

type QuickCreateExit =
  | { kind: 'back' }
  | { kind: 'pop' }
  | { kind: 'action'; action: QuickCreateAction };

function captureQuickCreatePosition(phase: 'enter' | 'exit') {
  const sheet = document.querySelector<HTMLElement>('.quick-create-sheet');
  if (!sheet) return;
  const transform = window.getComputedStyle(sheet).transform;
  sheet.style.setProperty(`--quick-create-${phase}-start`, transform === 'none' ? 'translate3d(0, 0, 0)' : transform);
}

const ELASTIC_PULL_INTENT_THRESHOLD = 4;
const ELASTIC_PULL_MAX_OFFSET = 96;
const ELASTIC_PULL_SETTLE_MS = 320;
const ROOT_SCROLL_TOP_TOLERANCE = 1;

const MAIN_TABS: readonly MainTab[] = [
  { path: '/app/home', label: 'Início', icon: Heart },
  { path: '/app/memories', label: 'Memórias', icon: Images },
  { path: '/app/agenda', label: 'Agenda', icon: CalendarDays },
  { path: '/app/profile', label: 'Perfil', icon: UserRound }
];

function shouldIgnoreSwipe(target: EventTarget | null, root: HTMLElement | null) {
  if (!(target instanceof HTMLElement) || !root) return true;
  if (target.closest('button, a, input, textarea, select, [contenteditable="true"], [role="dialog"], [data-tab-swipe-ignore]')) {
    return true;
  }

  let current: HTMLElement | null = target;
  while (current && current !== root) {
    const overflowX = window.getComputedStyle(current).overflowX;
    if ((overflowX === 'auto' || overflowX === 'scroll') && current.scrollWidth > current.clientWidth + 1) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

function isAndroidTouchDevice() {
  return /Android/i.test(navigator.userAgent)
    && navigator.maxTouchPoints > 0
    && window.matchMedia('(any-pointer: coarse)').matches;
}

function isRootScrollAtTop() {
  return (document.scrollingElement?.scrollTop ?? window.scrollY) <= ROOT_SCROLL_TOP_TOLERANCE;
}

function isScrollableOverflow(value: string) {
  return value === 'auto' || value === 'scroll' || value === 'overlay';
}

function getNestedVerticalScrollOwners(target: EventTarget | null, root: HTMLElement) {
  const targetElement = target instanceof Element
    ? target
    : target instanceof Node ? target.parentElement : null;
  if (!targetElement || !root.contains(targetElement)) return null;
  if (targetElement.closest('button, a, label, input, textarea, select, [role="button"], [contenteditable]:not([contenteditable="false"]), [role="dialog"], [aria-modal="true"], [data-elastic-pull-ignore]')) {
    return null;
  }

  const verticalScrollOwners: Element[] = [];
  let current: Element | null = targetElement;
  while (current && current !== root) {
    const style = window.getComputedStyle(current);
    const ownsVerticalScroll = isScrollableOverflow(style.overflowY)
      && current.scrollHeight > current.clientHeight + 1;
    if (style.touchAction === 'none') return null;
    if (ownsVerticalScroll) verticalScrollOwners.push(current);
    current = current.parentElement;
  }

  return verticalScrollOwners;
}

function canNestedScrollConsumePull(scrollOwners: Element[]) {
  return scrollOwners.some((owner) => owner.isConnected && owner.scrollTop > ROOT_SCROLL_TOP_TOLERANCE);
}

function findTouch(touches: TouchList, identifier: number) {
  for (let index = 0; index < touches.length; index += 1) {
    const touch = touches.item(index);
    if (touch?.identifier === identifier) return touch;
  }
  return null;
}

function getElasticPullOffset(distance: number) {
  return ELASTIC_PULL_MAX_OFFSET * (1 - Math.exp(-distance / ELASTIC_PULL_MAX_OFFSET));
}

function getElasticPullDistance(offset: number) {
  const boundedOffset = Math.min(Math.max(0, offset), ELASTIC_PULL_MAX_OFFSET - 0.01);
  return -ELASTIC_PULL_MAX_OFFSET * Math.log(1 - boundedOffset / ELASTIC_PULL_MAX_OFFSET);
}

function getRenderedTranslateY(element: HTMLElement) {
  const transform = window.getComputedStyle(element).transform;
  if (!transform || transform === 'none') return 0;
  try {
    const translateY = new DOMMatrixReadOnly(transform).m42;
    return Number.isFinite(translateY) ? Math.max(0, translateY) : 0;
  } catch {
    return 0;
  }
}

function TabDestination({ tab }: { tab: MainTab }) {
  const Icon = tab.icon;
  return (
    <div className="app-tab-swipe__destination">
      <span><Icon size={22} /></span>
      <strong>{tab.label}</strong>
    </div>
  );
}

function TabPreview({ tab, side }: { tab: MainTab; side: 'previous' | 'next' }) {
  return (
    <div className={`app-tab-swipe__preview app-tab-swipe__preview--${side}`} aria-hidden="true">
      <TabDestination tab={tab} />
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  // Keep the sheet's query-only navigation out of the existing page's location
  // context, preserving its scroll effects, requests and component state.
  const routeLocationContext = useContext(UNSAFE_LocationContext);
  const quickCreateBackgroundRef = useRef(routeLocationContext);
  const contentRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const currentPageRef = useRef<HTMLDivElement>(null);
  const sourcePageElementRef = useRef<Element | null>(null);
  const gestureRef = useRef<SwipeGesture | null>(null);
  const animationFrameRef = useRef(0);
  const handoffFrameRef = useRef(0);
  const revealFrameRef = useRef(0);
  const elasticGestureRef = useRef<ElasticPullGesture | null>(null);
  const elasticSettleTimerRef = useRef(0);
  const pinchTileRef = useRef<HTMLElement | null>(null);
  const cancelElasticTouchRef = useRef<(() => void) | null>(null);
  const handoffActiveRef = useRef(false);
  const pendingDestinationRef = useRef<MainTab | null>(null);
  const quickCreateExitRef = useRef<QuickCreateExit | null>(null);
  const quickCreateExitCompletedRef = useRef(false);
  const [handoff, setHandoff] = useState<SwipeHandoff | null>(null);
  const [isQuickCreateClosing, setIsQuickCreateClosing] = useState(false);
  handoffActiveRef.current = Boolean(handoff);
  const tabIndex = MAIN_TABS.findIndex((tab) => tab.path === location.pathname);
  const previousTab = tabIndex > 0 ? MAIN_TABS[tabIndex - 1] : null;
  const nextTab = tabIndex >= 0 && tabIndex < MAIN_TABS.length - 1 ? MAIN_TABS[tabIndex + 1] : null;
  const isQuickCreateOpen = new URLSearchParams(location.search).get('quick-create') === '1';

  useLayoutEffect(() => {
    if (!isQuickCreateOpen || quickCreateBackgroundRef.current.location.pathname !== location.pathname) {
      quickCreateBackgroundRef.current = routeLocationContext;
    }
  }, [isQuickCreateOpen, location.pathname, routeLocationContext]);

  const beginQuickCreateExit = useCallback((exit: QuickCreateExit) => {
    // Capture once so closing during entry starts at the current rendered
    // position instead of jumping to the fully open keyframe.
    if (!quickCreateExitRef.current) captureQuickCreatePosition('exit');
    quickCreateExitRef.current = exit;
    setIsQuickCreateClosing(true);
  }, []);

  const openQuickCreate = useCallback(() => {
    if (isQuickCreateOpen || quickCreateExitRef.current) return;
    const searchParams = new URLSearchParams(location.search);
    searchParams.set('quick-create', '1');
    navigate({
      pathname: location.pathname,
      search: `?${searchParams.toString()}`,
      hash: location.hash
    }, { state: location.state });
  }, [isQuickCreateOpen, location.hash, location.pathname, location.search, location.state, navigate]);

  const closeQuickCreate = useCallback(() => {
    if (!isQuickCreateOpen || quickCreateExitRef.current) return;
    beginQuickCreateExit({ kind: 'back' });
  }, [beginQuickCreateExit, isQuickCreateOpen]);

  const selectQuickCreateAction = useCallback((action: QuickCreateAction) => {
    if (!isQuickCreateOpen || quickCreateExitRef.current) return;
    beginQuickCreateExit({ kind: 'action', action });
  }, [beginQuickCreateExit, isQuickCreateOpen]);

  const finishQuickCreateExit = useCallback(() => {
    const exit = quickCreateExitRef.current;
    if (!exit || quickCreateExitCompletedRef.current) return;
    quickCreateExitCompletedRef.current = true;
    if (exit.kind === 'pop') {
      // The browser already traversed history. Notify BrowserRouter only after
      // the sheet has left; do not traverse again or add a replacement entry.
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    } else if (exit.kind === 'back') {
      navigate(-1);
    } else if (exit.action === 'memory') {
      navigate('/app/memories/new', { replace: true });
    } else if (exit.action === 'agenda') {
      navigate('/app/agenda', { replace: true, state: { openComposer: true } });
    } else {
      navigate('/app/note', { replace: true });
    }
  }, [navigate]);

  useLayoutEffect(() => {
    quickCreateExitRef.current = null;
    quickCreateExitCompletedRef.current = false;
    setIsQuickCreateClosing(false);
    if (!isQuickCreateOpen) return;

    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const deferBrowserBack = (event: PopStateEvent) => {
      if (quickCreateExitCompletedRef.current) return;
      window.history.scrollRestoration = 'manual';
      if (event.state?.key === location.key) {
        // Forward can return to the open entry while its exit is still running.
        // Cancel that exit instead of replaying a stale back navigation.
        captureQuickCreatePosition('enter');
        quickCreateExitRef.current = null;
        setIsQuickCreateClosing(false);
        return;
      }
      event.stopImmediatePropagation();
      beginQuickCreateExit({ kind: 'pop' });
    };
    // BrowserRouter listens in the bubble phase. Capture keeps its current
    // Outlet (and the underlying page state) mounted throughout the exit.
    window.addEventListener('popstate', deferBrowserBack, true);
    return () => {
      window.removeEventListener('popstate', deferBrowserBack, true);
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, [beginQuickCreateExit, isQuickCreateOpen, location.key]);

  const clearElasticPullStyles = useCallback(() => {
    if (elasticSettleTimerRef.current) {
      window.clearTimeout(elasticSettleTimerRef.current);
      elasticSettleTimerRef.current = 0;
    }
    const pageSurface = currentPageRef.current;
    if (!pageSurface) return;
    pageSurface.classList.remove('is-elastic-pulling', 'is-elastic-settling');
    pageSurface.style.removeProperty('transform');
  }, []);

  const resetElasticPull = useCallback(() => {
    elasticGestureRef.current = null;
    clearElasticPullStyles();
  }, [clearElasticPullStyles]);

  useEffect(() => {
    const handleFeedPinch = (event: Event) => {
      const { tile, active } = (event as CustomEvent<FeedPinchDetail>).detail;
      if (!active) {
        if (pinchTileRef.current === tile) pinchTileRef.current = null;
        return;
      }
      if (!contentRef.current?.contains(tile)) return;
      pinchTileRef.current = tile;
      cancelElasticTouchRef.current?.();
      resetElasticPull();
      const gesture = gestureRef.current;
      gestureRef.current = null;
      if (gesture && contentRef.current.hasPointerCapture(gesture.pointerId)) {
        contentRef.current.releasePointerCapture(gesture.pointerId);
      }
      if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = 0;
      const stage = stageRef.current;
      if (stage) {
        stage.classList.remove('is-dragging', 'is-settling');
        stage.style.transform = 'translate3d(0, 0, 0)';
      }
    };
    document.addEventListener(FEED_PINCH_EVENT, handleFeedPinch);
    return () => {
      document.removeEventListener(FEED_PINCH_EVENT, handleFeedPinch);
      pinchTileRef.current = null;
    };
  }, [resetElasticPull]);

  const settleElasticPull = useCallback(() => {
    const gesture = elasticGestureRef.current;
    elasticGestureRef.current = null;
    if (!gesture?.isActive) return;

    const pageSurface = currentPageRef.current;
    if (!pageSurface) return;
    pageSurface.classList.remove('is-elastic-pulling');
    pageSurface.classList.add('is-elastic-settling');
    pageSurface.style.transform = 'translate3d(0, 0, 0)';
    elasticSettleTimerRef.current = window.setTimeout(
      clearElasticPullStyles,
      ELASTIC_PULL_SETTLE_MS + 80
    );
  }, [clearElasticPullStyles]);

  const setStageOffset = useCallback((offset: number, shouldSettle = false) => {
    const stage = stageRef.current;
    if (!stage) return;
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    stage.classList.toggle('is-settling', shouldSettle);
    stage.classList.toggle('is-dragging', !shouldSettle && offset !== 0);
    animationFrameRef.current = window.requestAnimationFrame(() => {
      if (stageRef.current) stageRef.current.style.transform = `translate3d(${offset}px, 0, 0)`;
      animationFrameRef.current = 0;
    });
  }, []);

  const beginRouteHandoff = useCallback((destination: MainTab) => {
    pendingDestinationRef.current = null;
    sourcePageElementRef.current = currentPageRef.current?.firstElementChild ?? null;
    setHandoff({ tab: destination, isRevealing: false });
    handoffFrameRef.current = window.requestAnimationFrame(() => {
      handoffFrameRef.current = window.requestAnimationFrame(() => {
        handoffFrameRef.current = 0;
        navigate(destination.path);
      });
    });
  }, [navigate]);

  useLayoutEffect(() => {
    resetElasticPull();
    if (animationFrameRef.current) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = 0;
    }
    gestureRef.current = null;
    const stage = stageRef.current;
    if (stage) {
      stage.classList.remove('is-dragging', 'is-settling');
      stage.style.transform = 'translate3d(0, 0, 0)';
    }
  }, [location.pathname, resetElasticPull]);

  useEffect(() => {
    const touchSurfaceCandidate = contentRef.current;
    if (!touchSurfaceCandidate || !isAndroidTouchDevice()) return;
    const touchSurface = touchSurfaceCandidate;

    const rootElement = document.documentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    rootElement.classList.add('has-android-elastic-pull');

    function removeTrackedTouchListeners() {
      touchSurface.removeEventListener('touchmove', handleTouchMove);
      touchSurface.removeEventListener('touchend', handleTouchEnd);
      touchSurface.removeEventListener('touchcancel', handleTouchCancel);
    }
    // A valid media pinch owns the gesture before its captured touchmove
    // reaches this surface; discard rather than animate the old pull back.
    cancelElasticTouchRef.current = removeTrackedTouchListeners;

    function abandonElasticPull() {
      elasticGestureRef.current = null;
      removeTrackedTouchListeners();
    }

    function activateElasticPull(
      gesture: ElasticPullGesture,
      touch: Touch,
      movementY: number
    ) {
      const pageSurface = currentPageRef.current;
      if (!pageSurface) {
        abandonElasticPull();
        return false;
      }

      let carriedOffset = 0;
      if (pageSurface.classList.contains('is-elastic-settling')) {
        carriedOffset = getRenderedTranslateY(pageSurface);
        if (elasticSettleTimerRef.current) {
          window.clearTimeout(elasticSettleTimerRef.current);
          elasticSettleTimerRef.current = 0;
        }
        pageSurface.style.transform = `translate3d(0, ${carriedOffset.toFixed(2)}px, 0)`;
        pageSurface.classList.remove('is-elastic-settling');
      }

      const carriedDistance = getElasticPullDistance(carriedOffset);
      const elasticStartY = gesture.elasticStartY ?? touch.clientY - Math.max(0, movementY);
      gesture.elasticStartY = elasticStartY - carriedDistance;
      gesture.isActive = true;
      gestureRef.current = null;
      pageSurface.classList.add('is-elastic-pulling');
      return true;
    }

    function handleTouchMove(event: TouchEvent) {
      if (pinchTileRef.current) return;
      const gesture = elasticGestureRef.current;
      if (!gesture) return;
      if (event.touches.length !== 1) {
        settleElasticPull();
        removeTrackedTouchListeners();
        return;
      }

      const touch = findTouch(event.touches, gesture.touchIdentifier);
      if (!touch) {
        abandonElasticPull();
        return;
      }
      const deltaX = touch.clientX - gesture.startX;
      const deltaY = touch.clientY - gesture.startY;
      const movementY = touch.clientY - gesture.lastY;
      gesture.lastY = touch.clientY;

      if (!gesture.axis) {
        if (Math.hypot(deltaX, deltaY) < ELASTIC_PULL_INTENT_THRESHOLD) return;
        if (Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
          abandonElasticPull();
          return;
        }
        if (Math.abs(deltaY) < Math.abs(deltaX) * 1.15) return;
        gesture.axis = 'y';
        gestureRef.current = null;
      }

      if (!gesture.isActive) {
        const nestedScrollCanConsume = canNestedScrollConsumePull(gesture.verticalScrollOwners);
        if (!isRootScrollAtTop() || nestedScrollCanConsume || movementY <= 0) {
          gesture.elasticStartY = null;
          return;
        }
        if (gesture.elasticStartY === null) {
          gesture.elasticStartY = touch.clientY - movementY;
        }
        if (!activateElasticPull(gesture, touch, movementY)) return;
      }

      if (event.cancelable) event.preventDefault();
      const pullDistance = Math.max(0, touch.clientY - (gesture.elasticStartY ?? touch.clientY));
      const offset = getElasticPullOffset(pullDistance);
      if (currentPageRef.current) {
        currentPageRef.current.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
      }
    }

    function handleTouchEnd(event: TouchEvent) {
      const gesture = elasticGestureRef.current;
      if (!gesture || !findTouch(event.changedTouches, gesture.touchIdentifier)) return;
      settleElasticPull();
      removeTrackedTouchListeners();
    }

    function handleTouchCancel() {
      settleElasticPull();
      removeTrackedTouchListeners();
    }

    const handleTouchStart = (event: TouchEvent) => {
      if (
        reducedMotion.matches
        || pinchTileRef.current
        || event.touches.length !== 1
        || elasticGestureRef.current
        || pendingDestinationRef.current
        || handoffActiveRef.current
        || document.querySelector('[role="dialog"][aria-modal="true"]')
      ) {
        return;
      }

      const verticalScrollOwners = getNestedVerticalScrollOwners(event.target, touchSurface);
      if (!verticalScrollOwners) return;
      const touch = event.touches.item(0);
      if (!touch) return;
      const canNestedScroll = canNestedScrollConsumePull(verticalScrollOwners);
      elasticGestureRef.current = {
        touchIdentifier: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        lastY: touch.clientY,
        axis: null,
        elasticStartY: isRootScrollAtTop() && !canNestedScroll ? touch.clientY : null,
        verticalScrollOwners,
        isActive: false
      };
      touchSurface.addEventListener('touchmove', handleTouchMove, { passive: false });
      touchSurface.addEventListener('touchend', handleTouchEnd, { passive: true });
      touchSurface.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    };

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      if (!event.matches) return;
      resetElasticPull();
      removeTrackedTouchListeners();
    };

    const handleOrientationChange = () => {
      resetElasticPull();
      removeTrackedTouchListeners();
    };

    touchSurface.addEventListener('touchstart', handleTouchStart, { passive: true });
    reducedMotion.addEventListener('change', handleReducedMotionChange);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      cancelElasticTouchRef.current = null;
      touchSurface.removeEventListener('touchstart', handleTouchStart);
      removeTrackedTouchListeners();
      reducedMotion.removeEventListener('change', handleReducedMotionChange);
      window.removeEventListener('orientationchange', handleOrientationChange);
      rootElement.classList.remove('has-android-elastic-pull');
      resetElasticPull();
    };
  }, [location.pathname, resetElasticPull, settleElasticPull]);

  useEffect(() => {
    if (!handoff || handoff.tab.path !== location.pathname || handoff.isRevealing) return;
    const revealWhenPainted = () => {
      revealFrameRef.current = window.requestAnimationFrame(() => {
        revealFrameRef.current = window.requestAnimationFrame(() => {
          revealFrameRef.current = 0;
          setHandoff((current) => {
            if (!current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              sourcePageElementRef.current = null;
              return null;
            }
            return { ...current, isRevealing: true };
          });
        });
      });
    };
    const destinationIsMounted = () => {
      const currentPage = currentPageRef.current?.firstElementChild;
      return Boolean(currentPage && currentPage !== sourcePageElementRef.current);
    };
    const observer = new MutationObserver(() => {
      if (!destinationIsMounted()) return;
      observer.disconnect();
      revealWhenPainted();
    });
    if (destinationIsMounted()) revealWhenPainted();
    else if (currentPageRef.current) observer.observe(currentPageRef.current, { childList: true });
    return () => {
      observer.disconnect();
      if (revealFrameRef.current) window.cancelAnimationFrame(revealFrameRef.current);
      revealFrameRef.current = 0;
    };
  }, [handoff, location.pathname]);

  useEffect(() => () => {
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    if (handoffFrameRef.current) window.cancelAnimationFrame(handoffFrameRef.current);
    if (revealFrameRef.current) window.cancelAnimationFrame(revealFrameRef.current);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (pinchTileRef.current) return;
    if (tabIndex < 0 || event.button !== 0 || shouldIgnoreSwipe(event.target, contentRef.current)) return;
    if (pendingDestinationRef.current || handoff) return;
    stageRef.current?.classList.remove('is-settling');
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocityX: 0,
      axis: null
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (pinchTileRef.current) return;
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    if (!gesture.axis && Math.hypot(deltaX, deltaY) >= 8) {
      gesture.axis = Math.abs(deltaX) > Math.abs(deltaY) * 1.15 ? 'x' : 'y';
    }
    if (gesture.axis !== 'x') return;
    event.preventDefault();
    const elapsed = Math.max(1, event.timeStamp - gesture.lastTime);
    const instantVelocity = (event.clientX - gesture.lastX) / elapsed;
    gesture.velocityX = gesture.velocityX * 0.35 + instantVelocity * 0.65;
    gesture.lastX = event.clientX;
    gesture.lastTime = event.timeStamp;
    const hasDestination = deltaX < 0 ? Boolean(nextTab) : Boolean(previousTab);
    setStageOffset(hasDestination ? deltaX : deltaX * 0.18);
  };

  const finishGesture = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (cancelled || gesture.axis !== 'x') {
      setStageOffset(0, true);
      return;
    }

    const deltaX = event.clientX - gesture.startX;
    const destination = deltaX < 0 ? nextTab : previousTab;
    const width = stageRef.current?.clientWidth ?? contentRef.current?.clientWidth ?? window.innerWidth;
    const distanceThreshold = Math.min(128, Math.max(72, width * 0.22));
    const shouldNavigate = Boolean(destination)
      && (Math.abs(deltaX) >= distanceThreshold || Math.abs(gesture.velocityX) >= 0.55);
    if (!shouldNavigate || !destination) {
      setStageOffset(0, true);
      return;
    }

    setStageOffset(deltaX < 0 ? -width : width, true);
    pendingDestinationRef.current = destination;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || Math.abs(deltaX) >= width - 2) beginRouteHandoff(destination);
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <main
        ref={contentRef}
        className="app-shell__content"
        id="main-content"
        tabIndex={-1}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => finishGesture(event)}
        onPointerCancel={(event) => finishGesture(event, true)}
      >
        <div
          ref={stageRef}
          className="app-tab-swipe__stage"
          onTransitionEnd={(event) => {
            if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
            const destination = pendingDestinationRef.current;
            if (destination) beginRouteHandoff(destination);
          }}
        >
          {previousTab ? <TabPreview tab={previousTab} side="previous" /> : null}
          <div
            ref={currentPageRef}
            className="app-tab-swipe__current"
            onTransitionEnd={(event) => {
              if (
                event.target === event.currentTarget
                && event.propertyName === 'transform'
                && event.currentTarget.classList.contains('is-elastic-settling')
              ) {
                clearElasticPullStyles();
              }
            }}
          >
            <UNSAFE_LocationContext.Provider value={isQuickCreateOpen && quickCreateBackgroundRef.current.location.pathname === location.pathname
              ? quickCreateBackgroundRef.current
              : routeLocationContext}>
              <Outlet />
            </UNSAFE_LocationContext.Provider>
          </div>
          {nextTab ? <TabPreview tab={nextTab} side="next" /> : null}
        </div>
        {handoff ? (
          <div
            className={`app-tab-swipe__handoff${handoff.isRevealing ? ' is-revealing' : ''}`}
            aria-hidden="true"
            onTransitionEnd={(event) => {
              if (event.target === event.currentTarget && event.propertyName === 'opacity' && handoff.isRevealing) {
                sourcePageElementRef.current = null;
                setHandoff(null);
              }
            }}
          >
            <TabDestination tab={handoff.tab} />
          </div>
        ) : null}
      </main>
      <BottomNavigation isQuickCreateOpen={isQuickCreateOpen} onQuickCreate={openQuickCreate} />
      <QuickCreateSheet
        isOpen={isQuickCreateOpen}
        isClosing={isQuickCreateClosing}
        onClose={closeQuickCreate}
        onExitComplete={finishQuickCreateExit}
        onAction={selectQuickCreateAction}
      />
    </div>
  );
}
