import type { CSSProperties } from 'react';

import type { AppUser } from '../../types/domain';

export interface CoverFraming {
  x: number;
  y: number;
  zoom: number;
}

interface StoredCoverFraming extends CoverFraming {
  assetId: string;
}

export const DEFAULT_COVER_FRAMING: CoverFraming = { x: 50, y: 50, zoom: 1 };

const COVER_FRAMING_STORAGE_PREFIX = 'love-jt/profile-cover-framing-v1';

function storageKey(userId: string) {
  return `${COVER_FRAMING_STORAGE_PREFIX}:${userId}`;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function normalizeCoverFraming(frame: CoverFraming): CoverFraming {
  return {
    x: clamp(Number.isFinite(frame.x) ? frame.x : 50, 0, 100),
    y: clamp(Number.isFinite(frame.y) ? frame.y : 50, 0, 100),
    zoom: clamp(Number.isFinite(frame.zoom) ? frame.zoom : 1, 1, 2.5)
  };
}

export function readCoverFraming(user?: AppUser | null): CoverFraming {
  if (!user?.user_id || !user.cover_media_asset_id) return DEFAULT_COVER_FRAMING;
  try {
    const raw = window.localStorage.getItem(storageKey(user.user_id));
    if (!raw) return DEFAULT_COVER_FRAMING;
    const stored = JSON.parse(raw) as Partial<StoredCoverFraming>;
    if (stored.assetId !== user.cover_media_asset_id) return DEFAULT_COVER_FRAMING;
    return normalizeCoverFraming({
      x: Number(stored.x),
      y: Number(stored.y),
      zoom: Number(stored.zoom)
    });
  } catch {
    return DEFAULT_COVER_FRAMING;
  }
}

export function writeCoverFraming(userId: string, assetId: string, frame: CoverFraming) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify({
      assetId,
      ...normalizeCoverFraming(frame)
    } satisfies StoredCoverFraming));
  } catch {
    // The cover still works with centered framing when local storage is unavailable.
  }
}

export function clearCoverFraming(userId: string) {
  try {
    window.localStorage.removeItem(storageKey(userId));
  } catch {
    // Nothing else is required when storage is unavailable.
  }
}

export function coverFramingStyle(frame: CoverFraming): CSSProperties {
  const normalized = normalizeCoverFraming(frame);
  return {
    objectPosition: `${normalized.x}% ${normalized.y}%`,
    transformOrigin: `${normalized.x}% ${normalized.y}%`,
    transform: `scale(${normalized.zoom})`
  };
}
