import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { registerNativeDialogBack } from './nativeDialogHistory';

const focusableSelector = 'a[href], button, input, textarea, select, [tabindex], [contenteditable="true"]';
const dialogs: HTMLElement[] = [];
let unlockedOverflow = '';
let stackVersion = 0;

export function hasOpenDialog() { return Boolean(topDialog()); }
export function isTopDialog(panel: HTMLElement) { return topDialog() === panel; }
export function dialogStackVersion() { return stackVersion; }

function topDialog() {
  let top: HTMLElement | undefined;
  let topZIndex = -Infinity;
  for (const panel of dialogs) {
    let zIndex = 0;
    let element: HTMLElement | null = panel;
    while (element && element !== document.body) {
      const value = Number.parseInt(getComputedStyle(element).zIndex, 10);
      if (Number.isFinite(value)) zIndex = value;
      element = element.parentElement;
    }
    if (zIndex >= topZIndex) {
      top = panel;
      topZIndex = zIndex;
    }
  }
  return top;
}

function isVisibleControl(element: HTMLElement) {
  return (
    element.tabIndex >= 0
    && !element.matches(':disabled')
    && !element.closest('[inert], [hidden], [aria-hidden="true"]')
    && element.getClientRects().length > 0
    && getComputedStyle(element).visibility !== 'hidden'
  );
}

function visibleControls(panel: HTMLElement) {
  return [...panel.querySelectorAll<HTMLElement>(focusableSelector)].filter(isVisibleControl);
}

function focusInside(panel: HTMLElement) {
  // Most dialogs declare their focus target. Avoid enumerating the entire option
  // list in the first animation frame just to focus one known control.
  const initial = panel.querySelector<HTMLElement>('[data-dialog-initial-focus]');
  if (initial && isVisibleControl(initial)) {
    initial.focus({ preventScroll: true });
    return;
  }
  const controls = visibleControls(panel);
  (controls.find((element) => element.hasAttribute('data-dialog-initial-focus')) ?? controls[0] ?? panel).focus({ preventScroll: true });
}

/** Route layers stay pages; restore their launcher after the background is uncovered. */
export function useRouteLayerFocus(
  layerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  covered = false
) {
  const onCloseRef = useRef(onClose);
  const previousFocusRef = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  onCloseRef.current = onClose;
  useLayoutEffect(() => {
    if (!layerRef.current) return;
    const previousFocus = previousFocusRef.current;
    return () => {
      queueMicrotask(() => {
        if (!topDialog() && previousFocus?.isConnected && !previousFocus.closest('[inert]')) {
          previousFocus.focus({ preventScroll: true });
        }
      });
    };
  }, [layerRef]);
  useLayoutEffect(() => {
    if (!covered) layerRef.current?.focus({ preventScroll: true });
  }, [covered, layerRef]);
  useEffect(() => {
    if (covered) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || topDialog()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [covered]);
}

/** One keyboard owner and a shared scroll lock for overlapping portal dialogs. */
export function useDialogFocus(
  panelRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onClose: () => void,
  nativeBack = true
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialogs.length === 0) {
      unlockedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    dialogs.push(panel);
    stackVersion += 1;
    const releaseHistory = nativeBack ? registerNativeDialogBack(() => onCloseRef.current(), () => topDialog() === panel) : undefined;
    const frame = window.requestAnimationFrame(() => {
      if (topDialog() === panel) focusInside(panel);
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (topDialog() !== panel || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = visibleControls(panel);
      const first = controls[0];
      const last = controls[controls.length - 1];
      const active = document.activeElement;
      if (!first || !panel.contains(active) || active === panel) {
        event.preventDefault();
        (event.shiftKey ? last ?? panel : first ?? panel).focus({ preventScroll: true });
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    const handleFocus = (event: FocusEvent) => {
      if (topDialog() === panel && event.target instanceof Node && !panel.contains(event.target)) {
        focusInside(panel);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocus);
    return () => {
      releaseHistory?.();
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocus);
      const wasTop = topDialog() === panel;
      const index = dialogs.indexOf(panel);
      if (index >= 0) { dialogs.splice(index, 1); stackVersion += 1; }
      if (dialogs.length === 0) document.body.style.overflow = unlockedOverflow;
      if (!wasTop) return;
      const remaining = topDialog();
      if (previousFocus?.isConnected && !previousFocus.closest('[inert]')
        && (!remaining || remaining.contains(previousFocus))) {
        previousFocus.focus({ preventScroll: true });
      } else if (remaining) focusInside(remaining);
    };
  }, [isOpen, nativeBack, panelRef]);
}
