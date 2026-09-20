import type { CSSProperties } from 'react';

import type { CouplePost, MemoryAspectRatio, MemoryLayout } from '../types/domain';

export const memoryAspectRatios: MemoryAspectRatio[] = ['1:1', '3:4', '4:3', '9:16', '16:9'];

export const memoryAspectRatioCss: Record<MemoryAspectRatio, string> = {
  '1:1': '1 / 1',
  '3:4': '3 / 4',
  '4:3': '4 / 3',
  '9:16': '9 / 16',
  '16:9': '16 / 9'
};

export const memoryAspectRatioValue: Record<MemoryAspectRatio, number> = {
  '1:1': 1,
  '3:4': 3 / 4,
  '4:3': 4 / 3,
  '9:16': 9 / 16,
  '16:9': 16 / 9
};

export function closestMemoryAspectRatio(value: number) {
  return memoryAspectRatios.reduce((closest, ratio) =>
    Math.abs(Math.log(memoryAspectRatioValue[ratio] / value))
      < Math.abs(Math.log(memoryAspectRatioValue[closest] / value)) ? ratio : closest
  );
}

export interface MemoryFraming {
  x: number;
  y: number;
  zoom: number;
}

export interface MemoryMediaItem extends MemoryFraming {
  id: string;
  url: string;
  publicId?: string | null;
  order: number;
}

export type MemoryFeedImageVariant = 'feed' | 'feed-feature' | 'feed-cell';

const layoutLabels: Record<MemoryLayout, string> = {
  single: 'Única',
  split: 'Lado a lado',
  stacked: 'Empilhadas',
  feature: 'Destaque',
  'hero-pair': 'Uma + duas',
  balanced: 'Equilibrada',
  grid: 'Grade',
  mosaic: 'Mosaico'
};

// Reuse persisted layout values to remember the featured position without adding
// a database field. The renderer only gives these values this meaning at count 5.
const fivePhotoFeaturedLayouts: MemoryLayout[] = ['mosaic', 'feature', 'hero-pair', 'balanced', 'stacked'];

export function fivePhotoFeaturedIndex(layout: MemoryLayout, count: number) {
  if (count !== 5) return null;
  const index = fivePhotoFeaturedLayouts.indexOf(layout);
  return index >= 0 ? index : null;
}

export function fivePhotoFeaturedLayout(index: number): MemoryLayout {
  return fivePhotoFeaturedLayouts[Math.max(0, Math.min(index, fivePhotoFeaturedLayouts.length - 1))] ?? 'mosaic';
}

export function memoryFeedImageVariant(
  layout: MemoryLayout,
  count: number,
  index: number,
  zoom = 1
): MemoryFeedImageVariant {
  if (count <= 1 || layout === 'single' || zoom > 1.05) return 'feed';

  const featuredIndex = fivePhotoFeaturedIndex(layout, count);
  if (featuredIndex !== null) return index === featuredIndex ? 'feed-feature' : 'feed-cell';

  if (layout === 'split' || layout === 'stacked' || layout === 'feature') return 'feed';
  if (layout === 'hero-pair') return index === 0 ? 'feed' : 'feed-cell';
  if (layout === 'balanced') return index === count - 1 ? 'feed' : 'feed-cell';
  if (layout === 'grid') return count % 2 === 1 && index === count - 1 ? 'feed' : 'feed-cell';
  if (layout === 'mosaic') {
    if (index === 0 || (count === 8 && index === count - 1)) return 'feed-feature';
    if ([7, 10].includes(count) && index === count - 1) return 'feed';
  }
  return 'feed-cell';
}

export function isMemoryLayoutCompatible(layout: MemoryLayout, count: number) {
  if (count <= 1) return layout === 'single';
  if (count === 2) return ['split', 'stacked', 'feature'].includes(layout);
  if (count === 3) return ['hero-pair', 'balanced'].includes(layout);
  if (count === 4) return layout === 'grid';
  if (count === 5) return layout === 'grid' || fivePhotoFeaturedIndex(layout, count) !== null;
  return ['mosaic', 'grid'].includes(layout);
}

export function memoryMediaCellAspectRatio(
  layout: MemoryLayout,
  count: number,
  index: number,
  outputRatio: MemoryAspectRatio
) {
  const ratio = memoryAspectRatioValue[outputRatio];
  if (count <= 1) return ratio;
  if (count === 2) {
    if (layout === 'stacked') return ratio * 2;
    if (layout === 'feature') return ratio * (index === 0 ? 1.55 / 2.55 : 1 / 2.55);
    return ratio / 2;
  }
  if (count === 3) {
    if (layout === 'hero-pair') return ratio * (index === 0 ? 1.4 / 2.4 : 2 / 2.4);
    return ratio * (index === 2 ? 2 : 1);
  }
  if (count === 5) {
    const featuredIndex = fivePhotoFeaturedIndex(layout, count);
    if (featuredIndex !== null) return ratio * (index === featuredIndex ? 0.75 : 1.5);
  }
  if (layout === 'grid') {
    const rows = Math.ceil(count / 2);
    return ratio * rows * (count % 2 === 1 && index === count - 1 ? 1 : 0.5);
  }
  if (layout === 'mosaic') {
    const rows = Math.ceil((count + 3) / 3);
    if ([7, 10].includes(count) && index === count - 1) return ratio * rows;
    if (count === 8 && index === count - 1) return ratio * rows * (2 / 3);
    return ratio * (rows / 3);
  }
  return ratio;
}

export function compatibleMemoryLayouts(count: number) {
  const layouts: MemoryLayout[] = count <= 1
    ? ['single']
    : count === 2
      ? ['split', 'stacked', 'feature']
      : count === 3
        ? ['hero-pair', 'balanced']
        : count === 4
          ? ['grid']
          : ['mosaic', 'grid'];
  return layouts.map((id) => ({ id, label: layoutLabels[id] }));
}

export function postMediaItems(post: CouplePost): MemoryMediaItem[] {
  return [
    {
      id: `${post.id}:primary`,
      url: post.media_url,
      publicId: post.cloudinary_public_id,
      order: 0,
      x: post.frame_position_x ?? 50,
      y: post.frame_position_y ?? 50,
      zoom: post.frame_zoom ?? 1
    },
    ...(post.media ?? []).map((media) => ({
      id: media.id,
      url: media.media_url,
      publicId: media.cloudinary_public_id,
      order: media.display_order,
      x: media.frame_position_x,
      y: media.frame_position_y,
      zoom: media.frame_zoom
    }))
  ].sort((left, right) => left.order - right.order);
}

export function memoryFramingStyle(post: CouplePost): CSSProperties {
  return {
    objectPosition: `${post.frame_position_x ?? 50}% ${post.frame_position_y ?? 50}%`,
    transform: `scale(${post.frame_zoom ?? 1})`,
    transformOrigin: `${post.frame_position_x ?? 50}% ${post.frame_position_y ?? 50}%`
  };
}
