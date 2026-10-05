import { type RefObject, useLayoutEffect, useRef } from 'react';

import { focalPinchTransform, touchGeometry, type PinchTransform } from '../../utils/pinchGeometry';
import { mediaZoomTransform } from '../../utils/mediaZoomTransform';

export function useMemoryViewerGestures(
  viewportRef: RefObject<HTMLDivElement | null>,
  imageRef: RefObject<HTMLImageElement | null>,
  active: boolean,
  navigation?: { photoId: string; onSwipe: (direction: -1 | 1) => void },
  resetKey?: string,
) {
  const swipeRef = useRef(navigation?.onSwipe);
  swipeRef.current = navigation?.onSwipe;
  const photoId = resetKey ?? navigation?.photoId;
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const image = imageRef.current;
    if (!viewport || !image || !active) return;
    let transform: PinchTransform = { x: 0, y: 0, scale: 1 };
    let frame = 0;
    let bounds = viewport.getBoundingClientRect();
    let imageWidth = image.offsetWidth;
    let imageHeight = image.offsetHeight;
    let pinch: { ids: [number, number]; initial: ReturnType<typeof touchGeometry>; start: PinchTransform } | null = null;
    let pan: { id: number; x: number; y: number; start: PinchTransform } | null = null;
    let mouseId: number | null = null;
    let swipe: { id: number; x: number; y: number } | null = null;
    let multiTouchSequence = false;
    const options = { passive: false };

    function render(next: PinchTransform) {
      const maxX = Math.max(0, (imageWidth * next.scale - viewport!.clientWidth) / 2);
      const maxY = Math.max(0, (imageHeight * next.scale - viewport!.clientHeight) / 2);
      transform = {
        scale: next.scale,
        x: next.scale === 1 ? 0 : Math.min(maxX, Math.max(-maxX, next.x)),
        y: next.scale === 1 ? 0 : Math.min(maxY, Math.max(-maxY, next.y)),
      };
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        image!.style.transform = mediaZoomTransform(transform.x, transform.y, transform.scale);
        viewport!.classList.toggle('is-zoomed', transform.scale > 1);
      });
    }

    function measure() {
      bounds = viewport!.getBoundingClientRect();
      // Fit the complete bitmap into the actual space between the controls.
      // client dimensions exclude the viewport's entrance scale animation.
      if (image!.naturalWidth > 0 && image!.naturalHeight > 0) {
        const fit = Math.min(1, viewport!.clientWidth / image!.naturalWidth, viewport!.clientHeight / image!.naturalHeight);
        imageWidth = image!.naturalWidth * fit;
        imageHeight = image!.naturalHeight * fit;
        image!.style.width = `${imageWidth}px`;
        image!.style.height = `${imageHeight}px`;
      } else {
        imageWidth = image!.offsetWidth;
        imageHeight = image!.offsetHeight;
      }
      render(transform);
    }

    function block(event: Event) {
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
    }

    function startTouches(event: TouchEvent) {
      block(event);
      measure();
      pinch = null;
      pan = null;
      swipe = null;
      if (event.touches.length === 2) {
        multiTouchSequence = true;
        const [first, second] = Array.from(event.touches);
        const initial = touchGeometry(first, second);
        if (initial.distance >= 1) pinch = { ids: [first.identifier, second.identifier], initial, start: { ...transform } };
      } else if (event.touches.length === 1 && transform.scale > 1) {
        const touch = event.touches[0];
        pan = { id: touch.identifier, x: touch.clientX, y: touch.clientY, start: { ...transform } };
      } else if (event.touches.length === 1 && swipeRef.current && !multiTouchSequence) {
        const touch = event.touches[0];
        swipe = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
      }
    }

    function moveTouches(event: TouchEvent) {
      block(event);
      const touches = Array.from(event.touches);
      if (pinch && touches.length === 2) {
        const first = touches.find((touch) => touch.identifier === pinch!.ids[0]);
        const second = touches.find((touch) => touch.identifier === pinch!.ids[1]);
        if (first && second) render(focalPinchTransform(pinch.initial, touchGeometry(first, second), {
          x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2,
        }, pinch.start));
      } else if (pan && touches.length === 1 && touches[0].identifier === pan.id) {
        render({ ...pan.start, x: pan.start.x + touches[0].clientX - pan.x, y: pan.start.y + touches[0].clientY - pan.y });
      }
    }

    function endTouches(event: TouchEvent) {
      const touch = Array.from(event.changedTouches).find((item) => item.identifier === swipe?.id);
      if (swipe && touch && event.touches.length === 0) finishSwipe(touch.clientX, touch.clientY);
      startTouches(event); // Rebase the remaining finger without a jump.
      if (event.touches.length === 0) multiTouchSequence = false;
    }

    function finishSwipe(x: number, y: number) {
      if (!swipe) return;
      const dx = x - swipe.x;
      const dy = y - swipe.y;
      swipe = null;
      multiTouchSequence = false;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) swipeRef.current?.(dx < 0 ? 1 : -1);
    }

    function cancelTouches(event: TouchEvent) {
      block(event);
      pinch = null;
      pan = null;
      swipe = null;
      multiTouchSequence = false;
    }

    function safariGesture(event: Event) {
      block(event);
      multiTouchSequence = true;
      if (event.type === 'gestureend') {
        pinch = null;
        pan = null;
      }
      swipe = null;
    }

    function startMouse(event: PointerEvent) {
      if (event.pointerType === 'touch' || event.button !== 0 || (transform.scale <= 1 && !swipeRef.current)) return;
      block(event);
      measure();
      mouseId = event.pointerId;
      if (transform.scale > 1) pan = { id: event.pointerId, x: event.clientX, y: event.clientY, start: { ...transform } };
      else swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
      viewport!.setPointerCapture(event.pointerId);
    }

    function moveMouse(event: PointerEvent) {
      if (event.pointerType === 'touch' || event.pointerId !== mouseId || !pan) return;
      block(event);
      render({ ...pan.start, x: pan.start.x + event.clientX - pan.x, y: pan.start.y + event.clientY - pan.y });
    }

    function endMouse(event: PointerEvent) {
      if (event.pointerId !== mouseId) return;
      if (event.type !== 'pointercancel') finishSwipe(event.clientX, event.clientY);
      swipe = null;
      if (viewport!.hasPointerCapture(event.pointerId)) viewport!.releasePointerCapture(event.pointerId);
      mouseId = null;
      pan = null;
    }

    function wheel(event: WheelEvent) {
      block(event);
      render(focalPinchTransform(
        { distance: 1, x: event.clientX, y: event.clientY },
        { distance: Math.exp(-event.deltaY * 0.002), x: event.clientX, y: event.clientY },
        { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 },
        transform,
      ));
    }

    function doubleClick(event: MouseEvent) {
      block(event);
      render({ x: 0, y: 0, scale: transform.scale > 1 ? 1 : 2 });
    }

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(viewport);
    image.addEventListener('load', measure);
    viewport.addEventListener('memory-viewer:measure', measure);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    viewport.addEventListener('touchstart', startTouches, options);
    viewport.addEventListener('touchmove', moveTouches, options);
    viewport.addEventListener('touchend', endTouches, options);
    viewport.addEventListener('touchcancel', cancelTouches, options);
    viewport.addEventListener('gesturestart', safariGesture, options);
    viewport.addEventListener('gesturechange', safariGesture, options);
    viewport.addEventListener('gestureend', safariGesture, options);
    viewport.addEventListener('pointerdown', startMouse);
    viewport.addEventListener('pointermove', moveMouse);
    viewport.addEventListener('pointerup', endMouse);
    viewport.addEventListener('pointercancel', endMouse);
    viewport.addEventListener('wheel', wheel, options);
    viewport.addEventListener('dblclick', doubleClick);
    measure();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (resetKey !== undefined) {
        image.style.transform = mediaZoomTransform(0, 0, 1);
        viewport.classList.remove('is-zoomed');
      }
      if (mouseId !== null && viewport.hasPointerCapture(mouseId)) viewport.releasePointerCapture(mouseId);
      observer?.disconnect();
      image.removeEventListener('load', measure);
      viewport.removeEventListener('memory-viewer:measure', measure);
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      viewport.removeEventListener('touchstart', startTouches);
      viewport.removeEventListener('touchmove', moveTouches);
      viewport.removeEventListener('touchend', endTouches);
      viewport.removeEventListener('touchcancel', cancelTouches);
      viewport.removeEventListener('gesturestart', safariGesture);
      viewport.removeEventListener('gesturechange', safariGesture);
      viewport.removeEventListener('gestureend', safariGesture);
      viewport.removeEventListener('pointerdown', startMouse);
      viewport.removeEventListener('pointermove', moveMouse);
      viewport.removeEventListener('pointerup', endMouse);
      viewport.removeEventListener('pointercancel', endMouse);
      viewport.removeEventListener('wheel', wheel);
      viewport.removeEventListener('dblclick', doubleClick);
    };
  }, [active, imageRef, viewportRef, photoId]);
}
