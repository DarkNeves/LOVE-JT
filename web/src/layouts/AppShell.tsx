import { CalendarDays, Heart, Images, UserRound, type LucideIcon } from 'lucide-react';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';

import { BottomNavigation } from '../components/navigation/BottomNavigation';
import {
  QuickCreateSheet,
  type QuickCreateAction
} from '../features/create/CreateTogetherPage';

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
  const contentRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const currentPageRef = useRef<HTMLDivElement>(null);
  const sourcePageElementRef = useRef<Element | null>(null);
  const gestureRef = useRef<SwipeGesture | null>(null);
  const animationFrameRef = useRef(0);
  const handoffFrameRef = useRef(0);
  const revealFrameRef = useRef(0);
  const pendingDestinationRef = useRef<MainTab | null>(null);
  const pendingQuickCreateActionRef = useRef<QuickCreateAction | null>(null);
  const [handoff, setHandoff] = useState<SwipeHandoff | null>(null);
  const [isQuickCreateActionPending, setIsQuickCreateActionPending] = useState(false);
  const tabIndex = MAIN_TABS.findIndex((tab) => tab.path === location.pathname);
  const previousTab = tabIndex > 0 ? MAIN_TABS[tabIndex - 1] : null;
  const nextTab = tabIndex >= 0 && tabIndex < MAIN_TABS.length - 1 ? MAIN_TABS[tabIndex + 1] : null;
  const isQuickCreateOpen = new URLSearchParams(location.search).get('quick-create') === '1';

  const openQuickCreate = useCallback(() => {
    if (isQuickCreateOpen) return;
    const searchParams = new URLSearchParams(location.search);
    searchParams.set('quick-create', '1');
    navigate({
      pathname: location.pathname,
      search: `?${searchParams.toString()}`,
      hash: location.hash
    }, { state: location.state });
  }, [isQuickCreateOpen, location.hash, location.pathname, location.search, location.state, navigate]);

  const closeQuickCreate = useCallback(() => {
    if (isQuickCreateOpen) navigate(-1);
  }, [isQuickCreateOpen, navigate]);

  const selectQuickCreateAction = useCallback((action: QuickCreateAction) => {
    if (pendingQuickCreateActionRef.current) return;
    pendingQuickCreateActionRef.current = action;
    setIsQuickCreateActionPending(true);
    if (action === 'memory') navigate('/app/memories/new', { replace: true });
    else if (action === 'agenda') navigate('/app/agenda', { replace: true, state: { openComposer: true } });
    else navigate('/app/note', { replace: true });
  }, [navigate]);

  const finishQuickCreateExit = useCallback(() => {
    pendingQuickCreateActionRef.current = null;
    setIsQuickCreateActionPending(false);
  }, []);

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
  }, [location.pathname]);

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
          <div ref={currentPageRef} className="app-tab-swipe__current">
            <Outlet />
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
        isActionPending={isQuickCreateActionPending}
        onClose={closeQuickCreate}
        onExitComplete={finishQuickCreateExit}
        onAction={selectQuickCreateAction}
      />
    </div>
  );
}
