import { ImageOff } from 'lucide-react';
import { useState } from 'react';

import { getCloudinaryImageUrl } from '../../services/posts';
import type { MemoryAspectRatio, MemoryLayout } from '../../types/domain';
import {
  type MemoryMediaItem,
  fivePhotoFeaturedIndex,
  memoryAspectRatioCss,
  memoryAspectRatioValue
} from '../../utils/memoryDisplay';

function MemoryMediaImage({ item, alt, staticVisual, onNaturalAspect }: {
  item: MemoryMediaItem;
  alt: string;
  staticVisual: boolean;
  onNaturalAspect?: (aspectRatio: number) => void;
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const source = item.url.startsWith('blob:') ? item.url : getCloudinaryImageUrl(item.url);
  const exportSource = item.url.startsWith('blob:') ? item.url : getCloudinaryImageUrl(item.url, 'viewer');
  return (
    <>
      {status === 'loading' ? <span className="memory-media__skeleton skeleton-panel" aria-hidden="true" /> : null}
      {status !== 'error' ? (
        <img
          className={status === 'ready' ? 'is-ready' : ''}
          src={source}
          data-export-src={exportSource}
          crossOrigin={staticVisual ? 'anonymous' : undefined}
          alt={alt}
          loading={staticVisual ? 'eager' : 'lazy'}
          draggable={false}
          style={{
            objectPosition: `${item.x}% ${item.y}%`,
            transform: `scale(${item.zoom})`,
            transformOrigin: `${item.x}% ${item.y}%`
          }}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) onNaturalAspect?.(image.naturalWidth / image.naturalHeight);
            const reveal = () => setStatus('ready');
            if (typeof image.decode === 'function') void image.decode().catch(() => undefined).then(reveal);
            else reveal();
          }}
          onError={() => setStatus('error')}
        />
      ) : <span className="memory-media__error"><ImageOff size={20} /></span>}
    </>
  );
}

export function MemoryMediaLayout({
  items,
  layout,
  aspectRatio,
  alt,
  selectedId,
  staticVisual = false,
  mediaHeightPercent = 100,
  onSelect,
  onNaturalAspect
}: {
  items: MemoryMediaItem[];
  layout: MemoryLayout;
  aspectRatio: MemoryAspectRatio;
  alt: string;
  selectedId?: string;
  staticVisual?: boolean;
  mediaHeightPercent?: number;
  onSelect?: (item: MemoryMediaItem, index: number) => void;
  onNaturalAspect?: (aspectRatio: number, index: number) => void;
}) {
  const featuredIndex = fivePhotoFeaturedIndex(layout, items.length);
  let secondarySlot = 0;

  return (
    <div
      className={`memory-media memory-media--${layout} memory-media--count-${items.length}${featuredIndex !== null ? ' memory-media--five-featured' : ''}`}
      style={{
        aspectRatio: mediaHeightPercent === 100
          ? memoryAspectRatioCss[aspectRatio]
          : memoryAspectRatioValue[aspectRatio] / (mediaHeightPercent / 100)
      }}
    >
      {items.map((item, index) => {
        const isFeatured = index === featuredIndex;
        const slotClassName = featuredIndex === null || isFeatured
          ? ''
          : ` memory-media__secondary--${secondarySlot++}`;
        const className = `${selectedId === item.id ? 'is-selected' : ''}${isFeatured ? ' is-featured' : ''}${slotClassName}`.trim();
        const content = <MemoryMediaImage item={item} alt={`${alt}${items.length > 1 ? ` — foto ${index + 1}` : ''}`} staticVisual={staticVisual} onNaturalAspect={(aspectRatio) => onNaturalAspect?.(aspectRatio, index)} />;
        return onSelect ? (
          <button
            key={item.id}
            type="button"
            className={className}
            onClick={() => onSelect(item, index)}
            tabIndex={staticVisual ? -1 : undefined}
            aria-label={`Abrir foto ${index + 1} de ${items.length}`}
          >{content}</button>
        ) : <div key={item.id} className={className}>{content}</div>;
      })}
    </div>
  );
}
