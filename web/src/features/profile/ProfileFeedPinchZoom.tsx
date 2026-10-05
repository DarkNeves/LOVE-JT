import { type ReactNode, useEffect, useRef } from 'react';
import { focalPinchTransform, touchGeometry } from '../../utils/pinchGeometry';
import { mediaZoomTransform } from '../../utils/mediaZoomTransform';

const RETURN_MS = 280;
const CLICK_GUARD_MS = 450;

export const FEED_PINCH_EVENT = 'love-jt:feed-pinch';
export type FeedPinchDetail = { tile: HTMLElement; active: boolean };

type Pinch = {
  ids: [number, number];
  initial: ReturnType<typeof touchGeometry>;
  rect: DOMRect;
};

// This div is the existing media tile, not an extra wrapper around the grid cell.
// Touch events retain both contacts on Safari even when the browser cancels
// pointer events to hand a one-finger pan to the native scroll container.
export function ProfileFeedPinchZoom({ children, className = '', mediaKey, onOpen, ariaLabel }: {
  children: ReactNode;
  className?: string;
  mediaKey: string;
  onOpen?: (source?: string) => void;
  ariaLabel?: string;
}) {
  const tileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tile = tileRef.current;
    if (!tile) return;

    let pinch: Pinch | null = null;
    let pinchActive = false;
    let restoreScrollStyles: (() => void) | null = null;
    let scrollPositions: Array<{ element: HTMLElement; left: number; top: number }> = [];
    let presentation: HTMLDivElement | null = null;
    let frame = 0;
    let returnTimer = 0;
    let clickTimer = 0;
    let guardedContacts: number[] = [];
    let nextTransform = '';
    const nonPassiveCapture = { passive: false, capture: true };

    function lockBackground() {
      pinchActive = true;
      // Cancel the parent's one-finger animations before measuring the tile.
      document.dispatchEvent(new CustomEvent<FeedPinchDetail>(FEED_PINCH_EVENT, {
        detail: { tile: tile!, active: true },
      }));
      const owners = new Set<HTMLElement>([document.documentElement, document.body]);
      for (let parent = tile!.parentElement; parent; parent = parent.parentElement) {
        const style = window.getComputedStyle(parent);
        if (/(auto|scroll|overlay)/.test(`${style.overflowX} ${style.overflowY}`)) owners.add(parent);
      }
      scrollPositions = Array.from(owners, (element) => ({
        element, left: element.scrollLeft, top: element.scrollTop,
      }));
      const saved: Array<{ style: CSSStyleDeclaration; property: string; value: string; priority: string }> = [];
      function override(element: HTMLElement, property: string, value: string) {
        const { style } = element;
        saved.push({ style, property, value: style.getPropertyValue(property), priority: style.getPropertyPriority(property) });
        style.setProperty(property, value, 'important');
      }
      override(tile!, 'touch-action', 'none');
      for (const { element, left, top } of scrollPositions) {
        const style = window.getComputedStyle(element);
        const scrollbarWidth = element === document.documentElement
          ? window.innerWidth - element.clientWidth
          : element.offsetWidth - element.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
        // Keep a classic scrollbar's occupied width so hiding overflow does
        // not resize the feed. Mobile overlay scrollbars need no gutter.
        if (scrollbarWidth > 0) {
          override(element, 'scrollbar-gutter', style.getPropertyValue('scrollbar-gutter').includes('both-edges') ? 'stable both-edges' : 'stable');
        }
        override(element, 'overflow-x', 'hidden');
        override(element, 'overflow-y', 'hidden');
        override(element, 'overscroll-behavior-x', 'none');
        override(element, 'overscroll-behavior-y', 'none');
        // Stop any native smooth scroll/momentum at the captured position.
        element.scrollTo({ left, top, behavior: 'instant' });
      }
      restoreScrollStyles = () => {
        for (const { style, property, value, priority } of saved.reverse()) {
          if (value) style.setProperty(property, value, priority);
          else style.removeProperty(property);
        }
      };
    }

    function unlockBackground() {
      restoreScrollStyles?.();
      restoreScrollStyles = null;
      scrollPositions = [];
      if (!pinchActive) return;
      pinchActive = false;
      document.dispatchEvent(new CustomEvent<FeedPinchDetail>(FEED_PINCH_EVENT, {
        detail: { tile: tile!, active: false },
      }));
    }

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
      unlockBackground();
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
      unlockBackground();
      detachGestureListeners(); // Release native scrolling immediately.
      cancelFrame();
      if (!presentation) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        removePresentation();
      } else {
        presentation.style.transition = `transform ${RETURN_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`;
        presentation.style.transform = mediaZoomTransform(0, 0, 1);
        returnTimer = window.setTimeout(removePresentation, RETURN_MS);
      }
      expireClickGuard();
    }

    function onViewportChange(event: Event) {
      // Freezing an in-flight scroll can queue its final scroll event even
      // though the saved position has not changed. That is not a new viewport.
      if (pinchActive && event.type === 'scroll' && event.target !== window.visualViewport
        && scrollPositions.every(({ element, left, top }) => element.scrollLeft === left && element.scrollTop === top)) return;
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
      event.stopPropagation();
      const current = touchGeometry(first, second);
      // With origin at the tile's top-left, keep the original midpoint's image
      // pixel under the current midpoint, combining focal zoom and two-finger pan.
      const { x, y, scale } = focalPinchTransform(active.initial, current, { x: active.rect.left, y: active.rect.top });
      nextTransform = mediaZoomTransform(x, y, scale);
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          if (pinch && presentation) presentation.style.transform = nextTransform;
        });
      }
    }

    function onEnd(event: TouchEvent) {
      if (pinchActive) event.stopPropagation();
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
      disposeSession();
      event.preventDefault();
      event.stopPropagation();
      lockBackground();
      const rect = tile!.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        disposeSession();
        return;
      }
      const imageStyle = window.getComputedStyle(image);
      const tileStyle = window.getComputedStyle(tile!);
      const clone = image.cloneNode(false) as HTMLImageElement;
      clone.removeAttribute('id');
      clone.removeAttribute('data-export-src');
      // Freeze the visible resource: a lazy/srcset clone may select another image
      // or stay undecoded while Safari has already hidden the original bitmap.
      clone.removeAttribute('srcset');
      clone.removeAttribute('sizes');
      clone.loading = 'eager';
      clone.decoding = 'sync';
      clone.src = image.currentSrc || image.src;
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
      presentation = document.createElement('div');
      presentation.className = 'profile-feed-pinch-presentation';
      presentation.setAttribute('aria-hidden', 'true');
      Object.assign(presentation.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
        borderRadius: tileStyle.borderRadius, background: 'transparent', visibility: 'hidden',
        transform: mediaZoomTransform(0, 0, 1),
      });
      presentation.append(clone);
      document.body.append(presentation);
      const readyPresentation = presentation;
      const showReadyImage = () => {
        if (presentation !== readyPresentation || !clone.complete || clone.naturalWidth === 0) return;
        readyPresentation.style.visibility = 'visible';
        tile!.classList.add('is-pinching');
      };
      clone.addEventListener('load', showReadyImage, { once: true });
      clone.addEventListener('error', () => { if (presentation === readyPresentation) disposeSession(); }, { once: true });
      showReadyImage();
      pinch = { ids: [first.identifier, second.identifier], initial, rect };
      guardedContacts = [...pinch.ids];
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

  return (
    <div
      ref={tileRef}
      data-custom-pinch="true"
      className={`profile-feed-pinch-target ${className}`.trim()}
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      aria-label={onOpen ? ariaLabel : undefined}
      onClick={onOpen ? () => {
        tileRef.current!.focus({ preventScroll: true });
        const renderedImage = Array.from(tileRef.current!.querySelectorAll<HTMLImageElement>(':scope > img')).reverse()
          .find((image) => image.complete && image.naturalWidth > 0 && Number(window.getComputedStyle(image).opacity) > 0);
        onOpen(renderedImage?.currentSrc || renderedImage?.src);
      } : undefined}
      onKeyDown={onOpen ? (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) event.currentTarget.click();
      } : undefined}
    >{children}</div>
  );
}
