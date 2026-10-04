import { Minus, Plus, X } from 'lucide-react';
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef
} from 'react';

import { BottomSheet } from '../../components/common/BottomSheet';
import {
  coverFramingStyle,
  type CoverFraming,
  normalizeCoverFraming
} from './coverFraming';

interface Point {
  x: number;
  y: number;
}

interface PanGesture {
  pointerId: number;
  start: Point;
  frame: CoverFraming;
}

interface PinchGesture {
  distance: number;
  zoom: number;
}

interface CoverAdjustSheetProps {
  isOpen: boolean;
  previewUrl: string | null;
  initialFrame: CoverFraming;
  aspectRatio: number;
  onCancel: () => void;
  onConfirm: (frame: CoverFraming) => void;
  onExited: () => void;
}

function distance(first: Point, second: Point) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

export function CoverAdjustSheet({
  isOpen,
  previewUrl,
  initialFrame,
  aspectRatio,
  onCancel,
  onConfirm,
  onExited
}: CoverAdjustSheetProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const zoomInputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef(normalizeCoverFraming(initialFrame));
  const pointersRef = useRef(new Map<number, Point>());
  const panRef = useRef<PanGesture | null>(null);
  const pinchRef = useRef<PinchGesture | null>(null);
  const animationFrameRef = useRef(0);

  const applyFrame = useCallback((nextFrame: CoverFraming) => {
    const normalized = normalizeCoverFraming(nextFrame);
    frameRef.current = normalized;
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = window.requestAnimationFrame(() => {
      const image = imageRef.current;
      if (image) {
        const style = coverFramingStyle(normalized);
        image.style.objectPosition = String(style.objectPosition);
        image.style.transformOrigin = String(style.transformOrigin);
        image.style.transform = String(style.transform);
      }
      if (zoomInputRef.current) zoomInputRef.current.value = String(normalized.zoom);
      animationFrameRef.current = 0;
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    pointersRef.current.clear();
    panRef.current = null;
    pinchRef.current = null;
    applyFrame(initialFrame);
  }, [applyFrame, initialFrame, isOpen, previewUrl]);

  useEffect(() => () => {
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
  }, []);

  const beginPinch = () => {
    const points = [...pointersRef.current.values()];
    if (points.length < 2) return;
    pinchRef.current = {
      distance: Math.max(1, distance(points[0], points[1])),
      zoom: frameRef.current.zoom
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
      frame: frameRef.current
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
      applyFrame({
        ...frameRef.current,
        zoom: pinch.zoom * distance(points[0], points[1]) / pinch.distance
      });
      return;
    }

    const pan = panRef.current;
    const viewport = viewportRef.current;
    if (!pan || pan.pointerId !== event.pointerId || !viewport) return;
    event.preventDefault();
    const zoom = Math.max(1, frameRef.current.zoom);
    applyFrame({
      ...frameRef.current,
      x: pan.frame.x - ((event.clientX - pan.start.x) / Math.max(1, viewport.clientWidth)) * 100 / zoom,
      y: pan.frame.y - ((event.clientY - pan.start.y) / Math.max(1, viewport.clientHeight)) * 100 / zoom
    });
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    pinchRef.current = null;
    const remaining = [...pointersRef.current.entries()][0];
    panRef.current = remaining ? {
      pointerId: remaining[0],
      start: remaining[1],
      frame: frameRef.current
    } : null;
  };

  const safeAspectRatio = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 16 / 9;
  const viewportStyle = { aspectRatio: String(safeAspectRatio) } as CSSProperties;

  return (
    <BottomSheet
      isOpen={isOpen && Boolean(previewUrl)}
      onClose={onCancel}
      ariaLabel="Ajustar capa"
      className="cover-adjust-sheet"
      backdropClassName="cover-adjust-backdrop"
      motionPreset="profile"
      onExitComplete={onExited}
    >
      <span className="cover-adjust-sheet__handle" aria-hidden="true" />
      <header>
        <div><span className="eyebrow">FOTO DE CAPA</span><h2>Ajustar capa</h2></div>
        <button type="button" onClick={onCancel} aria-label="Cancelar ajuste da capa"><X /></button>
      </header>
      <div
        ref={viewportRef}
        data-custom-pinch="true"
        className="cover-adjust-sheet__viewport"
        role="group"
        tabIndex={0}
        aria-label="Posição da capa. Use as setas para ajustar a área visível."
        onKeyDown={(event) => {
          const frame = frameRef.current;
          if (event.key === 'ArrowLeft') applyFrame({ ...frame, x: frame.x - 5 });
          else if (event.key === 'ArrowRight') applyFrame({ ...frame, x: frame.x + 5 });
          else if (event.key === 'ArrowUp') applyFrame({ ...frame, y: frame.y - 5 });
          else if (event.key === 'ArrowDown') applyFrame({ ...frame, y: frame.y + 5 });
          else return;
          event.preventDefault();
        }}
        style={viewportStyle}
        onDragStart={(event) => event.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        {previewUrl ? <img ref={imageRef} src={previewUrl} style={coverFramingStyle(initialFrame)} alt="Prévia ajustável da nova capa" draggable={false} /> : null}
        <span className="cover-adjust-sheet__grid" aria-hidden="true"><i /><i /><i /><i /></span>
      </div>
      <p className="cover-adjust-sheet__hint">Arraste a foto para escolher a área visível. Use dois dedos ou o controle para ampliar.</p>
      <label className="cover-adjust-sheet__zoom">
        <Minus aria-hidden="true" />
        <span className="sr-only">Zoom da capa</span>
        <input
          ref={zoomInputRef}
          type="range"
          min="1"
          max="2.5"
          step="0.05"
          defaultValue={initialFrame.zoom}
          onInput={(event) => applyFrame({ ...frameRef.current, zoom: Number(event.currentTarget.value) })}
          aria-label="Zoom da capa"
        />
        <Plus aria-hidden="true" />
      </label>
      <footer>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancelar</button>
        <button type="button" className="button button--primary" onClick={() => onConfirm(frameRef.current)}>Usar foto</button>
      </footer>
    </BottomSheet>
  );
}
