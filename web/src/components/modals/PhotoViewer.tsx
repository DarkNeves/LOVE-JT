import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type ReactNode,
  type WheelEvent,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';

import {
  decodeImageElement,
  firstReadyImageSource,
  isImageReady,
  markImageReady,
  preloadImage,
  promotePreloadTask
} from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';

interface Point {
  x: number;
  y: number;
}

interface ViewerTransform extends Point {
  scale: number;
}

const SLIDE_GUTTER_PX = 12;
const IMAGE_CROSSFADE_MS = 120;

function isIOSWebKit() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

interface ViewerImageLayer {
  id: number;
  source: string;
  target: string;
  final: boolean;
  ready: boolean;
}

const ViewerImage = memo(function ViewerImage({
  source,
  fallbackSource,
  alt,
  imageRef,
  imageFrameRef,
  priority = false,
  loadSource = true,
  onReady
}: {
  source: string;
  fallbackSource?: string | null;
  alt: string;
  imageRef?: RefObject<HTMLImageElement | null>;
  imageFrameRef?: RefObject<HTMLDivElement | null>;
  priority?: boolean;
  loadSource?: boolean;
  onReady?: (image: HTMLImageElement, finalSource: boolean) => void;
}) {
  const initialFinalReady = isImageReady(source);
  const initialPreviewSource = initialFinalReady ? null : firstReadyImageSource([fallbackSource]);
  const initialSource = initialFinalReady ? source : initialPreviewSource;
  // On iOS, if no cached source is found, still mount an <img> with the
  // best available URL (fallback or source) so Safari starts loading
  // immediately instead of showing a blank placeholder.
  const iosWebKit = useMemo(isIOSWebKit, []);
  const iosImmediateSource = !initialSource && iosWebKit ? (fallbackSource || source) : null;
  const [visibleLayer, setVisibleLayer] = useState<ViewerImageLayer | null>(() => {
    if (initialSource) return {
      id: 0,
      source: initialSource,
      target: source,
      final: initialFinalReady,
      ready: true
    };
    if (iosImmediateSource) return {
      id: 0,
      source: iosImmediateSource,
      target: source,
      final: iosImmediateSource === source,
      ready: false
    };
    return null;
  });
  const [incomingLayer, setIncomingLayer] = useState<ViewerImageLayer | null>(null);
  const layerIdRef = useRef(0);
  const promotionTimeoutRef = useRef(0);
  const incomingImageRef = useRef<HTMLImageElement>(null);
  const promotingLayerRef = useRef(-1);
  const failedSourcesRef = useRef(new Set<string>());
  const reportedLayerRef = useRef(-1);
  const targetSourceRef = useRef(source);
  targetSourceRef.current = source;

  useLayoutEffect(() => {
    targetSourceRef.current = source;
    reportedLayerRef.current = -1;
    promotingLayerRef.current = -1;
    failedSourcesRef.current.delete(source);
    if (promotionTimeoutRef.current) {
      window.clearTimeout(promotionTimeoutRef.current);
      promotionTimeoutRef.current = 0;
    }
    setIncomingLayer(null);
    const finalReady = isImageReady(source);
    const readySource = finalReady ? source : firstReadyImageSource([fallbackSource]);
    if (readySource) {
      setVisibleLayer((current) => current?.target === source ? current : {
        id: ++layerIdRef.current,
        source: readySource,
        target: source,
        final: finalReady,
        ready: true
      });
    } else if (iosWebKit) {
      // No cached source available — render an <img> immediately with
      // the best URL so Safari starts its native HTTP load.  The layer
      // starts with ready=false; its onLoad handler will promote it.
      const immediateUrl = fallbackSource || source;
      setVisibleLayer((current) => {
        if (current?.target === source && current.source === immediateUrl) return current;
        return {
          id: ++layerIdRef.current,
          source: immediateUrl,
          target: source,
          final: immediateUrl === source,
          ready: false
        };
      });
    }
  }, [fallbackSource, iosWebKit, source]);

  useEffect(() => {
    let cancelled = false;
    if (incomingLayer || (visibleLayer?.target === source && visibleLayer.final)) return undefined;

    const queueNextLayer = async () => {
      // If the visible layer already shows a non-final source for the
      // current target, we only need the high-res upgrade.
      const needsUpgradeOnly = visibleLayer?.target === source && !visibleLayer.final;

      if (iosWebKit) {
        // On iOS the active image must never wait for the preload queue.
        // When we need the high-res upgrade, create an incoming layer
        // directly with the viewer source; Safari's native <img> will
        // load it.  Promote any existing preload task for this source.
        if (needsUpgradeOnly || priority) {
          if (failedSourcesRef.current.has(source)) return;
          promotePreloadTask(source);
          setIncomingLayer((current) => current ?? {
            id: ++layerIdRef.current,
            source,
            target: source,
            final: true,
            ready: false
          });
          return;
        }
        // Changing photo — try to show fallback first, then final.
        const nextSource = fallbackSource ?? source;
        const final = nextSource === source;
        if (failedSourcesRef.current.has(nextSource)) return;
        setIncomingLayer((current) => current ?? {
          id: ++layerIdRef.current,
          source: nextSource,
          target: source,
          final,
          ready: false
        });
        return;
      }

      // Non-iOS path (unchanged).
      const changingPhoto = visibleLayer?.target !== source;
      const readyPreview = changingPhoto
        ? firstReadyImageSource([fallbackSource])
        : null;
      const nextSource = readyPreview ?? source;
      const final = nextSource === source;
      if (failedSourcesRef.current.has(nextSource)) return;
      if (final && !priority && !loadSource && !isImageReady(nextSource)) return;

      const loaded = isImageReady(nextSource)
        || await preloadImage(nextSource, priority ? 'high' : final ? 'normal' : 'low');
      if (!loaded || cancelled || targetSourceRef.current !== source) return;
      setIncomingLayer((current) => current ?? {
        id: ++layerIdRef.current,
        source: nextSource,
        target: source,
        final,
        ready: false
      });
    };

    void queueNextLayer();

    return () => {
      cancelled = true;
    };
  }, [fallbackSource, incomingLayer, iosWebKit, loadSource, priority, source, visibleLayer]);

  useLayoutEffect(() => {
    if (
      !visibleLayer
      || visibleLayer.target !== source
      || reportedLayerRef.current === visibleLayer.id
    ) return;
    const image = imageRef?.current;
    if (!image?.complete || image.naturalWidth <= 0) return;
    reportedLayerRef.current = visibleLayer.id;
    onReady?.(image, visibleLayer.final);
  }, [imageRef, onReady, source, visibleLayer]);

  useEffect(() => () => {
    if (promotionTimeoutRef.current) window.clearTimeout(promotionTimeoutRef.current);
  }, []);

  const reportVisibleImageReady = (layer: ViewerImageLayer, image: HTMLImageElement) => {
    if (iosWebKit) {
      // iOS: if the image has valid dimensions, it is renderable.
      // Mark it ready synchronously so we never gate visibility on
      // an asynchronous decode promise.
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        markImageReady(layer.source);
        // If this layer was mounted with ready=false (direct URL mount),
        // promote it to ready so the skeleton/loading state disappears.
        if (!layer.ready) {
          setVisibleLayer((current) => current?.id === layer.id && !current.ready
            ? { ...current, ready: true }
            : current);
        }
        if (targetSourceRef.current === layer.target && reportedLayerRef.current !== layer.id) {
          reportedLayerRef.current = layer.id;
          onReady?.(image, layer.final);
        }
      }
      return;
    }
    void decodeImageElement(image, layer.source).then((loaded) => {
      if (
        !loaded
        || targetSourceRef.current !== layer.target
        || reportedLayerRef.current === layer.id
      ) return;
      reportedLayerRef.current = layer.id;
      onReady?.(image, layer.final);
    });
  };

  const promoteIncomingLayer = useCallback((layer: ViewerImageLayer, image: HTMLImageElement) => {
    if (promotingLayerRef.current === layer.id) return;
    promotingLayerRef.current = layer.id;
    const promote = () => {
      if (targetSourceRef.current !== layer.target) {
        if (promotingLayerRef.current === layer.id) promotingLayerRef.current = -1;
        return;
      }
      setIncomingLayer((current) => current?.id === layer.id ? { ...current, ready: true } : current);
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      promotionTimeoutRef.current = window.setTimeout(() => {
        promotionTimeoutRef.current = 0;
        if (targetSourceRef.current !== layer.target) return;
        setVisibleLayer({ ...layer, ready: true });
        setIncomingLayer((current) => current?.id === layer.id ? null : current);
      }, reducedMotion ? 0 : IMAGE_CROSSFADE_MS);
    };

    if (iosWebKit) {
      if (!image.complete || image.naturalWidth <= 0) {
        promotingLayerRef.current = -1;
        return;
      }
      void decodeImageElement(image, layer.source);
      promote();
      return;
    }

    void decodeImageElement(image, layer.source).then((loaded) => {
      if (!loaded) {
        if (promotingLayerRef.current === layer.id) promotingLayerRef.current = -1;
        return;
      }
      promote();
    });
  }, [iosWebKit]);

  useLayoutEffect(() => {
    if (!iosWebKit || !incomingLayer || incomingLayer.ready) return;
    const image = incomingImageRef.current;
    if (image?.complete && image.naturalWidth > 0) promoteIncomingLayer(incomingLayer, image);
  }, [incomingLayer, iosWebKit, promoteIncomingLayer]);

  return (
    <div ref={imageFrameRef} className={`photo-viewer__image-frame${visibleLayer?.ready !== false ? (visibleLayer ? ' is-ready' : '') : ''}`}>
      {!visibleLayer ? <span className="photo-viewer__image-placeholder" aria-hidden="true" /> : null}
      {visibleLayer ? (
        <img
          key={visibleLayer.id}
          ref={imageRef}
          className="photo-viewer__image photo-viewer__image--visible"
          src={visibleLayer.source}
          alt={visibleLayer.target === source ? alt : ''}
          aria-hidden={visibleLayer.target === source ? undefined : true}
          draggable={false}
          decoding="async"
          loading={priority || iosWebKit ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : iosWebKit ? 'high' : 'low'}
          onLoad={(event) => reportVisibleImageReady(visibleLayer, event.currentTarget)}
        />
      ) : null}
      {incomingLayer ? (
        <img
          key={incomingLayer.id}
          ref={incomingImageRef}
          className={`photo-viewer__image photo-viewer__image--incoming${incomingLayer.ready ? ' is-ready' : ''}`}
          src={incomingLayer.source}
          alt=""
          aria-hidden="true"
          draggable={false}
          decoding="async"
          loading={priority || iosWebKit ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : iosWebKit ? 'auto' : 'low'}
          onLoad={(event) => promoteIncomingLayer(incomingLayer, event.currentTarget)}
          onError={() => {
            failedSourcesRef.current.add(incomingLayer.source);
            if (promotingLayerRef.current === incomingLayer.id) promotingLayerRef.current = -1;
            setIncomingLayer((current) => current?.id === incomingLayer.id ? null : current);
          }}
        />
      ) : null}
    </div>
  );
});

function PhotoBlock({ children }: { children: ReactNode }) {
  const blockRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const block = blockRef.current;
    if (!block) return;
    let observedImage: HTMLImageElement | null = null;
    const updateCaptionWidth = () => {
      if (!observedImage?.offsetWidth) return;
      const width = `${observedImage.offsetWidth}px`;
      if (block.style.getPropertyValue('--photo-viewer-caption-width') !== width) {
        block.style.setProperty('--photo-viewer-caption-width', width);
      }
    };
    const resizeObserver = new ResizeObserver(updateCaptionWidth);
    const observeVisibleImage = () => {
      const image = block.querySelector<HTMLImageElement>('.photo-viewer__image--visible');
      if (image === observedImage) {
        updateCaptionWidth();
        return;
      }
      if (observedImage) resizeObserver.unobserve(observedImage);
      observedImage = image;
      if (observedImage) {
        resizeObserver.observe(observedImage);
        updateCaptionWidth();
      }
    };
    const mutationObserver = new MutationObserver(observeVisibleImage);
    mutationObserver.observe(block, {
      attributes: true,
      attributeFilter: ['class', 'src'],
      childList: true,
      subtree: true
    });
    observeVisibleImage();
    return () => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  return <div ref={blockRef} className="photo-viewer__photo-block">{children}</div>;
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
  const [, refreshNeighborReadiness] = useState(0);
  const iosWebKit = useMemo(isIOSWebKit, []);
  const preloadSession = useMemo(() => Symbol('photo-viewer-preload'), [imageKey, imageUrl, isOpen]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const imageFrameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const scaleLabelRef = useRef<HTMLSpanElement>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const transformFrameRef = useRef(0);
  const swipeFrameRef = useRef(0);
  const swipeTimeoutRef = useRef(0);
  const activePreloadSessionRef = useRef<symbol | null>(preloadSession);
  const backdropSessionStartedRef = useRef(false);
  const transformRef = useRef<ViewerTransform>({ x: 0, y: 0, scale: 1 });
  const boundsRef = useRef({
    viewportWidth: 0,
    viewportHeight: 0,
    viewportCenterX: 0,
    viewportCenterY: 0,
    imageCenterX: 0,
    imageCenterY: 0,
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
    const imageFrame = imageFrameRef.current;
    if (!viewport || !image || !imageFrame) return;
    const viewportRect = viewport.getBoundingClientRect();
    const imageFrameRect = imageFrame.getBoundingClientRect();
    const current = transformRef.current;
    boundsRef.current = {
      viewportWidth: viewportRect.width,
      viewportHeight: viewportRect.height,
      viewportCenterX: viewportRect.left + viewportRect.width / 2,
      viewportCenterY: viewportRect.top + viewportRect.height / 2,
      imageCenterX: imageFrameRect.left + imageFrameRect.width / 2 - current.x,
      imageCenterY: imageFrameRect.top + imageFrameRect.height / 2 - current.y,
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
    if (transformFrameRef.current) return clamped;
    transformFrameRef.current = window.requestAnimationFrame(() => {
      transformFrameRef.current = 0;
      const current = transformRef.current;
      if (imageFrameRef.current) {
        imageFrameRef.current.style.transform = `translate3d(${current.x}px, ${current.y}px, 0) scale(${current.scale})`;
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
    if (transformFrameRef.current) window.cancelAnimationFrame(transformFrameRef.current);
    if (swipeFrameRef.current) window.cancelAnimationFrame(swipeFrameRef.current);
    if (swipeTimeoutRef.current) window.clearTimeout(swipeTimeoutRef.current);
  }, []);

  useLayoutEffect(() => {
    activePreloadSessionRef.current = preloadSession;
    return () => {
      if (activePreloadSessionRef.current === preloadSession) activePreloadSessionRef.current = null;
    };
  }, [preloadSession]);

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
    if (iosWebKit) return;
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
    if (iosWebKit) return;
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
      event.preventDefault();
      const currentMidpoint = midpoint(points[0], points[1]);
      const scale = Math.max(1, Math.min(
        4,
        gesture.pinchScale * (distance(points[0], points[1]) / gesture.pinchDistance)
      ));
      const ratio = scale / gesture.pinchScale;
      const center = { x: boundsRef.current.imageCenterX, y: boundsRef.current.imageCenterY };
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
      event.preventDefault();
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
      event.preventDefault();
      applyTransform({
        scale: transformRef.current.scale,
        x: gesture.startPosition.x + event.clientX - gesture.startPoint.x,
        y: gesture.startPosition.y + event.clientY - gesture.startPoint.y
      });
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (iosWebKit) return;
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

  useEffect(() => {
    if (!isOpen || !iosWebKit) return undefined;
    const viewport = viewportRef.current;
    if (!viewport) return undefined;

    const syncTouches = (touches: TouchList) => {
      const activeIdentifiers = new Set<number>();
      for (let index = 0; index < touches.length; index += 1) {
        const touch = touches.item(index);
        if (!touch) continue;
        activeIdentifiers.add(touch.identifier);
        pointersRef.current.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
      }
      for (const identifier of pointersRef.current.keys()) {
        if (!activeIdentifiers.has(identifier)) pointersRef.current.delete(identifier);
      }
      return [...pointersRef.current.values()];
    };

    const startTouchGesture = (event: TouchEvent) => {
      event.preventDefault();
      viewport.classList.add('is-interacting');
      const viewportRect = viewport.getBoundingClientRect();
      boundsRef.current.viewportWidth = viewportRect.width;
      boundsRef.current.viewportHeight = viewportRect.height;
      boundsRef.current.viewportCenterX = viewportRect.left + viewportRect.width / 2;
      boundsRef.current.viewportCenterY = viewportRect.top + viewportRect.height / 2;
      measureBounds();
      const points = syncTouches(event.touches);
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
        return;
      }
      if (points.length >= 2) {
        applySwipe(0);
        gestureRef.current = {
          startPosition: transformRef.current,
          pinchDistance: distance(points[0], points[1]),
          pinchScale: transformRef.current.scale,
          pinchMidpoint: midpoint(points[0], points[1])
        };
      }
    };

    const moveTouchGesture = (event: TouchEvent) => {
      event.preventDefault();
      const points = syncTouches(event.touches);
      const gesture = gestureRef.current;
      if (
        points.length >= 2
        && gesture.pinchDistance
        && gesture.pinchScale
        && gesture.pinchMidpoint
        && gesture.startPosition
      ) {
        const currentMidpoint = midpoint(points[0], points[1]);
        const scale = Math.max(1, Math.min(
          4,
          gesture.pinchScale * (distance(points[0], points[1]) / gesture.pinchDistance)
        ));
        const ratio = scale / gesture.pinchScale;
        const center = { x: boundsRef.current.imageCenterX, y: boundsRef.current.imageCenterY };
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
        const point = points[0];
        const deltaX = point.x - gesture.swipeStart.x;
        const deltaY = point.y - gesture.swipeStart.y;
        if (Math.abs(deltaX) < Math.abs(deltaY)) return;
        const canNavigate = deltaX < 0 ? gesture.canSwipeNext : gesture.canSwipePrevious;
        const swipeX = canNavigate ? deltaX : deltaX * 0.24;
        const elapsed = Math.max(1, event.timeStamp - (gesture.swipeLastTime ?? event.timeStamp));
        const instantVelocity = (point.x - (gesture.swipeLastX ?? point.x)) / elapsed;
        gesture.swipeVelocityX = (gesture.swipeVelocityX ?? 0) * 0.35 + instantVelocity * 0.65;
        gesture.swipeLastX = point.x;
        gesture.swipeLastTime = event.timeStamp;
        gesture.swipeX = swipeX;
        applySwipe(swipeX);
        return;
      }
      if (points.length === 1 && transformRef.current.scale > 1 && gesture.startPoint && gesture.startPosition) {
        const point = points[0];
        applyTransform({
          scale: transformRef.current.scale,
          x: gesture.startPosition.x + point.x - gesture.startPoint.x,
          y: gesture.startPosition.y + point.y - gesture.startPoint.y
        });
      }
    };

    const finishTouchGesture = (event: TouchEvent, cancelled: boolean) => {
      event.preventDefault();
      const gesture = gestureRef.current;
      const points = syncTouches(event.touches);
      if (points.length >= 2) {
        gestureRef.current = {
          startPosition: transformRef.current,
          pinchDistance: distance(points[0], points[1]),
          pinchScale: transformRef.current.scale,
          pinchMidpoint: midpoint(points[0], points[1])
        };
        return;
      }
      if (points.length === 1) {
        gestureRef.current = { startPoint: points[0], startPosition: transformRef.current };
        return;
      }

      gestureRef.current = {};
      viewport.classList.remove('is-interacting');
      if (!cancelled && transformRef.current.scale <= 1 && gesture.swipeStart) {
        const swipeX = gesture.swipeX ?? 0;
        const swipeDistance = Math.abs(swipeX);
        const threshold = Math.min(64, Math.max(44, boundsRef.current.viewportWidth * 0.14));
        const velocityX = gesture.swipeVelocityX ?? 0;
        const intentionalFlick = swipeDistance >= 18
          && swipeX * velocityX > 0
          && Math.abs(velocityX) >= 0.38;
        const navigate = swipeX < 0 ? onNext : onPrevious;
        const destinationReady = swipeX < 0 ? gesture.canSwipeNext : gesture.canSwipePrevious;
        if ((swipeDistance >= threshold || intentionalFlick) && navigate && destinationReady) {
          const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const slideTravel = boundsRef.current.viewportWidth + SLIDE_GUTTER_PX;
          applySwipe(swipeX < 0 ? -slideTravel : slideTravel, !reducedMotion);
          swipeTimeoutRef.current = window.setTimeout(() => {
            swipeTimeoutRef.current = 0;
            navigate();
          }, reducedMotion ? 0 : 210);
          return;
        }
      }

      applySwipe(0, true);
      const current = transformRef.current;
      const next = applyTransform(current.scale <= 1.02 ? { x: 0, y: 0, scale: 1 } : current);
      setSettledScale(next.scale);
    };

    const cancelTouchGesture = (event: TouchEvent) => finishTouchGesture(event, true);
    const endTouchGesture = (event: TouchEvent) => finishTouchGesture(event, false);
    const listenerOptions: AddEventListenerOptions = { passive: false };
    viewport.addEventListener('touchstart', startTouchGesture, listenerOptions);
    viewport.addEventListener('touchmove', moveTouchGesture, listenerOptions);
    viewport.addEventListener('touchend', endTouchGesture, listenerOptions);
    viewport.addEventListener('touchcancel', cancelTouchGesture, listenerOptions);
    return () => {
      viewport.removeEventListener('touchstart', startTouchGesture, listenerOptions);
      viewport.removeEventListener('touchmove', moveTouchGesture, listenerOptions);
      viewport.removeEventListener('touchend', endTouchGesture, listenerOptions);
      viewport.removeEventListener('touchcancel', cancelTouchGesture, listenerOptions);
      pointersRef.current.clear();
    };
  }, [applySwipe, applyTransform, iosWebKit, isOpen, measureBounds, nextImageUrl, onNext, onPrevious, previousImageUrl]);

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
  const currentFallbackSource = useMemo(() => {
    if (useOriginalSource) return null;
    // Try to find the EXACT feed image URL already loaded in the browser.
    // firstReadyImageSource uses proportional Cloudinary key matching, so
    // it will find 'feed', 'feed-feature', or 'feed-cell' variants of the
    // same base image — whichever one was actually rendered in the feed.
    const feedSource = getCloudinaryImageUrl(imageUrl, 'feed');
    const feedCellSource = getCloudinaryImageUrl(imageUrl, 'feed-cell');
    const cached = firstReadyImageSource([feedSource, feedCellSource]);
    if (cached) return cached;
    // On iOS, if nothing is cached, return the smallest reasonable feed
    // variant URL. ViewerImage will mount it directly as an <img src> for
    // Safari to load natively — much smaller than the viewer 2000×3200.
    return iosWebKit ? feedCellSource : null;
  }, [imageKey, imageUrl, iosWebKit, useOriginalSource]);
  const backdropCandidate = currentFallbackSource ?? (isImageReady(currentSource) ? currentSource : null);
  const [backdropSource, setBackdropSource] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!isOpen) {
      backdropSessionStartedRef.current = false;
      setBackdropSource(null);
      return;
    }
    if (backdropSessionStartedRef.current) return;
    backdropSessionStartedRef.current = true;
    setBackdropSource(backdropCandidate);
  }, [backdropCandidate, isOpen]);
  const previousSource = previousImageUrl ? getCloudinaryImageUrl(previousImageUrl, 'viewer') : null;
  const nextSource = nextImageUrl ? getCloudinaryImageUrl(nextImageUrl, 'viewer') : null;
  const previousFallbackSource = previousImageUrl
    ? (firstReadyImageSource([
        getCloudinaryImageUrl(previousImageUrl, 'feed'),
        getCloudinaryImageUrl(previousImageUrl, 'feed-cell')
      ]) ?? (iosWebKit ? getCloudinaryImageUrl(previousImageUrl, 'feed-cell') : null))
    : null;
  const nextFallbackSource = nextImageUrl
    ? (firstReadyImageSource([
        getCloudinaryImageUrl(nextImageUrl, 'feed'),
        getCloudinaryImageUrl(nextImageUrl, 'feed-cell')
      ]) ?? (iosWebKit ? getCloudinaryImageUrl(nextImageUrl, 'feed-cell') : null))
    : null;
  const handleCurrentImageReady = useCallback((_image: HTMLImageElement, finalSource: boolean) => {
    if (activePreloadSessionRef.current !== preloadSession) return;
    measureBounds();
    if (!isOpen || !finalSource || iosWebKit) return;
    const sessionIsCurrent = () => activePreloadSessionRef.current === preloadSession;
    if (nextSource) {
      void preloadImage(nextSource, 'normal').then((loaded) => {
        if (!sessionIsCurrent()) return;
        if (loaded) refreshNeighborReadiness((version) => version + 1);
        if (previousSource) {
          void preloadImage(previousSource, 'low').then((previousLoaded) => {
            if (sessionIsCurrent() && previousLoaded) refreshNeighborReadiness((version) => version + 1);
          });
        }
      });
    } else if (previousSource) {
      void preloadImage(previousSource, 'low').then((loaded) => {
        if (sessionIsCurrent() && loaded) refreshNeighborReadiness((version) => version + 1);
      });
    }
  }, [iosWebKit, isOpen, measureBounds, nextSource, preloadSession, previousSource]);
  const mediaClassName = (slideContext?: string | null, slideCaption?: string | null) => `photo-viewer__media${slideContext ? ' has-context' : ''}${slideCaption ? ' has-caption' : ''}`;
  const renderContext = (slideContext?: string | null) => slideContext ? (
    <div className="photo-viewer__context-anchor">
      <span className="photo-viewer__context">{slideContext}</span>
    </div>
  ) : null;
  const renderCaption = (slideCaption?: string | null) => slideCaption ? <p className="photo-viewer__caption">{slideCaption}</p> : null;

  return createPortal(
    isOpen ? (
        <div
          ref={dialogRef}
          className={`photo-viewer${actions ? ' has-actions' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label="Visualizador de foto"
          onMouseDown={closeFromBackdrop}
        >
          {backdropSource ? <img className="photo-viewer__backdrop-image" src={backdropSource} alt="" aria-hidden="true" decoding="async" fetchPriority="low" /> : null}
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
                      <PhotoBlock>
                        <ViewerImage source={previousSource} fallbackSource={previousFallbackSource} alt="" loadSource={isImageReady(previousSource)} />
                        {renderCaption(visiblePreviousCaption)}
                      </PhotoBlock>
                    </div>
                  </div>
                ) : null}
                <div key="current" className="photo-viewer__slide photo-viewer__slide--current">
                  <div className={mediaClassName(contextLabel, visibleCaption)}>
                    {renderContext(contextLabel)}
                    <PhotoBlock>
                      <ViewerImage source={currentSource} fallbackSource={currentFallbackSource} alt={alt} imageRef={imageRef} imageFrameRef={imageFrameRef} priority onReady={handleCurrentImageReady} />
                      {renderCaption(visibleCaption)}
                    </PhotoBlock>
                  </div>
                </div>
                {nextSource && nextImageUrl ? (
                  <div key={nextImageKey ?? nextImageUrl} className="photo-viewer__slide photo-viewer__slide--next" aria-hidden="true">
                    <div className={mediaClassName(visibleNextContext, visibleNextCaption)}>
                      {renderContext(visibleNextContext)}
                      <PhotoBlock>
                        <ViewerImage source={nextSource} fallbackSource={nextFallbackSource} alt="" loadSource={isImageReady(nextSource)} />
                        {renderCaption(visibleNextCaption)}
                      </PhotoBlock>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          {actions ? (
            <div className="photo-viewer__actions-footer" onPointerDown={(event) => event.stopPropagation()}>
              <div className="photo-viewer__actions">{actions}</div>
            </div>
          ) : null}
        </div>
      ) : null,
    document.body
  );
}
