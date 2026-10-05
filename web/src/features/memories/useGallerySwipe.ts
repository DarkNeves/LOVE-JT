import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';
import { isIOSDevice } from '../../utils/device';

export function gallerySwipeDirection(dx: number, velocity: number, width: number): -1 | 0 | 1 {
  if (Math.abs(dx) < Math.min(90, width * 0.22) && !(Math.abs(dx) > 12 && Math.abs(velocity) > 0.45 && Math.sign(dx) === Math.sign(velocity))) return 0;
  return dx < 0 ? 1 : -1;
}

/** Only the track transform changes during a drag; React commits on settling. */
export function useGallerySwipe(
  viewportRef: RefObject<HTMLDivElement | null>, trackRef: RefObject<HTMLDivElement | null>,
  index: number, count: number, active: boolean, reduced: boolean, onCommit: (index: number) => void,
) {
  const commitRef = useRef(onCommit);
  const navigateRef = useRef<(direction: -1 | 1) => void>(() => {});
  commitRef.current = onCommit;

  useLayoutEffect(() => {
    const viewport = viewportRef.current, track = trackRef.current;
    if (!viewport || !track) return;
    let width = viewport.clientWidth;
    const ios = isIOSDevice();
    let frame = 0, timer = 0, offset = 0;
    let settling: { direction: -1 | 0 | 1 } | null = null;
    let gesture: { id: number; source: 'touch' | 'mouse'; x: number; y: number; axis: 'x' | 'y' | null; samples: { x: number; time: number }[] } | null = null;
    let pinched = false;
    const translate = (x: number) => { track.style.transform = `translate3d(${-width + x}px, 0, 0)`; };
    const reset = () => {
      track.style.transition = 'none';
      track.classList.remove('is-dragging', 'is-settling');
      offset = 0; translate(0);
    };
    const hasNeighbor = (direction: number) => index + direction >= 0 && index + direction < count;
    const finish = () => {
      if (!settling) return;
      const direction = settling.direction; settling = null;
      window.clearTimeout(timer);
      if (direction) commitRef.current(index + direction);
      else reset();
    };
    const settle = (direction: -1 | 0 | 1) => {
      if (frame) window.cancelAnimationFrame(frame); frame = 0;
      if (!hasNeighbor(direction)) direction = 0;
      settling = { direction };
      const target = -direction * width;
      if (ios) {
        // Commit the final RAF sample before snapping; never measure during drag.
        translate(offset);
        track.getBoundingClientRect();
      }
      track.classList.remove('is-dragging'); track.classList.add('is-settling');
      const duration = reduced ? 0 : ios
        ? Math.round(Math.max(210, Math.min(290, 210 + Math.abs(target - offset) / Math.max(1, width) * 80)))
        : Math.round(Math.max(130, Math.min(210, 130 + Math.abs(target - offset) / Math.max(1, width) * 80)));
      track.style.transition = `transform ${duration}ms ${ios ? 'cubic-bezier(0.25, 0.8, 0.25, 1)' : 'cubic-bezier(0.22, 1, 0.36, 1)'}`;
      translate(target);
      if (!duration || Math.abs(target - offset) < 0.5) finish();
      else timer = window.setTimeout(finish, duration + 40);
    };
    const block = (event: Event) => { if (event.cancelable) event.preventDefault(); };
    const start = (id: number, source: 'touch' | 'mouse', x: number, y: number, time: number) => {
      if (!active || settling || viewport.classList.contains('is-zoomed')) return;
      gesture = { id, source, x, y, axis: null, samples: [{ x, time }] };
      track.style.transition = 'none';
    };
    const move = (x: number, y: number, time: number) => {
      if (!gesture) return;
      const dx = x - gesture.x, dy = y - gesture.y;
      if (!gesture.axis) {
        if (Math.hypot(dx, dy) < 6) return;
        gesture.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
      }
      if (gesture.axis !== 'x') return;
      gesture.samples.push({ x, time });
      while (gesture.samples.length > 2 && gesture.samples[1].time < time - 48) gesture.samples.shift();
      if (gesture.samples.length > 8) gesture.samples.shift();
      offset = hasNeighbor(dx < 0 ? 1 : -1) ? dx : dx * 0.22;
      offset = Math.max(-width, Math.min(width, offset));
      track.classList.add('is-dragging');
      if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; translate(offset); });
    };
    const end = (x: number, time: number, canceled = false) => {
      if (!gesture) return;
      const first = gesture.samples[0], last = gesture.samples[gesture.samples.length - 1];
      const elapsed = Math.max(1, time - first.time);
      const velocity = time - last.time > 80 ? 0 : (x - first.x) / elapsed;
      const direction = !canceled && gesture.axis === 'x' ? gallerySwipeDirection(x - gesture.x, velocity, width) : 0;
      gesture = null; settle(direction);
    };
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        pinched = true;
        if (gesture) end(gesture.x, event.timeStamp, true);
        return;
      }
      if (event.touches.length === 1 && !pinched) {
        const touch = event.touches[0]; start(touch.identifier, 'touch', touch.clientX, touch.clientY, event.timeStamp);
      }
    };
    const touchMove = (event: TouchEvent) => {
      if (!gesture || pinched || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (touch.identifier !== gesture.id) return;
      block(event); move(touch.clientX, touch.clientY, event.timeStamp);
    };
    const touchEnd = (event: TouchEvent) => {
      const touch = Array.from(event.changedTouches).find((item) => item.identifier === gesture?.id);
      if (touch) end(touch.clientX, event.timeStamp, event.type === 'touchcancel');
      if (!event.touches.length) pinched = false;
    };
    const pointerStart = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.button !== 0) return;
      start(event.pointerId, 'mouse', event.clientX, event.clientY, event.timeStamp);
      if (gesture?.source === 'mouse') { block(event); viewport.setPointerCapture(event.pointerId); }
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' && gesture?.source === 'mouse' && gesture.id === event.pointerId) move(event.clientX, event.clientY, event.timeStamp);
    };
    const pointerEnd = (event: PointerEvent) => {
      if (gesture?.source !== 'mouse' || gesture.id !== event.pointerId) return;
      end(event.clientX, event.timeStamp, event.type === 'pointercancel');
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    };
    const measure = () => {
      gesture = null; settling = null; window.clearTimeout(timer);
      width = viewport.clientWidth; reset();
    };
    const transitionEnd = (event: TransitionEvent) => { if (event.target === track && event.propertyName === 'transform') finish(); };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(viewport);
    navigateRef.current = (direction) => { if (active && !settling && !gesture && !viewport.classList.contains('is-zoomed') && hasNeighbor(direction)) settle(direction); };
    reset();
    const options = { passive: false };
    viewport.addEventListener('touchstart', touchStart, options);
    viewport.addEventListener('touchmove', touchMove, options);
    viewport.addEventListener('touchend', touchEnd, options);
    viewport.addEventListener('touchcancel', touchEnd, options);
    viewport.addEventListener('pointerdown', pointerStart);
    viewport.addEventListener('pointermove', pointerMove);
    viewport.addEventListener('pointerup', pointerEnd);
    viewport.addEventListener('pointercancel', pointerEnd);
    track.addEventListener('transitionend', transitionEnd);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.clearTimeout(timer); observer?.disconnect();
      if (gesture?.source === 'mouse' && viewport.hasPointerCapture(gesture.id)) viewport.releasePointerCapture(gesture.id);
      viewport.removeEventListener('touchstart', touchStart);
      viewport.removeEventListener('touchmove', touchMove);
      viewport.removeEventListener('touchend', touchEnd);
      viewport.removeEventListener('touchcancel', touchEnd);
      viewport.removeEventListener('pointerdown', pointerStart);
      viewport.removeEventListener('pointermove', pointerMove);
      viewport.removeEventListener('pointerup', pointerEnd);
      viewport.removeEventListener('pointercancel', pointerEnd);
      track.removeEventListener('transitionend', transitionEnd);
      navigateRef.current = () => {};
      reset();
    };
  }, [active, count, index, reduced, trackRef, viewportRef]);

  return useCallback((direction: -1 | 1) => navigateRef.current(direction), []);
}
