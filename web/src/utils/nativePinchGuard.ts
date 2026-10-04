const CUSTOM_PINCH_SELECTOR = '[data-custom-pinch="true"]';

function pinchRegion(target: EventTarget | null) {
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  return element?.closest(CUSTOM_PINCH_SELECTOR) ?? null;
}

/** Block page scaling, leaving the original touch/pointer events with photo owners. */
export function installNativePinchGuard() {
  let customRegion: Element | null = null;
  let touchSession = false;
  const options = { capture: true, passive: false };

  const onTouch = (event: TouchEvent) => {
    touchSession = event.touches.length > 0;
    if (event.touches.length === 0) {
      customRegion = null;
      return;
    }
    if (event.touches.length < 2) {
      // No DOM lookup per frame during ordinary one-finger scrolling.
      if (event.type === 'touchstart') customRegion = pinchRegion(event.touches[0].target);
      return;
    }
    const regions = Array.from(event.touches, (touch) => pinchRegion(touch.target));
    customRegion = regions[0] && regions.every((region) => region === regions[0]) ? regions[0] : null;
    if (customRegion && !customRegion.isConnected) customRegion = null;
    if (!customRegion && event.cancelable) event.preventDefault();
    // Never stop propagation: custom pinch, tab swipe and scroll keep their events.
  };

  const onSafariGesture = (event: Event) => {
    // WebKit can retarget gesturechange/end to the document during a feed pinch.
    if (touchSession ? customRegion?.isConnected : pinchRegion(event.target)) return;
    if (event.cancelable) event.preventDefault();
  };
  const reset = () => { customRegion = null; touchSession = false; };

  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
    document.addEventListener(type, onTouch, options);
  }
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, onSafariGesture, options);
  }
  window.addEventListener('pagehide', reset);
  window.addEventListener('blur', reset);
  return () => {
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      document.removeEventListener(type, onTouch, true);
    }
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      document.removeEventListener(type, onSafariGesture, true);
    }
    window.removeEventListener('pagehide', reset);
    window.removeEventListener('blur', reset);
    reset();
  };
}
