import { useEffect, useRef, useState } from 'react';

import { markImageReady } from '../../services/imageLoading';
import type { MemoryViewerPhoto } from './MemoryPhotoViewer';

const MAX_SESSION_IMAGES = 10;

export function galleryCacheWindow(count: number, index: number, previous: number[]) {
  const neighbors = [index, index - 1, index + 1, index + 2, index + 3].filter(position => position >= 0 && position < count);
  const recent = [...previous.filter(position => position !== index), index];
  const retained = [...new Set([...neighbors, ...recent.slice().reverse()])].slice(0, MAX_SESSION_IMAGES);
  const visited = recent.filter(position => retained.includes(position));
  const slides = [...new Set([...visited, index - 1, index, index + 1])]
    .filter(position => position >= 0 && position < count).sort((a, b) => a - b);
  return { visited, retained, slides };
}

/** Keep recently viewed slides alive, with three ahead and two background requests. */
export function useGalleryImageBuffer(photos: MemoryViewerPhoto[], index: number, active: boolean) {
  const entries = useRef(new Map<string, { image: HTMLImageElement; source: string; status: 'queued' | 'loading' | 'ready' | 'error' }>());
  const order = useRef<string[]>([]);
  const [windowState, setWindowState] = useState(() => ({ photos, index, ...galleryCacheWindow(photos.length, index, []) }));
  let window = windowState;
  if (window.photos !== photos || window.index !== index) {
    window = { photos, index, ...galleryCacheWindow(photos.length, index, window.photos === photos ? window.visited : []) };
    setWindowState(window);
  }
  const { retained, slides } = window;

  useEffect(() => {
    const wanted = active ? [index + 1, index - 1, index + 2, index + 3]
      .map((position) => photos[position]).filter((photo): photo is MemoryViewerPhoto => Boolean(photo)) : [];
    const retainedSources = new Map(retained.map(position => [photos[position].id, photos[position].source]));
    for (const [id, entry] of entries.current) {
      if (active && retainedSources.get(id) === entry.source) continue;
      entry.image.onload = entry.image.onerror = null;
      entry.image.src = '';
      entries.current.delete(id);
    }
    for (const photo of wanted) {
      if (entries.current.has(photo.id)) continue;
      const image = new Image();
      image.decoding = 'async';
      image.fetchPriority = photo.id === photos[index + 1]?.id ? 'auto' : 'low';
      entries.current.set(photo.id, { image, source: photo.source, status: 'queued' });
    }
    order.current = wanted.map((photo) => photo.id);
    const pump = () => {
      let loading = [...entries.current.values()].filter((entry) => entry.status === 'loading').length;
      for (const id of order.current) {
        if (loading >= 2) break;
        const entry = entries.current.get(id);
        if (!entry || entry.status !== 'queued') continue;
        entry.status = 'loading'; loading += 1;
        entry.image.onload = () => {
          if (entries.current.get(id) !== entry) return;
          entry.status = entry.image.naturalWidth ? 'ready' : 'error';
          if (entry.status === 'ready') markImageReady(entry.source);
          pump();
        };
        entry.image.onerror = () => {
          if (entries.current.get(id) !== entry) return;
          entry.status = 'error'; pump();
        };
        entry.image.src = entry.source;
      }
    };
    pump();
  }, [active, index, photos, retained]);

  useEffect(() => () => {
    for (const entry of entries.current.values()) {
      entry.image.onload = entry.image.onerror = null;
      entry.image.src = '';
    }
    entries.current.clear();
  }, []);
  return slides;
}
