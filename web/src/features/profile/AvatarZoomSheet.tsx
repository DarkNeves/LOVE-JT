import { RotateCcw, X } from 'lucide-react';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react';

import { BottomSheet } from '../../components/common/BottomSheet';
import { getCloudinaryImageUrl } from '../../services/posts';
import { mediaZoomTransform } from '../../utils/mediaZoomTransform';

interface Point {
  x: number;
  y: number;
}

interface ImageTransform {
  scale: number;
  x: number;
  y: number;
}

interface PinchGesture {
  distance: number;
  scale: number;
  center: Point;
  origin: Point;
}

interface PanGesture {
  pointerId: number;
  start: Point;
  origin: Point;
}

const initialTransform: ImageTransform = { scale: 1, x: 0, y: 0 };

function distance(first: Point, second: Point) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function center(first: Point, second: Point) {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function AvatarZoomSheet({
  imageUrl,
  name,
  isOpen,
  onClose,
}: {
  imageUrl?: string | null;
  name?: string | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const pinchRef = useRef<PinchGesture | null>(null);
  const panRef = useRef<PanGesture | null>(null);
  const transformRef = useRef<ImageTransform>(initialTransform);
  const [transform, setTransform] = useState<ImageTransform>(initialTransform);

  const applyTransform = useCallback((next: ImageTransform) => {
    const viewport = viewportRef.current;
    const scale = clamp(next.scale, 1, 4);
    if (!viewport || scale <= 1) {
      transformRef.current = initialTransform;
      setTransform(initialTransform);
      return;
    }
    const maxX = viewport.clientWidth * (scale - 1) / 2;
    const maxY = viewport.clientHeight * (scale - 1) / 2;
    const constrained = {
      scale,
      x: clamp(next.x, -maxX, maxX),
      y: clamp(next.y, -maxY, maxY),
    };
    transformRef.current = constrained;
    setTransform(constrained);
  }, []);

  const reset = useCallback(() => applyTransform(initialTransform), [applyTransform]);

  useEffect(() => {
    if (isOpen) return;
    pointersRef.current.clear();
    pinchRef.current = null;
    panRef.current = null;
    reset();
  }, [isOpen, reset]);

  const relativeCenter = (first: Point, second: Point) => {
    const midpoint = center(first, second);
    const bounds = viewportRef.current?.getBoundingClientRect();
    return bounds
      ? { x: midpoint.x - bounds.left - bounds.width / 2, y: midpoint.y - bounds.top - bounds.height / 2 }
      : midpoint;
  };

  const beginPinch = () => {
    const points = [...pointersRef.current.values()];
    if (points.length < 2) return;
    pinchRef.current = {
      distance: Math.max(1, distance(points[0], points[1])),
      scale: transformRef.current.scale,
      center: relativeCenter(points[0], points[1]),
      origin: { x: transformRef.current.x, y: transformRef.current.y },
    };
    panRef.current = null;
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = { x: event.clientX, y: event.clientY };
    pointersRef.current.set(event.pointerId, point);
    if (pointersRef.current.size >= 2) {
      beginPinch();
      return;
    }
    panRef.current = {
      pointerId: event.pointerId,
      start: point,
      origin: { x: transformRef.current.x, y: transformRef.current.y },
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    if (points.length >= 2) {
      event.preventDefault();
      if (!pinchRef.current) beginPinch();
      const pinch = pinchRef.current;
      if (!pinch) return;
      const nextCenter = relativeCenter(points[0], points[1]);
      const nextScale = clamp(pinch.scale * distance(points[0], points[1]) / pinch.distance, 1, 4);
      const ratio = nextScale / pinch.scale;
      applyTransform({
        scale: nextScale,
        x: nextCenter.x - ratio * (pinch.center.x - pinch.origin.x),
        y: nextCenter.y - ratio * (pinch.center.y - pinch.origin.y),
      });
      return;
    }
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId || transformRef.current.scale <= 1) return;
    event.preventDefault();
    applyTransform({
      scale: transformRef.current.scale,
      x: pan.origin.x + event.clientX - pan.start.x,
      y: pan.origin.y + event.clientY - pan.start.y,
    });
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    pinchRef.current = null;
    const remaining = [...pointersRef.current.entries()][0];
    panRef.current = remaining
      ? {
        pointerId: remaining[0],
        start: remaining[1],
        origin: { x: transformRef.current.x, y: transformRef.current.y },
      }
      : null;
    if (!remaining && transformRef.current.scale <= 1.01) reset();
  };

  if (!imageUrl) return null;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={`Foto de perfil de ${name ?? 'seu amor'}`}
      className="avatar-zoom-sheet"
      backdropClassName="avatar-zoom-backdrop"
      motionPreset="profile"
    >
      <header>
        <div><span className="eyebrow">FOTO DE PERFIL</span><strong>{name ?? 'Seu amor'}</strong></div>
        <button type="button" onClick={onClose} aria-label="Fechar foto ampliada"><X /></button>
      </header>
      <div
        ref={viewportRef}
        data-custom-pinch="true"
        className="avatar-zoom-sheet__viewport"
        role="group"
        tabIndex={0}
        aria-label="Foto ampliável. Use mais e menos para ampliar, setas para mover e zero para redefinir."
        onKeyDown={(event) => {
          const current = transformRef.current;
          if (event.key === '+' || event.key === '=') applyTransform({ ...current, scale: current.scale + 0.25 });
          else if (event.key === '-') applyTransform({ ...current, scale: current.scale - 0.25 });
          else if (event.key === '0') reset();
          else if (event.key === 'ArrowLeft') applyTransform({ ...current, x: current.x - 20 });
          else if (event.key === 'ArrowRight') applyTransform({ ...current, x: current.x + 20 });
          else if (event.key === 'ArrowUp') applyTransform({ ...current, y: current.y - 20 });
          else if (event.key === 'ArrowDown') applyTransform({ ...current, y: current.y + 20 });
          else return;
          event.preventDefault();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onDoubleClick={reset}
      >
        <img
          src={getCloudinaryImageUrl(imageUrl, 'viewer')}
          alt={`Foto de perfil de ${name ?? 'seu amor'}`}
          draggable={false}
          style={{ transform: mediaZoomTransform(transform.x, transform.y, transform.scale) }}
        />
      </div>
      <footer>
        <span>{transform.scale > 1 ? `${Math.round(transform.scale * 100)}% · arraste para mover` : 'Use dois dedos para ampliar'}</span>
        {transform.scale > 1 ? <button type="button" onClick={reset}><RotateCcw />Redefinir</button> : null}
      </footer>
    </BottomSheet>
  );
}
