import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import { Outlet, UNSAFE_LocationContext, useLocation, useNavigate, type Location } from 'react-router-dom';

import { BottomNavigation } from '../components/navigation/BottomNavigation';
import { MAIN_TABS, type MainTab } from '../components/navigation/mainTabs';
import { MainTabPage } from './MainTabPage';
import {
  QuickCreateSheet,
  type QuickCreateAction
} from '../features/create/CreateTogetherPage';
import { FEED_PINCH_EVENT, type FeedPinchDetail } from '../features/profile/ProfileFeedPinchZoom';

interface TabSlot { path: string; location: Location; }

interface SwipeGesture {
  source: 'touch' | 'pointer';
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  axis: 'x' | 'y' | null;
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
const SWIPE_INTENT_THRESHOLD = 8;
const SWIPE_AXIS_RATIO = 1.15;
const SWIPE_SETTLE_MS = 220;

interface SwipeContact {
  id: number;
  x: number;
  y: number;
  time: number;
}

function shouldIgnoreSwipe(target: EventTarget | null, root: HTMLElement | null) {
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!element || !root || !root.contains(element)) return true;
  if (element.closest('button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="dialog"], [inert], [data-tab-swipe-ignore], [data-custom-pinch="true"], .profile-feed-pinch-target, .calendar-month, .agenda-week-view, .agenda-day-view, .relationship-cards-carousel')) {
    return true;
  }

  let current: Element | null = element;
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

export function AppShell({ bootReady }: { bootReady: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  // Keep the sheet's query-only navigation out of the existing page's location
  // context, preserving its scroll effects, requests and component state.
  const routeLocationContext = useContext(UNSAFE_LocationContext);
  const quickCreateBackgroundRef = useRef(routeLocationContext);
  const contentRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const currentPageRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<SwipeGesture | null>(null);
  const touchSwipeHandlersRef = useRef<{
    start: (event: TouchEvent) => void;
    move: (event: TouchEvent) => void;
    end: (event: TouchEvent, cancelled: boolean) => void;
  } | null>(null);
  const animationFrameRef = useRef(0);
  const elasticGestureRef = useRef<ElasticPullGesture | null>(null);
  const elasticSettleTimerRef = useRef(0);
  const pinchTileRef = useRef<HTMLElement | null>(null);
  const cancelElasticTouchRef = useRef<(() => void) | null>(null);
  const pendingDestinationRef = useRef<MainTab | null>(null);
  const quickCreateExitRef = useRef<QuickCreateExit | null>(null);
  const quickCreateExitCompletedRef = useRef(false);
  const [tabSlots, setTabSlots] = useState<TabSlot[]>(() => MAIN_TABS.some((tab) => tab.path === location.pathname)
    ? [{ path: location.pathname, location }] : []);
  const activePathRef = useRef(location.pathname);
  const lastLocationRef = useRef(location);
  const scrollPositionsRef = useRef(new Map<string, number>());
  const slotCanvasesRef = useRef(new Map<string, HTMLDivElement>());
  const previewPathRef = useRef<string | null>(null);
  const settlingRef = useRef(false);
  const promotingRef = useRef(false);
  const stageOffsetRef = useRef(0);
  const settleTimerRef = useRef(0);
  const [isQuickCreateClosing, setIsQuickCreateClosing] = useState(false);
  const tabIndex = MAIN_TABS.findIndex((tab) => tab.path === location.pathname);
  const previousTab = tabIndex > 0 ? MAIN_TABS[tabIndex - 1] : null;
  const nextTab = tabIndex >= 0 && tabIndex < MAIN_TABS.length - 1 ? MAIN_TABS[tabIndex + 1] : null;
  const isQuickCreateOpen = new URLSearchParams(location.search).get('quick-create') === '1';
  const pageLocationContext = isQuickCreateOpen && quickCreateBackgroundRef.current.location.pathname === location.pathname
    ? quickCreateBackgroundRef.current : routeLocationContext;
  // A bounded pair: the active page and the last adjacent page, reused on return.
  const renderedSlots = tabIndex < 0 ? [] : tabSlots.some((slot) => slot.path === location.pathname)
    ? tabSlots : [{ path: location.pathname, location }, ...tabSlots.filter((slot) => slot.path === activePathRef.current).slice(0, 1)];

  const swipeBlocked = () => isQuickCreateOpen || isQuickCreateClosing || Boolean(
    document.querySelector('[role="dialog"], [aria-modal="true"], .profile-feed-route-layer, .settings-subpage-route-layer')
  );

  const cancelSwipe = useCallback(() => {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (gesture?.source === 'pointer' && contentRef.current?.hasPointerCapture(gesture.pointerId)) contentRef.current.releasePointerCapture(gesture.pointerId);
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = 0;
    window.clearTimeout(settleTimerRef.current);
    settlingRef.current = false;
    promotingRef.current = false;
    stageOffsetRef.current = 0;
    pendingDestinationRef.current = null;
    previewPathRef.current = null;
    const stage = stageRef.current;
    if (stage) {
      stage.classList.remove('is-dragging', 'is-settling');
      stage.style.transform = 'translate3d(0, 0, 0)';
    }
  }, []);

  const prepareNeighbor = (destination: MainTab) => {
    if (previewPathRef.current === destination.path) return;
    previewPathRef.current = destination.path;
    scrollPositionsRef.current.set(location.pathname, window.scrollY);
    setTabSlots((current) => {
      const active = current.find((slot) => slot.path === location.pathname) ?? { path: location.pathname, location };
      const neighbor = current.find((slot) => slot.path === destination.path) ?? {
        path: destination.path,
        location: { pathname: destination.path, search: '', hash: '', state: null, key: `swipe:${destination.path}` },
      };
      return [active, neighbor];
    });
    const canvas = slotCanvasesRef.current.get(destination.path);
    if (canvas) canvas.style.transform = `translate3d(0, ${window.scrollY - (scrollPositionsRef.current.get(destination.path) ?? 0)}px, 0)`;
  };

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
      cancelSwipe();
    };
    document.addEventListener(FEED_PINCH_EVENT, handleFeedPinch);
    return () => {
      document.removeEventListener(FEED_PINCH_EVENT, handleFeedPinch);
      pinchTileRef.current = null;
    };
  }, [cancelSwipe, resetElasticPull]);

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

  const setStageOffset = useCallback((offset: number, shouldSettle = false, onApplied?: () => void) => {
    const stage = stageRef.current;
    if (!stage) return;
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    if (shouldSettle) {
      // Establish the final drag sample once at release, so adding transition
      // and its endpoint cannot collapse into a single unanimated style update.
      stage.style.transform = `translate3d(${stageOffsetRef.current}px, 0, 0)`;
      stage.getBoundingClientRect();
    }
    stageOffsetRef.current = offset;
    stage.classList.toggle('is-settling', shouldSettle);
    stage.classList.toggle('is-dragging', !shouldSettle);
    animationFrameRef.current = window.requestAnimationFrame(() => {
      if (stageRef.current) stageRef.current.style.transform = `translate3d(${offset}px, 0, 0)`;
      animationFrameRef.current = 0;
      onApplied?.();
    });
  }, []);

  const finishSettling = useCallback(() => {
    if (!settlingRef.current) return;
    // A descendant's transition, or an obsolete transitioncancel/end, cannot
    // promote a new destination before the requested snap has been applied.
    if (animationFrameRef.current) return;
    if (promotingRef.current) return;
    window.clearTimeout(settleTimerRef.current);
    const destination = pendingDestinationRef.current;
    if (destination) {
      // Leave the snapped pair visible until the router's layout effect promotes
      // the existing keyed neighbor and resets the stage before the next paint.
      promotingRef.current = true;
      navigate(destination.path);
    } else {
      settlingRef.current = false;
      previewPathRef.current = null;
      stageRef.current?.classList.remove('is-dragging', 'is-settling');
    }
  }, [navigate]);

  // A URL promotion changes position/context, never the page's key or component.
  useLayoutEffect(() => {
    resetElasticPull();
    const previousPath = activePathRef.current;
    const previousLocation = lastLocationRef.current;
    activePathRef.current = location.pathname;
    if (tabIndex >= 0) {
      const previousIndex = MAIN_TABS.findIndex((tab) => tab.path === previousPath);
      setTabSlots((current) => {
        const active = current.find((slot) => slot.path === location.pathname) ?? { path: location.pathname, location };
        const retained = current.find((slot) => slot.path === previousPath && Math.abs(previousIndex - tabIndex) === 1);
        return [active, ...(retained ? [{ ...retained, location: previousLocation }] : [])];
      });
      if (previousPath !== location.pathname) window.scrollTo({ top: scrollPositionsRef.current.get(location.pathname) ?? 0, behavior: 'instant' });
    } else {
      setTabSlots([]);
    }
    // React has already changed the same slot's class from neighbor to current.
    // Reset its parent translation synchronously, with CSS transition removed.
    cancelSwipe();
    lastLocationRef.current = location;
  }, [location.pathname, cancelSwipe, resetElasticPull]);

  useLayoutEffect(() => { lastLocationRef.current = location; }, [location]);

  useEffect(() => {
    let surfaceWidth = contentRef.current?.clientWidth ?? window.innerWidth;
    const rememberScroll = () => {
      scrollPositionsRef.current.set(activePathRef.current, window.scrollY);
    };
    const abortGesture = () => cancelSwipe();
    const resizeSurface = () => {
      const nextWidth = contentRef.current?.clientWidth ?? window.innerWidth;
      // Mobile browser bars/keyboard can resize height during an ordinary drag.
      // Only a width change invalidates the horizontal snap geometry.
      if (Math.abs(nextWidth - surfaceWidth) <= 1) return;
      surfaceWidth = nextWidth;
      cancelSwipe();
    };
    window.addEventListener('scroll', rememberScroll, { passive: true });
    window.addEventListener('resize', resizeSurface);
    window.addEventListener('blur', abortGesture);
    return () => {
      window.removeEventListener('scroll', rememberScroll);
      window.removeEventListener('resize', resizeSurface);
      window.removeEventListener('blur', abortGesture);
      cancelSwipe();
    };
  }, [cancelSwipe]);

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
      const swipe = gestureRef.current;
      if (swipe?.source === 'touch') {
        if (swipe.axis === 'x') {
          abandonElasticPull();
          return;
        }
        // Share the swipe's intent decision instead of stealing a 4px prelude.
        if (swipe.axis === null) return;
      }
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
        || settlingRef.current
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

  const startSwipe = (contact: SwipeContact, source: SwipeGesture['source'], target: EventTarget | null) => {
    if (pinchTileRef.current || swipeBlocked() || tabIndex < 0 || settlingRef.current
      || gestureRef.current || shouldIgnoreSwipe(target, contentRef.current)) return;
    stageRef.current?.classList.remove('is-settling');
    scrollPositionsRef.current.set(location.pathname, window.scrollY);
    gestureRef.current = {
      source, pointerId: contact.id,
      startX: contact.x, startY: contact.y,
      lastX: contact.x, lastTime: contact.time,
      velocityX: 0, axis: null
    };
  };

  const moveSwipe = (contact: SwipeContact, preventDefault: () => void) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== contact.id) return;
    if (pinchTileRef.current || swipeBlocked()) { cancelSwipe(); return; }
    const deltaX = contact.x - gesture.startX;
    const deltaY = contact.y - gesture.startY;
    if (!gesture.axis && Math.hypot(deltaX, deltaY) >= SWIPE_INTENT_THRESHOLD) {
      if (Math.abs(deltaY) > Math.abs(deltaX) * SWIPE_AXIS_RATIO) gesture.axis = 'y';
      else if (Math.abs(deltaX) > Math.abs(deltaY) * SWIPE_AXIS_RATIO) {
        gesture.axis = 'x';
        if (gesture.source === 'pointer') contentRef.current?.setPointerCapture(contact.id);
        cancelElasticTouchRef.current?.();
        resetElasticPull();
      }
    }
    if (gesture.axis !== 'x') return;
    preventDefault();
    const elapsed = Math.max(1, contact.time - gesture.lastTime);
    const instantVelocity = (contact.x - gesture.lastX) / elapsed;
    gesture.velocityX = gesture.velocityX * 0.35 + instantVelocity * 0.65;
    gesture.lastX = contact.x;
    gesture.lastTime = contact.time;
    const destination = deltaX < 0 ? nextTab : previousTab;
    if (destination) prepareNeighbor(destination);
    const width = stageRef.current?.clientWidth ?? window.innerWidth;
    setStageOffset(destination ? Math.max(-width, Math.min(width, deltaX)) : deltaX * 0.18);
  };

  const settleSwipe = (offset: number, destination: MainTab | null) => {
    pendingDestinationRef.current = destination;
    settlingRef.current = true;
    promotingRef.current = false;
    window.clearTimeout(settleTimerRef.current);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = 0;
      const stage = stageRef.current;
      if (stage) {
        stage.classList.remove('is-dragging');
        stage.classList.add('is-settling');
        stage.style.transform = `translate3d(${offset}px, 0, 0)`;
      }
      finishSettling();
    } else {
      setStageOffset(offset, true, () => {
        // Start the fallback with the snap's paint, including after a hidden tab.
        settleTimerRef.current = window.setTimeout(finishSettling, SWIPE_SETTLE_MS + 80);
      });
    }
  };

  const endSwipe = (contact: SwipeContact, cancelled = false) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== contact.id) return;
    gestureRef.current = null;
    if (gesture.source === 'pointer' && contentRef.current?.hasPointerCapture(contact.id)) {
      contentRef.current.releasePointerCapture(contact.id);
    }
    if (gesture.axis !== 'x') return;
    if (cancelled) { settleSwipe(0, null); return; }
    const deltaX = contact.x - gesture.startX;
    const destination = deltaX < 0 ? nextTab : previousTab;
    const width = stageRef.current?.clientWidth ?? contentRef.current?.clientWidth ?? window.innerWidth;
    const distanceThreshold = Math.min(180, Math.max(56, width * 0.27));
    const releaseVelocity = gesture.velocityX * Math.exp(-Math.max(0, contact.time - gesture.lastTime) / 80);
    const shouldNavigate = Boolean(destination)
      && (Math.abs(deltaX) >= distanceThreshold || (Math.abs(deltaX) >= 32
        && Math.sign(releaseVelocity) === Math.sign(deltaX) && Math.abs(releaseVelocity) >= 0.55));
    if (!shouldNavigate || !destination) { settleSwipe(0, null); return; }
    prepareNeighbor(destination);
    settleSwipe(deltaX < 0 ? -width : width, destination);
  };

  const pointerContact = (event: ReactPointerEvent<HTMLElement>): SwipeContact => ({
    id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp
  });
  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    // Touch owns its native touch stream. Browsers may cancel its pointer stream
    // when a nested overflow container takes a pan, even with capture on main.
    if (event.pointerType === 'touch') return;
    if (!event.isPrimary) { cancelSwipe(); return; }
    if (event.button !== 0 || event.defaultPrevented) return;
    startSwipe(pointerContact(event), 'pointer', event.target);
  };
  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'touch' || gestureRef.current?.source !== 'pointer') return;
    if (event.defaultPrevented) return;
    moveSwipe(pointerContact(event), () => event.preventDefault());
  };
  const finishGesture = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    if (event.pointerType === 'touch' || gestureRef.current?.source !== 'pointer') return;
    endSwipe(pointerContact(event), cancelled);
  };

  touchSwipeHandlersRef.current = {
    start: (event) => {
      if (event.touches.length !== 1) { cancelSwipe(); return; }
      if (event.defaultPrevented) return;
      const touch = event.touches.item(0);
      if (touch) startSwipe({ id: touch.identifier, x: touch.clientX, y: touch.clientY, time: event.timeStamp }, 'touch', event.target);
    },
    move: (event) => {
      const gesture = gestureRef.current;
      if (gesture?.source !== 'touch') return;
      if (event.touches.length !== 1) { cancelSwipe(); return; }
      const touch = findTouch(event.touches, gesture.pointerId);
      if (!touch || event.defaultPrevented) return;
      moveSwipe({ id: touch.identifier, x: touch.clientX, y: touch.clientY, time: event.timeStamp }, () => {
        if (event.cancelable) event.preventDefault();
      });
    },
    end: (event, cancelled) => {
      const gesture = gestureRef.current;
      if (gesture?.source !== 'touch') return;
      const touch = findTouch(event.changedTouches, gesture.pointerId);
      if (!touch && !cancelled) return;
      endSwipe({ id: gesture.pointerId, x: touch?.clientX ?? gesture.lastX,
        y: touch?.clientY ?? gesture.startY, time: event.timeStamp }, cancelled);
    }
  };

  useEffect(() => {
    const surface = contentRef.current;
    if (!surface) return;
    const start = (event: TouchEvent) => touchSwipeHandlersRef.current?.start(event);
    const move = (event: TouchEvent) => touchSwipeHandlersRef.current?.move(event);
    const end = (event: TouchEvent) => touchSwipeHandlersRef.current?.end(event, false);
    const cancel = (event: TouchEvent) => touchSwipeHandlersRef.current?.end(event, true);
    // Capture arbitrates before the Android elastic listener. A non-passive
    // touchmove can retain horizontal intent while vertical scrolling stays native.
    surface.addEventListener('touchstart', start, { capture: true, passive: true });
    surface.addEventListener('touchmove', move, { capture: true, passive: false });
    surface.addEventListener('touchend', end, { capture: true, passive: true });
    surface.addEventListener('touchcancel', cancel, { capture: true, passive: true });
    return () => {
      surface.removeEventListener('touchstart', start, true);
      surface.removeEventListener('touchmove', move, true);
      surface.removeEventListener('touchend', end, true);
      surface.removeEventListener('touchcancel', cancel, true);
    };
  }, []);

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
        onLostPointerCapture={(event) => {
          if (gestureRef.current?.source === 'pointer' && gestureRef.current.pointerId === event.pointerId) finishGesture(event, true);
        }}
      >
        <div
          ref={stageRef}
          className="app-tab-swipe__stage"
          onTransitionEnd={(event) => {
            if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
            finishSettling();
          }}
        >
          {tabIndex >= 0 ? renderedSlots.map((slot) => {
            const active = slot.path === location.pathname;
            const slotIndex = MAIN_TABS.findIndex((tab) => tab.path === slot.path);
            const slotLocationContext = active ? pageLocationContext : {
              ...routeLocationContext!, location: slot.location,
            };
            return (
              <div
                key={slot.path}
                ref={(element) => {
                  if (active) currentPageRef.current = element;
                }}
                className={active ? 'app-tab-swipe__current' : `app-tab-swipe__neighbor app-tab-swipe__neighbor--${slotIndex < tabIndex ? 'previous' : 'next'}`}
                aria-hidden={active ? undefined : true}
                inert={active ? undefined : true}
                onTransitionEnd={(event) => {
                  if (active && event.target === event.currentTarget && event.propertyName === 'transform') clearElasticPullStyles();
                }}
              >
                <div
                  ref={(element) => {
                    if (element) slotCanvasesRef.current.set(slot.path, element);
                    else slotCanvasesRef.current.delete(slot.path);
                  }}
                  className="app-tab-swipe__page-content"
                  style={{ transform: active ? undefined : `translate3d(0, ${(scrollPositionsRef.current.get(location.pathname) ?? window.scrollY) - (scrollPositionsRef.current.get(slot.path) ?? 0)}px, 0)` }}
                >
                  <UNSAFE_LocationContext.Provider value={slotLocationContext}>
                    <MainTabPage path={slot.path} homeReady={active && bootReady} />
                  </UNSAFE_LocationContext.Provider>
                </div>
              </div>
            );
          }) : <div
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
            <UNSAFE_LocationContext.Provider value={pageLocationContext}>
              <Outlet />
            </UNSAFE_LocationContext.Provider>
          </div>}
        </div>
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
