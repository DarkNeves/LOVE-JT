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
