export type PinchPoint = { x: number; y: number };
export type PinchTransform = PinchPoint & { scale: number };

export function touchGeometry(first: Touch, second: Touch) {
  return {
    distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY),
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
  };
}

export function focalPinchTransform(
  initial: ReturnType<typeof touchGeometry>,
  current: ReturnType<typeof touchGeometry>,
  origin: PinchPoint,
  start: PinchTransform = { x: 0, y: 0, scale: 1 },
): PinchTransform {
  const scale = Math.min(4, Math.max(1, start.scale * current.distance / initial.distance));
  const ratio = scale / start.scale;
  return {
    scale,
    x: ratio * start.x + current.x - initial.x + (1 - ratio) * (initial.x - origin.x),
    y: ratio * start.y + current.y - initial.y + (1 - ratio) * (initial.y - origin.y),
  };
}
