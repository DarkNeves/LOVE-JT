import { ImageOff } from 'lucide-react';
import { useState } from 'react';

import { getCloudinaryImageUrl } from '../../services/posts';
import type { MemoryAspectRatio, MemoryLayout } from '../../types/domain';
import {
  type MemoryMediaItem,
  memoryAspectRatioCss
} from '../../utils/memoryDisplay';

function MemoryMediaImage({ item, alt, onNaturalAspect }: { item: MemoryMediaItem; alt: string; onNaturalAspect?: (aspectRatio: number) => void }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const source = item.url.startsWith('blob:') ? item.url : getCloudinaryImageUrl(item.url);
  return (
    <>
      {status === 'loading' ? <span className="memory-media__skeleton skeleton-panel" aria-hidden="true" /> : null}
      {status !== 'error' ? (
        <img
          className={status === 'ready' ? 'is-ready' : ''}
          src={source}
          alt={alt}
          loading="lazy"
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
  onSelect,
  onNaturalAspect
}: {
  items: MemoryMediaItem[];
  layout: MemoryLayout;
  aspectRatio: MemoryAspectRatio;
  alt: string;
  selectedId?: string;
  onSelect?: (item: MemoryMediaItem, index: number) => void;
  onNaturalAspect?: (aspectRatio: number, index: number) => void;
}) {
  return (
    <div
      className={`memory-media memory-media--${layout} memory-media--count-${Math.min(items.length, 5)}`}
      style={{ aspectRatio: memoryAspectRatioCss[aspectRatio] }}
    >
      {items.map((item, index) => {
        const content = <MemoryMediaImage item={item} alt={`${alt}${items.length > 1 ? ` — foto ${index + 1}` : ''}`} onNaturalAspect={(aspectRatio) => onNaturalAspect?.(aspectRatio, index)} />;
        return onSelect ? (
          <button
            key={item.id}
            type="button"
            className={selectedId === item.id ? 'is-selected' : ''}
            onClick={() => onSelect(item, index)}
            aria-label={`Abrir foto ${index + 1} de ${items.length}`}
          >{content}</button>
        ) : <div key={item.id} className={selectedId === item.id ? 'is-selected' : ''}>{content}</div>;
      })}
    </div>
  );
}
