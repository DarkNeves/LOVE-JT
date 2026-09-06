import { AnimatePresence, motion } from 'framer-motion';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
  useEffect,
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

interface PhotoViewerProps {
  isOpen: boolean;
  imageUrl: string;
  alt: string;
  onClose: () => void;
  actions?: ReactNode;
}

function distance(left: Point, right: Point) {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

export function PhotoViewer({ isOpen, imageUrl, alt, onClose, actions }: PhotoViewerProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const gestureRef = useRef<{
    startPoint?: Point;
    startPosition?: Point;
    pinchDistance?: number;
    pinchScale?: number;
  }>({});
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState<Point>({ x: 0, y: 0 });

  const clampPosition = (next: Point, nextScale = scale) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || nextScale <= 1) return { x: 0, y: 0 };
    const maxX = (rect.width * (nextScale - 1)) / 2;
    const maxY = (rect.height * (nextScale - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, next.x)),
      y: Math.max(-maxY, Math.min(maxY, next.y))
    };
  };

  const setZoom = (nextScale: number) => {
    const clampedScale = Math.max(1, Math.min(4, nextScale));
    setScale(clampedScale);
    setPosition((current) => clampPosition(current, clampedScale));
  };

  const reset = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    pointersRef.current.clear();
    gestureRef.current = {};
  };

  useEffect(() => {
    reset();
  }, [imageUrl, isOpen]);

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
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      previousFocus?.focus();
    };
  }, [isOpen, onClose]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    if (points.length === 1) {
      gestureRef.current = {
        startPoint: points[0],
        startPosition: position
      };
    } else if (points.length === 2) {
      gestureRef.current.pinchDistance = distance(points[0], points[1]);
      gestureRef.current.pinchScale = scale;
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    if (points.length >= 2 && gestureRef.current.pinchDistance && gestureRef.current.pinchScale) {
      const ratio = distance(points[0], points[1]) / gestureRef.current.pinchDistance;
      setZoom(gestureRef.current.pinchScale * ratio);
      return;
    }
    if (points.length === 1 && scale > 1 && gestureRef.current.startPoint && gestureRef.current.startPosition) {
      setPosition(
        clampPosition({
          x: gestureRef.current.startPosition.x + event.clientX - gestureRef.current.startPoint.x,
          y: gestureRef.current.startPosition.y + event.clientY - gestureRef.current.startPoint.y
        })
      );
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    const points = [...pointersRef.current.values()];
    gestureRef.current = points.length === 1
      ? { startPoint: points[0], startPosition: position }
      : {};
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setZoom(scale + (event.deltaY < 0 ? 0.24 : -0.24));
  };

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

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
          <img className="photo-viewer__backdrop-image" src={getCloudinaryImageUrl(imageUrl, 'viewer')} alt="" aria-hidden="true" />
          <div className="photo-viewer__shade" aria-hidden="true" />
          <div className="photo-viewer__toolbar">
            <button type="button" onClick={() => setZoom(scale - 0.5)} aria-label="Diminuir zoom" disabled={scale <= 1}>
              <Minus />
            </button>
            <span>{Math.round(scale * 100)}%</span>
            <button type="button" onClick={() => setZoom(scale + 0.5)} aria-label="Aumentar zoom" disabled={scale >= 4}>
              <Plus />
            </button>
            <button type="button" onClick={reset} aria-label="Redefinir zoom">
              <RotateCcw />
            </button>
          </div>
          <button ref={closeButtonRef} className="photo-viewer__close" type="button" onClick={onClose} aria-label="Fechar foto">
            <X />
          </button>
          <div
            ref={viewportRef}
            className={`photo-viewer__viewport${scale > 1 ? ' is-zoomed' : ''}${actions ? ' has-actions' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
            onDoubleClick={() => setZoom(scale > 1 ? 1 : 2)}
          >
            <img
              className="photo-viewer__image"
              src={getCloudinaryImageUrl(imageUrl, 'viewer')}
              alt={alt}
              draggable={false}
              style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0) scale(${scale})` }}
            />
          </div>
          {actions ? <div className="photo-viewer__actions">{actions}</div> : null}
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
