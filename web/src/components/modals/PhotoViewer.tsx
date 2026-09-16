import { AnimatePresence, motion } from 'framer-motion';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { getCloudinaryImageUrl } from '../../services/posts';

interface Point {
  x: number;
  y: number;
}

interface ViewerTransform extends Point {
  scale: number;
}

const SLIDE_GUTTER_PX = 12;

function syncViewerMetadataWidth(image: HTMLImageElement) {
  image.closest<HTMLElement>('.photo-viewer__media')?.style.setProperty(
    '--photo-viewer-caption-width',
    `${image.offsetWidth}px`
  );
}

interface PhotoViewerProps {
  isOpen: boolean;
  imageKey: string;
  imageUrl: string;
  alt: string;
  caption?: string | null;
  contextLabel?: string | null;
  previousImageUrl?: string;
  nextImageUrl?: string;
  previousImageKey?: string;
  nextImageKey?: string;
  previousCaption?: string | null;
  nextCaption?: string | null;
  previousContextLabel?: string | null;
  nextContextLabel?: string | null;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
  actions?: ReactNode;
  useOriginalSource?: boolean;
}

function distance(left: Point, right: Point) {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

function midpoint(left: Point, right: Point) {
  return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
}

export function PhotoViewer({
  isOpen,
  imageKey,
  imageUrl,
  alt,
  caption,
  contextLabel,
  previousImageUrl,
  nextImageUrl,
  previousImageKey,
  nextImageKey,
  previousCaption,
  nextCaption,
  previousContextLabel,
  nextContextLabel,
  onPrevious,
  onNext,
  onClose,
  actions,
  useOriginalSource = false
}: PhotoViewerProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const scaleLabelRef = useRef<HTMLSpanElement>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const frameRef = useRef(0);
  const swipeFrameRef = useRef(0);
  const swipeTimeoutRef = useRef(0);
  const readyUrlsRef = useRef(new Set<string>());
  const transformRef = useRef<ViewerTransform>({ x: 0, y: 0, scale: 1 });
  const boundsRef = useRef({
    viewportWidth: 0,
    viewportHeight: 0,
    viewportCenterX: 0,
    viewportCenterY: 0,
    imageWidth: 0,
    imageHeight: 0
  });
  const gestureRef = useRef<{
    startPoint?: Point;
    startPosition?: Point;
    pinchDistance?: number;
    pinchScale?: number;
    pinchMidpoint?: Point;
    swipeStart?: Point;
    swipeX?: number;
    swipeLastX?: number;
    swipeLastTime?: number;
    swipeVelocityX?: number;
    canSwipePrevious?: boolean;
    canSwipeNext?: boolean;
  }>({});
  const [settledScale, setSettledScale] = useState(1);

  const markImageReady = useCallback((url: string, image: HTMLImageElement) => {
    const mark = () => {
      if (image.naturalWidth > 0) readyUrlsRef.current.add(url);
    };
    if (typeof image.decode === 'function') void image.decode().then(mark).catch(mark);
    else mark();
  }, []);

  const applySwipe = useCallback((x: number, animate = false) => {
    if (!stageRef.current) return;
    const stage = stageRef.current;
    stage.classList.toggle('is-settling', animate);
    const hasDestination = x < 0
      ? Boolean(stage.querySelector('.photo-viewer__slide--next'))
      : x > 0 ? Boolean(stage.querySelector('.photo-viewer__slide--previous')) : true;
    const width = boundsRef.current.viewportWidth || viewportRef.current?.clientWidth || 1;
    const progress = hasDestination ? Math.min(1, Math.abs(x) / width) : 0;
    stage.style.setProperty('--photo-viewer-current-meta-opacity', `${1 - progress}`);
    stage.style.setProperty('--photo-viewer-previous-meta-opacity', `${x > 0 ? progress : 0}`);
    stage.style.setProperty('--photo-viewer-next-meta-opacity', `${x < 0 ? progress : 0}`);
    if (swipeFrameRef.current) window.cancelAnimationFrame(swipeFrameRef.current);
    swipeFrameRef.current = window.requestAnimationFrame(() => {
      swipeFrameRef.current = 0;
      if (stageRef.current) stageRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
    });
  }, []);

  const measureBounds = useCallback(() => {
    const viewport = viewportRef.current;
    const image = imageRef.current;
    if (!viewport || !image) return;
    const viewportRect = viewport.getBoundingClientRect();
    syncViewerMetadataWidth(image);
    boundsRef.current = {
      viewportWidth: viewportRect.width,
      viewportHeight: viewportRect.height,
      viewportCenterX: viewportRect.left + viewportRect.width / 2,
      viewportCenterY: viewportRect.top + viewportRect.height / 2,
      imageWidth: image.offsetWidth,
      imageHeight: image.offsetHeight
    };
  }, []);

  const clampTransform = useCallback((next: ViewerTransform) => {
    const scale = Math.max(1, Math.min(4, next.scale));
    if (scale <= 1) return { x: 0, y: 0, scale: 1 };
    const bounds = boundsRef.current;
    const maxX = Math.max(0, (bounds.imageWidth * scale - bounds.viewportWidth) / 2);
    const maxY = Math.max(0, (bounds.imageHeight * scale - bounds.viewportHeight) / 2);
    return {
      scale,
      x: Math.max(-maxX, Math.min(maxX, next.x)),
      y: Math.max(-maxY, Math.min(maxY, next.y))
    };
  }, []);

  const applyTransform = useCallback((next: ViewerTransform) => {
    const clamped = clampTransform(next);
    transformRef.current = clamped;
    if (frameRef.current) return clamped;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0;
      const current = transformRef.current;
      if (imageRef.current) {
        imageRef.current.style.transform = `translate3d(${current.x}px, ${current.y}px, 0) scale(${current.scale})`;
      }
      if (scaleLabelRef.current) scaleLabelRef.current.textContent = `${Math.round(current.scale * 100)}%`;
      viewportRef.current?.classList.toggle('is-zoomed', current.scale > 1);
    });
    return clamped;
  }, [clampTransform]);

  const reset = useCallback(() => {
    if (swipeTimeoutRef.current) {
      window.clearTimeout(swipeTimeoutRef.current);
      swipeTimeoutRef.current = 0;
    }
    pointersRef.current.clear();
    gestureRef.current = {};
    viewportRef.current?.classList.remove('is-interacting');
    if (swipeFrameRef.current) {
      window.cancelAnimationFrame(swipeFrameRef.current);
      swipeFrameRef.current = 0;
    }
    if (stageRef.current) {
      stageRef.current.classList.remove('is-settling');
      stageRef.current.style.transform = 'translate3d(0, 0, 0)';
      stageRef.current.style.setProperty('--photo-viewer-current-meta-opacity', '1');
      stageRef.current.style.setProperty('--photo-viewer-previous-meta-opacity', '0');
      stageRef.current.style.setProperty('--photo-viewer-next-meta-opacity', '0');
    }
    applyTransform({ x: 0, y: 0, scale: 1 });
    setSettledScale(1);
  }, [applyTransform]);

  const setZoom = useCallback((nextScale: number) => {
    measureBounds();
    viewportRef.current?.classList.remove('is-interacting');
    const current = transformRef.current;
    const next = applyTransform({ ...current, scale: nextScale });
    setSettledScale(next.scale);
  }, [applyTransform, measureBounds]);

  useLayoutEffect(() => {
    reset();
  }, [imageUrl, isOpen, reset]);

  useEffect(() => () => {
    if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
    if (swipeFrameRef.current) window.cancelAnimationFrame(swipeFrameRef.current);
    if (swipeTimeoutRef.current) window.clearTimeout(swipeTimeoutRef.current);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    [previousImageUrl, nextImageUrl].filter((url): url is string => Boolean(url)).forEach((url) => {
      if (readyUrlsRef.current.has(url)) return;
      const image = new Image();
      const mark = () => {
        if (!cancelled && image.naturalWidth > 0) readyUrlsRef.current.add(url);
      };
      image.onload = () => {
        if (typeof image.decode === 'function') void image.decode().then(mark).catch(mark);
        else mark();
      };
      image.src = getCloudinaryImageUrl(url, 'viewer');
    });
    return () => { cancelled = true; };
  }, [isOpen, nextImageUrl, previousImageUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const controls = Array.from(
        dialogRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
      );
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const settleAfterResize = () => {
      measureBounds();
      const next = applyTransform(transformRef.current);
      setSettledScale(next.scale);
    };
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', settleAfterResize, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', settleAfterResize);
      previousFocus?.focus();
    };
  }, [applyTransform, isOpen, measureBounds, onClose]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add('is-interacting');
    measureBounds();
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    if (points.length === 1) {
      gestureRef.current = {
        startPoint: points[0],
        startPosition: transformRef.current,
        ...(transformRef.current.scale <= 1 && {
          swipeStart: points[0],
          swipeX: 0,
          swipeLastX: points[0].x,
          swipeLastTime: event.timeStamp,
          swipeVelocityX: 0,
          canSwipePrevious: Boolean(previousImageUrl && onPrevious),
          canSwipeNext: Boolean(nextImageUrl && onNext)
        })
      };
    } else if (points.length === 2) {
      applySwipe(0);
      gestureRef.current = {
        startPosition: transformRef.current,
        pinchDistance: distance(points[0], points[1]),
        pinchScale: transformRef.current.scale,
        pinchMidpoint: midpoint(points[0], points[1])
      };
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    const gesture = gestureRef.current;
    if (
      points.length >= 2
      && gesture.pinchDistance
      && gesture.pinchScale
      && gesture.pinchMidpoint
      && gesture.startPosition
    ) {
      const currentMidpoint = midpoint(points[0], points[1]);
      const scale = gesture.pinchScale * (distance(points[0], points[1]) / gesture.pinchDistance);
      const ratio = scale / gesture.pinchScale;
      const center = { x: boundsRef.current.viewportCenterX, y: boundsRef.current.viewportCenterY };
      applyTransform({
        scale,
        x: currentMidpoint.x - center.x
          - (gesture.pinchMidpoint.x - center.x - gesture.startPosition.x) * ratio,
        y: currentMidpoint.y - center.y
          - (gesture.pinchMidpoint.y - center.y - gesture.startPosition.y) * ratio
      });
      return;
    }
    if (points.length === 1 && transformRef.current.scale <= 1 && gesture.swipeStart) {
      const deltaX = event.clientX - gesture.swipeStart.x;
      const deltaY = event.clientY - gesture.swipeStart.y;
      if (Math.abs(deltaX) < Math.abs(deltaY)) return;
      const canNavigate = deltaX < 0 ? gesture.canSwipeNext : gesture.canSwipePrevious;
      const swipeX = canNavigate ? deltaX : deltaX * 0.24;
      const elapsed = Math.max(1, event.timeStamp - (gesture.swipeLastTime ?? event.timeStamp));
      const instantVelocity = (event.clientX - (gesture.swipeLastX ?? event.clientX)) / elapsed;
      gesture.swipeVelocityX = (gesture.swipeVelocityX ?? 0) * 0.35 + instantVelocity * 0.65;
      gesture.swipeLastX = event.clientX;
      gesture.swipeLastTime = event.timeStamp;
      gesture.swipeX = swipeX;
      applySwipe(swipeX);
      return;
    }
    if (points.length === 1 && transformRef.current.scale > 1 && gesture.startPoint && gesture.startPosition) {
      applyTransform({
        scale: transformRef.current.scale,
        x: gesture.startPosition.x + event.clientX - gesture.startPoint.x,
        y: gesture.startPosition.y + event.clientY - gesture.startPoint.y
      });
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    pointersRef.current.delete(event.pointerId);
    const points = [...pointersRef.current.values()];
    if (points.length === 1) {
      gestureRef.current = { startPoint: points[0], startPosition: transformRef.current };
      return;
    }
    gestureRef.current = {};
    event.currentTarget.classList.remove('is-interacting');
    if (transformRef.current.scale <= 1 && gesture.swipeStart) {
      const swipeX = gesture.swipeX ?? 0;
      const distance = Math.abs(swipeX);
      const threshold = Math.min(64, Math.max(44, boundsRef.current.viewportWidth * 0.14));
      const velocityX = gesture.swipeVelocityX ?? 0;
      const intentionalFlick = distance >= 18 && swipeX * velocityX > 0 && Math.abs(velocityX) >= 0.38;
      const navigate = swipeX < 0 ? onNext : onPrevious;
      const destinationReady = swipeX < 0 ? gesture.canSwipeNext : gesture.canSwipePrevious;
      if ((distance >= threshold || intentionalFlick) && navigate && destinationReady) {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const slideTravel = boundsRef.current.viewportWidth + SLIDE_GUTTER_PX;
        applySwipe(swipeX < 0 ? -slideTravel : slideTravel, !reducedMotion);
        swipeTimeoutRef.current = window.setTimeout(() => {
          swipeTimeoutRef.current = 0;
          navigate();
        }, reducedMotion ? 0 : 210);
      } else {
        applySwipe(0, true);
      }
      return;
    }
    const current = transformRef.current;
    const next = applyTransform(current.scale <= 1.02 ? { x: 0, y: 0, scale: 1 } : current);
    setSettledScale(next.scale);
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setZoom(transformRef.current.scale + (event.deltaY < 0 ? 0.2 : -0.2));
  };

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  const visibleCaption = caption?.trim();
  const visiblePreviousCaption = (previousCaption === undefined ? caption : previousCaption)?.trim();
  const visibleNextCaption = (nextCaption === undefined ? caption : nextCaption)?.trim();
  const visiblePreviousContext = previousContextLabel === undefined ? contextLabel : previousContextLabel;
  const visibleNextContext = nextContextLabel === undefined ? contextLabel : nextContextLabel;
  const currentSource = useOriginalSource ? imageUrl : getCloudinaryImageUrl(imageUrl, 'viewer');
  const previousSource = previousImageUrl ? getCloudinaryImageUrl(previousImageUrl, 'viewer') : null;
  const nextSource = nextImageUrl ? getCloudinaryImageUrl(nextImageUrl, 'viewer') : null;
  const mediaClassName = (slideContext?: string | null, slideCaption?: string | null) => `photo-viewer__media${slideContext ? ' has-context' : ''}${slideCaption ? ' has-caption' : ''}`;
  const renderContext = (slideContext?: string | null) => slideContext ? (
    <div className="photo-viewer__context-anchor">
      <span className="photo-viewer__context">{slideContext}</span>
    </div>
  ) : null;
  const renderCaption = (slideCaption?: string | null) => slideCaption ? <p className="photo-viewer__caption">{slideCaption}</p> : null;

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          ref={dialogRef}
          className="photo-viewer"
          role="dialog"
          aria-modal="true"
          aria-label="Visualizador de foto"
          onMouseDown={closeFromBackdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <img className="photo-viewer__backdrop-image" src={currentSource} alt="" aria-hidden="true" />
          <div className="photo-viewer__shade" aria-hidden="true" />
          <div className="photo-viewer__toolbar">
            <button type="button" onClick={() => setZoom(transformRef.current.scale - 0.5)} aria-label="Diminuir zoom" disabled={settledScale <= 1}>
              <Minus />
            </button>
            <span ref={scaleLabelRef}>100%</span>
            <button type="button" onClick={() => setZoom(transformRef.current.scale + 0.5)} aria-label="Aumentar zoom" disabled={settledScale >= 4}>
              <Plus />
            </button>
            <button type="button" onClick={reset} aria-label="Redefinir zoom">
              <RotateCcw />
            </button>
          </div>
          <button ref={closeButtonRef} className="photo-viewer__close" type="button" onClick={onClose} aria-label="Fechar foto">
            <X />
          </button>
          <div className="photo-viewer__content">
            <div
              ref={viewportRef}
              className={`photo-viewer__viewport${settledScale > 1 ? ' is-zoomed' : ''}`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
              onDoubleClick={() => setZoom(transformRef.current.scale > 1 ? 1 : 2)}
            >
              <div ref={stageRef} className="photo-viewer__stage">
                {previousSource && previousImageUrl ? (
                  <div key={previousImageKey ?? previousImageUrl} className="photo-viewer__slide photo-viewer__slide--previous" aria-hidden="true">
                    <div className={mediaClassName(visiblePreviousContext, visiblePreviousCaption)}>
                      {renderContext(visiblePreviousContext)}
                      <img
                        className="photo-viewer__image"
                        src={previousSource}
                        alt=""
                        draggable={false}
                        decoding="async"
                        onLoad={(event) => {
                          markImageReady(previousImageUrl, event.currentTarget);
                          syncViewerMetadataWidth(event.currentTarget);
                        }}
                      />
                      {renderCaption(visiblePreviousCaption)}
                    </div>
                  </div>
                ) : null}
                <div key={imageKey} className="photo-viewer__slide photo-viewer__slide--current">
                  <div className={mediaClassName(contextLabel, visibleCaption)}>
                    {renderContext(contextLabel)}
                    <img
                      ref={imageRef}
                      className="photo-viewer__image"
                      src={currentSource}
                      alt={alt}
                      draggable={false}
                      decoding="async"
                      onLoad={(event) => {
                        markImageReady(imageUrl, event.currentTarget);
                        measureBounds();
                      }}
                    />
                    {renderCaption(visibleCaption)}
                  </div>
                </div>
                {nextSource && nextImageUrl ? (
                  <div key={nextImageKey ?? nextImageUrl} className="photo-viewer__slide photo-viewer__slide--next" aria-hidden="true">
                    <div className={mediaClassName(visibleNextContext, visibleNextCaption)}>
                      {renderContext(visibleNextContext)}
                      <img
                        className="photo-viewer__image"
                        src={nextSource}
                        alt=""
                        draggable={false}
                        decoding="async"
                        onLoad={(event) => {
                          markImageReady(nextImageUrl, event.currentTarget);
                          syncViewerMetadataWidth(event.currentTarget);
                        }}
                      />
                      {renderCaption(visibleNextCaption)}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
            {actions ? (
              <div className="photo-viewer__footer">
                {actions ? <div className="photo-viewer__actions">{actions}</div> : null}
              </div>
            ) : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
