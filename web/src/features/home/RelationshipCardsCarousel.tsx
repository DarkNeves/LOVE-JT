import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  useState
} from 'react';

import type { AppUser } from '../../types/domain';
import { CoupleSummaryCard } from '../profile/CoupleSummaryCard';
import { PartnerProfileSheet } from '../profile/PartnerProfileSheet';
import { RelationshipCard } from './RelationshipCard';

interface RelationshipCardsCarouselProps {
  user?: AppUser | null;
  partner?: AppUser | null;
  relationshipStartDate?: string | null;
}

interface CardGesture {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  offset: number;
  axis: 'x' | 'y' | null;
}

interface PageMetrics {
  width: number;
  stride: number;
}

const HOME_RELATIONSHIP_CARD_STORAGE_KEY = 'love-jt/home-relationship-card-v1';

function isIOSWebKit() {
  if (typeof navigator === 'undefined' || typeof CSS === 'undefined') return false;
  const isIOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  return isIOSDevice && CSS.supports('-webkit-touch-callout', 'none');
}

function carouselStorageKey(userId?: string | null) {
  return `${HOME_RELATIONSHIP_CARD_STORAGE_KEY}:${userId ?? 'local'}`;
}

function readStoredCard(storageKey: string) {
  try {
    return window.localStorage.getItem(storageKey) === '1' ? 1 : 0;
  } catch {
    return 0;
  }
}

function storeCard(storageKey: string, index: number) {
  try {
    window.localStorage.setItem(storageKey, String(index));
  } catch {
    // The carousel remains usable when private browsing blocks storage.
  }
}

export function RelationshipCardsCarousel({
  user,
  partner,
  relationshipStartDate
}: RelationshipCardsCarouselProps) {
  const storageKey = carouselStorageKey(user?.user_id);
  const iosWebKit = isIOSWebKit();
  const [activeIndex, setActiveIndex] = useState(() => readStoredCard(storageKey));
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<CardGesture | null>(null);
  const pageMetricsRef = useRef<PageMetrics>({ width: 0, stride: 0 });
  const animationFrameRef = useRef(0);
  const activeIndexRef = useRef(activeIndex);
  const suppressClickRef = useRef(false);
  const [profileTarget, setProfileTarget] = useState<'self' | 'partner' | null>(null);

  const measurePages = useCallback(() => {
    const track = trackRef.current;
    const viewport = viewportRef.current;
    const firstSlide = track?.children.item(0) as HTMLElement | null;
    const secondSlide = track?.children.item(1) as HTMLElement | null;
    const firstRect = firstSlide?.getBoundingClientRect();
    const secondRect = secondSlide?.getBoundingClientRect();
    const width = firstRect?.width ?? viewport?.clientWidth ?? 0;
    const stride = firstRect && secondRect ? secondRect.left - firstRect.left : width;
    pageMetricsRef.current = { width, stride };
    return pageMetricsRef.current;
  }, []);

  const positionTrack = useCallback((index: number, offset = 0, settle = false) => {
    const track = trackRef.current;
    const metrics = pageMetricsRef.current.stride > 0 ? pageMetricsRef.current : measurePages();
    if (!track || !metrics.stride) return;
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    track.classList.toggle('is-settling', settle);
    track.classList.toggle('is-dragging', !settle && offset !== 0);
    animationFrameRef.current = window.requestAnimationFrame(() => {
      if (trackRef.current) {
        trackRef.current.style.transform = `translate3d(${(-index * metrics.stride) + offset}px, 0, 0)`;
      }
      animationFrameRef.current = 0;
    });
  }, [measurePages]);

  const selectCard = useCallback((index: number) => {
    const nextIndex = Math.max(0, Math.min(1, index));
    activeIndexRef.current = nextIndex;
    setActiveIndex(nextIndex);
    storeCard(storageKey, nextIndex);
    positionTrack(nextIndex, 0, true);
  }, [positionTrack, storageKey]);

  useLayoutEffect(() => {
    const storedIndex = readStoredCard(storageKey);
    activeIndexRef.current = storedIndex;
    setActiveIndex(storedIndex);
    const align = () => {
      measurePages();
      positionTrack(activeIndexRef.current);
    };
    align();
    window.addEventListener('resize', align);
    return () => {
      window.removeEventListener('resize', align);
      if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    };
  }, [measurePages, positionTrack, storageKey]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    trackRef.current?.classList.remove('is-settling');
    measurePages();
    suppressClickRef.current = false;
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocityX: 0,
      offset: 0,
      axis: null
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    if (!gesture.axis && Math.hypot(deltaX, deltaY) >= 8) {
      gesture.axis = Math.abs(deltaX) > Math.abs(deltaY) * 1.15 ? 'x' : 'y';
    }
    if (gesture.axis !== 'x') return;

    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    const elapsed = Math.max(1, event.timeStamp - gesture.lastTime);
    const instantVelocity = (event.clientX - gesture.lastX) / elapsed;
    gesture.velocityX = gesture.velocityX * 0.35 + instantVelocity * 0.65;
    gesture.lastX = event.clientX;
    gesture.lastTime = event.timeStamp;

    const isPullingPastStart = activeIndexRef.current === 0 && deltaX > 0;
    const isPullingPastEnd = activeIndexRef.current === 1 && deltaX < 0;
    gesture.offset = isPullingPastStart || isPullingPastEnd ? deltaX * 0.2 : deltaX;
    suppressClickRef.current = Math.abs(gesture.offset) > 6;
    positionTrack(activeIndexRef.current, gesture.offset);
  };

  const finishGesture = (event: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (cancelled || gesture.axis !== 'x') {
      positionTrack(activeIndexRef.current, 0, true);
      return;
    }

    const direction = gesture.offset < 0 ? 1 : -1;
    const nextIndex = activeIndexRef.current + direction;
    const width = pageMetricsRef.current.width || measurePages().width || window.innerWidth;
    const distanceThreshold = Math.min(104, Math.max(56, width * 0.24));
    const hasDestination = nextIndex >= 0 && nextIndex <= 1;
    const hasDistance = Math.abs(gesture.offset) >= distanceThreshold;
    const hasVelocity = Math.abs(gesture.offset) >= 14
      && gesture.offset * gesture.velocityX > 0
      && Math.abs(gesture.velocityX) >= 0.45;
    if (hasDestination && (hasDistance || hasVelocity)) selectCard(nextIndex);
    else positionTrack(activeIndexRef.current, 0, true);
  };

  return (
    <>
      <section className={`relationship-cards-carousel${iosWebKit ? ' is-ios-webkit' : ''}`} aria-label="Cards do relacionamento" data-tab-swipe-ignore>
        <div
          ref={viewportRef}
          className="relationship-cards-carousel__viewport"
          onDragStart={(event) => event.preventDefault()}
          onClickCapture={(event) => {
            if (!suppressClickRef.current) return;
            event.preventDefault();
            event.stopPropagation();
            suppressClickRef.current = false;
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishGesture(event)}
          onPointerCancel={(event) => finishGesture(event, true)}
        >
          <div
            ref={trackRef}
            className="relationship-cards-carousel__track"
            onTransitionEnd={(event) => {
              if (event.target === event.currentTarget && event.propertyName === 'transform') {
                event.currentTarget.classList.remove('is-settling');
              }
            }}
          >
            <div className="relationship-cards-carousel__slide" aria-hidden={activeIndex !== 0} inert={activeIndex !== 0}>
              <RelationshipCard relationshipStartDate={relationshipStartDate} />
            </div>
            <div className="relationship-cards-carousel__slide" aria-hidden={activeIndex !== 1} inert={activeIndex !== 1}>
              <CoupleSummaryCard
                user={user}
                partner={partner}
                relationshipStartDate={relationshipStartDate}
                titleId="home-couple-summary-title"
                onSelectProfile={setProfileTarget}
              />
            </div>
          </div>
        </div>

        <div className="relationship-cards-carousel__navigation">
          <div className="relationship-cards-carousel__dots" role="group" aria-label={`Card ${activeIndex + 1} de 2`}>
            <button type="button" className={activeIndex === 0 ? 'is-active' : ''} onClick={() => selectCard(0)} aria-label="Mostrar tempo juntos" aria-current={activeIndex === 0 ? 'true' : undefined} />
            <button type="button" className={activeIndex === 1 ? 'is-active' : ''} onClick={() => selectCard(1)} aria-label="Mostrar card do casal" aria-current={activeIndex === 1 ? 'true' : undefined} />
          </div>
        </div>
      </section>

      <PartnerProfileSheet
        user={profileTarget === 'self' ? user : partner}
        isOwnProfile={profileTarget === 'self'}
        isOpen={profileTarget !== null}
        onClose={() => setProfileTarget(null)}
      />
    </>
  );
}
