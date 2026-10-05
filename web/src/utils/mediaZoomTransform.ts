import { isIOSDevice } from './device';

/** Keep WebKit's bitmap on a 2D layer while zooming; other devices keep their GPU path. */
export function mediaZoomTransform(x: number, y: number, scale: number) {
  const translation = isIOSDevice() ? `translate(${x}px, ${y}px)` : `translate3d(${x}px, ${y}px, 0)`;
  return `${translation} scale(${scale})`;
}
