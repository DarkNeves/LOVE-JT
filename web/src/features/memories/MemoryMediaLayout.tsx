import { ImageOff } from 'lucide-react';
import { memo, useEffect, useState } from 'react';

import { decodeImageElement, isIOSWebKitImageEnvironment, isImageReady, markImageReady } from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { MemoryAspectRatio, MemoryLayout } from '../../types/domain';
import {
  type MemoryMediaItem,
  fivePhotoFeaturedIndex,
  memoryAspectRatioCss,
  memoryAspectRatioValue,
  memoryFeedImageVariant,
  type MemoryFeedImageVariant
} from '../../utils/memoryDisplay';

const MemoryMediaImage = memo(function MemoryMediaImage({ item, variant, alt, staticVisual, priority, onNaturalAspect }: {
  item: MemoryMediaItem;
  variant: MemoryFeedImageVariant;
  alt: string;
  staticVisual: boolean;
  priority: boolean;
  onNaturalAspect?: (aspectRatio: number) => void;
}) {
  const source = item.url.startsWith('blob:') ? item.url : getCloudinaryImageUrl(item.url, variant);
  const exportSource = item.url.startsWith('blob:') ? item.url : getCloudinaryImageUrl(item.url, 'viewer');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => isImageReady(source) ? 'ready' : 'loading');

  useEffect(() => {
    setStatus(isImageReady(source) ? 'ready' : 'loading');
  }, [source]);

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
          loading={staticVisual || priority ? 'eager' : 'lazy'}
          draggable={false}
          fetchPriority={staticVisual || priority ? 'high' : 'low'}
          decoding="async"
          style={{
            objectPosition: `${item.x}% ${item.y}%`,
            transform: `scale(${item.zoom})`,
            transformOrigin: `${item.x}% ${item.y}%`
          }}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) onNaturalAspect?.(image.naturalWidth / image.naturalHeight);
            if (isIOSWebKitImageEnvironment()) {
              if (image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
                markImageReady(source);
                setStatus('ready');
              }
              return;
            }
            void decodeImageElement(image, source).then((ready) => {
              if (ready) setStatus('ready');
            });
          }}
          onError={() => setStatus('error')}
        />
      ) : <span className="memory-media__error"><ImageOff size={20} /></span>}
    </>
  );
});

export function MemoryMediaLayout({
  items,
  layout,
  aspectRatio,
  alt,
  selectedId,
  staticVisual = false,
  priority = false,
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
  priority?: boolean;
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
        const variant = memoryFeedImageVariant(layout, items.length, index, item.zoom);
        const content = <MemoryMediaImage item={item} variant={variant} alt={`${alt}${items.length > 1 ? ` — foto ${index + 1}` : ''}`} staticVisual={staticVisual} priority={priority && index === 0} onNaturalAspect={onNaturalAspect ? (aspectRatio) => onNaturalAspect(aspectRatio, index) : undefined} />;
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
