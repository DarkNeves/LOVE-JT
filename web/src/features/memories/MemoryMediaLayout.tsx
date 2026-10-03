import { ImageOff } from 'lucide-react';
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';

import {
  decodeImageElement,
  imageElementMatchesSource,
  isImageElementRenderable,
  markImageReady
} from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { MemoryAspectRatio, MemoryLayout } from '../../types/domain';
import { ProfileFeedPinchZoom } from '../profile/ProfileFeedPinchZoom';
import {
  type MemoryMediaItem,
  fivePhotoFeaturedIndex,
  memoryAspectRatioCss,
  memoryAspectRatioValue,
  memoryFeedImageVariant,
  type MemoryFeedImageVariant
} from '../../utils/memoryDisplay';

const MemoryMediaImage = memo(function MemoryMediaImage({ item, variant, previewSource, alt, staticVisual, priority, onNaturalAspect }: {
  item: MemoryMediaItem;
  variant: MemoryFeedImageVariant;
  previewSource?: string;
  alt: string;
  staticVisual: boolean;
  priority: boolean;
  onNaturalAspect?: (aspectRatio: number) => void;
}) {
  const source = item.url.startsWith('blob:') ? item.url : getCloudinaryImageUrl(item.url, variant);
  const exportSource = item.url.startsWith('blob:') ? item.url : getCloudinaryImageUrl(item.url, 'viewer');
  const imageRef = useRef<HTMLImageElement>(null);
  const [loadState, setLoadState] = useState<{ source: string; status: 'loading' | 'ready' | 'error' }>(
    () => ({ source, status: 'loading' })
  );
  const status = loadState.source === source ? loadState.status : 'loading';
  const hasDistinctPreview = Boolean(previewSource && previewSource !== source);
  const confirmRenderable = useCallback((image: HTMLImageElement | null) => {
    if (!image || !isImageElementRenderable(image, source)) return false;
    markImageReady(source);
    setLoadState((current) => current.source === source && current.status === 'ready'
      ? current
      : { source, status: 'ready' });
    return true;
  }, [source]);

  useLayoutEffect(() => {
    confirmRenderable(imageRef.current);
  }, [confirmRenderable]);

  return (
    <>
      {hasDistinctPreview && status !== 'ready' ? (
        <img
          className="memory-media__cached-preview is-ready"
          src={previewSource}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            objectPosition: `${item.x}% ${item.y}%`,
            transform: `scale(${item.zoom})`,
            transformOrigin: `${item.x}% ${item.y}%`
          }}
        />
      ) : null}
      {status === 'loading' && !hasDistinctPreview ? <span className="memory-media__skeleton skeleton-panel" aria-hidden="true" /> : null}
      {status !== 'error' ? (
        <img
          ref={imageRef}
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
            if (!confirmRenderable(image)) return;
            onNaturalAspect?.(image.naturalWidth / image.naturalHeight);
            void decodeImageElement(image, source);
          }}
          onError={(event) => {
            const image = event.currentTarget;
            if (!image.complete || image.naturalWidth > 0 || !imageElementMatchesSource(image, source)) return;
            setLoadState({ source, status: 'error' });
          }}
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
  selectedPreviewSource,
  staticVisual = false,
  priority = false,
  mediaHeightPercent = 100,
  interactiveMode = 'default',
  onSelect,
  onNaturalAspect
}: {
  items: MemoryMediaItem[];
  layout: MemoryLayout;
  aspectRatio: MemoryAspectRatio;
  alt: string;
  selectedId?: string;
  selectedPreviewSource?: string;
  staticVisual?: boolean;
  priority?: boolean;
  mediaHeightPercent?: number;
  interactiveMode?: 'default' | 'profile-feed' | 'memories-feed';
  onSelect?: (item: MemoryMediaItem, index: number, source?: string) => void;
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
        const isSelected = selectedId === item.id;
        const content = <MemoryMediaImage item={item} variant={variant} previewSource={isSelected ? selectedPreviewSource : undefined} alt={`${alt}${items.length > 1 ? ` — foto ${index + 1}` : ''}`} staticVisual={staticVisual} priority={priority && (selectedId ? isSelected : index === 0)} onNaturalAspect={onNaturalAspect ? (aspectRatio) => onNaturalAspect(aspectRatio, index) : undefined} />;
        if ((interactiveMode === 'profile-feed' || interactiveMode === 'memories-feed') && !staticVisual) {
          return (
            <ProfileFeedPinchZoom
              key={item.id}
              mediaKey={`${item.id}:${item.url}:${variant}:${item.x}:${item.y}:${item.zoom}:${layout}:${aspectRatio}:${items.length}:${mediaHeightPercent}:${isSelected ? selectedPreviewSource ?? '' : ''}`}
              className={className}
              onOpen={interactiveMode === 'memories-feed' && onSelect ? (source) => onSelect(item, index, source ?? getCloudinaryImageUrl(item.url, variant)) : undefined}
              ariaLabel={`Abrir foto ${index + 1} de ${items.length}: ${alt}`}
            >
              {content}
            </ProfileFeedPinchZoom>
          );
        }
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
