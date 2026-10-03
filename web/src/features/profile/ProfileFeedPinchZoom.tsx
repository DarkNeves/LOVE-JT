import { type ReactNode, useEffect, useRef } from 'react';

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const RETURN_MS = 280;
const CLICK_GUARD_MS = 450;

function touchGeometry(first: Touch, second: Touch) {
  return {
    distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY),
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
  };
}

type Pinch = {
  ids: [number, number];
  initial: ReturnType<typeof touchGeometry>;
  rect: DOMRect;
};

// This div is the existing media tile, not an extra wrapper around the grid cell.
// Touch events retain both contacts on Safari even when the browser cancels
// pointer events to hand a one-finger pan to the native scroll container.
export function ProfileFeedPinchZoom({ children, className = '', mediaKey }: {
  children: ReactNode;
  className?: string;
  mediaKey: string;
}) {
  const tileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tile = tileRef.current;
    if (!tile) return;

    let pinch: Pinch | null = null;
    let presentation: HTMLDivElement | null = null;
    let frame = 0;
    let returnTimer = 0;
    let clickTimer = 0;
    let guardedContacts: number[] = [];
    let nextTransform = '';
    const nonPassiveCapture = { passive: false, capture: true };

    function cancelFrame() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
    }

    function removePresentation() {
      cancelFrame();
      window.clearTimeout(returnTimer);
      returnTimer = 0;
      presentation?.remove();
      presentation = null;
      tile!.classList.remove('is-pinching');
    }

    function suppressClick(event: MouseEvent) {
      // Keyboard activation remains available. A synthetic touch click can be
      // retargeted outside the tile after panning, so guard it at document capture.
      if (event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    function detachGestureListeners() {
      document.removeEventListener('touchstart', onAdditionalTouch, true);
      document.removeEventListener('touchmove', onMove, true);
      document.removeEventListener('gesturestart', onSafariGesture, true);
      document.removeEventListener('gesturechange', onSafariGesture, true);
      document.removeEventListener('gestureend', onSafariGesture, true);
    }

    function detachListeners() {
      detachGestureListeners();
      document.removeEventListener('touchend', onEnd, true);
      document.removeEventListener('touchcancel', onCancel, true);
      document.removeEventListener('click', suppressClick, true);
      document.removeEventListener('scroll', onViewportChange, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', disposeSession);
      window.removeEventListener('pagehide', disposeSession);
      window.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('scroll', onViewportChange);
    }

    function disposeSession() {
      pinch = null;
      guardedContacts = [];
      window.clearTimeout(clickTimer);
      clickTimer = 0;
      removePresentation();
      detachListeners();
    }

    function expireClickGuard() {
      window.clearTimeout(clickTimer);
      // Keep the guard until the remaining original finger also leaves, then
      // cover the delayed click emitted by older mobile browsers.
      if (guardedContacts.length) return;
      clickTimer = window.setTimeout(() => {
        clickTimer = 0;
        detachListeners();
      }, CLICK_GUARD_MS);
    }

    function finishPinch() {
      if (!pinch) return;
      pinch = null;
      detachGestureListeners(); // Release native scrolling immediately.
      cancelFrame();
      if (!presentation) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        removePresentation();
      } else {
        presentation.style.transition = `transform ${RETURN_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`;
        presentation.style.transform = 'translate3d(0, 0, 0) scale(1)';
        returnTimer = window.setTimeout(removePresentation, RETURN_MS);
      }
      expireClickGuard();
    }

    function onViewportChange() {
      // A scroll/resize invalidates the saved viewport rect. Restore the source
      // instead of reading layout on every frame or blocking a resumed scroll.
      finishPinch();
      removePresentation();
    }

    function onVisibilityChange() {
      if (document.hidden) disposeSession();
    }

    function onSafariGesture(event: Event) {
      if (!pinch) return;
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      if (event.type === 'gestureend') finishPinch();
    }

    function onAdditionalTouch(event: TouchEvent) {
      if (event.touches.length !== 2) finishPinch();
    }

    function onMove(event: TouchEvent) {
      const active = pinch;
      if (!active) return;
      const touches = Array.from(event.touches);
      const first = touches.find((touch) => touch.identifier === active.ids[0]);
      const second = touches.find((touch) => touch.identifier === active.ids[1]);
      if (touches.length !== 2 || !first || !second) {
        finishPinch();
        return;
      }
      if (event.cancelable) event.preventDefault();
      // Let existing ancestor touch handlers observe the two-contact move and
      // abandon any one-finger gesture they were tracking before the pinch.
      const current = touchGeometry(first, second);
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current.distance / active.initial.distance));
      // With origin at the tile's top-left, keep the original midpoint's image
      // pixel under the current midpoint, combining focal zoom and two-finger pan.
      const x = current.x - active.initial.x + (1 - scale) * (active.initial.x - active.rect.left);
      const y = current.y - active.initial.y + (1 - scale) * (active.initial.y - active.rect.top);
      nextTransform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          if (pinch && presentation) presentation.style.transform = nextTransform;
        });
      }
    }

    function onEnd(event: TouchEvent) {
      const remaining = Array.from(event.touches).map((touch) => touch.identifier);
      guardedContacts = guardedContacts.filter((id) => remaining.includes(id));
      if (pinch && !pinch.ids.every((id) => remaining.includes(id))) finishPinch();
      if (!pinch) expireClickGuard();
    }

    function onCancel(event: TouchEvent) {
      onEnd(event);
      finishPinch();
    }

    function onStart(event: TouchEvent) {
      if (pinch || guardedContacts.length || event.touches.length !== 2 || !event.cancelable) return;
      const [first, second] = Array.from(event.touches);
      // Touch.target is the original contact target, even after a finger moves
      // across another cell. Both contacts must have started inside this tile.
      if (!(first.target instanceof Node) || !(second.target instanceof Node)
        || !tile!.contains(first.target) || !tile!.contains(second.target)) return;
      const initial = touchGeometry(first, second);
      if (initial.distance < 1) return;
      // Use the already rendered main image, or its visible cached preview.
      // The original img and all loading/fallback handlers stay in the feed.
      const image = Array.from(tile!.querySelectorAll<HTMLImageElement>(':scope > img')).reverse()
        .find((candidate) => candidate.complete && candidate.naturalWidth > 0
          && Number(window.getComputedStyle(candidate).opacity) > 0);
      if (!image) return;
      const rect = tile!.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const imageStyle = window.getComputedStyle(image);
      const tileStyle = window.getComputedStyle(tile!);
      const clone = image.cloneNode(false) as HTMLImageElement;
      clone.removeAttribute('id');
      clone.removeAttribute('data-export-src');
      clone.alt = '';
      clone.setAttribute('aria-hidden', 'true');
      Object.assign(clone.style, {
        position: 'absolute', left: `${image.offsetLeft}px`, top: `${image.offsetTop}px`,
        width: imageStyle.width, height: imageStyle.height,
        maxWidth: 'none', maxHeight: 'none', margin: '0',
        objectFit: imageStyle.objectFit, objectPosition: imageStyle.objectPosition,
        transform: imageStyle.transform, transformOrigin: imageStyle.transformOrigin,
        opacity: '1', visibility: 'visible', transition: 'none',
      });
      disposeSession();
      presentation = document.createElement('div');
      presentation.className = 'profile-feed-pinch-presentation';
      presentation.setAttribute('aria-hidden', 'true');
      Object.assign(presentation.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
        borderRadius: tileStyle.borderRadius, background: tileStyle.backgroundColor,
      });
      presentation.append(clone);
      document.body.append(presentation);
      tile!.classList.add('is-pinching');
      pinch = { ids: [first.identifier, second.identifier], initial, rect };
      guardedContacts = [...pinch.ids];
      event.preventDefault();
      document.addEventListener('touchstart', onAdditionalTouch, nonPassiveCapture);
      document.addEventListener('touchmove', onMove, nonPassiveCapture);
      document.addEventListener('touchend', onEnd, nonPassiveCapture);
      document.addEventListener('touchcancel', onCancel, nonPassiveCapture);
      document.addEventListener('gesturestart', onSafariGesture, nonPassiveCapture);
      document.addEventListener('gesturechange', onSafariGesture, nonPassiveCapture);
      document.addEventListener('gestureend', onSafariGesture, nonPassiveCapture);
      document.addEventListener('click', suppressClick, true);
      document.addEventListener('scroll', onViewportChange, true);
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('blur', disposeSession);
      window.addEventListener('pagehide', disposeSession);
      window.addEventListener('resize', onViewportChange);
      window.visualViewport?.addEventListener('resize', onViewportChange);
      window.visualViewport?.addEventListener('scroll', onViewportChange);
    }

    tile.addEventListener('touchstart', onStart, nonPassiveCapture);
    return () => {
      tile.removeEventListener('touchstart', onStart, true);
      // Also covers media replacement and navigation/unmount during the return.
      disposeSession();
    };
  }, [mediaKey]);

  return <div ref={tileRef} className={`profile-feed-pinch-target ${className}`.trim()}>{children}</div>;
}
