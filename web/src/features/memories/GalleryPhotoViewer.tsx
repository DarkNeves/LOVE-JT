import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Download, ImageOff, LoaderCircle, MoreHorizontal, Send, X } from 'lucide-react';
import { memo, type RefObject, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { BottomSheet } from '../../components/common/BottomSheet';
import { useDialogFocus } from '../../components/common/useDialogFocus';
import { isImageReady, markImageReady } from '../../services/imageLoading';
import type { MemoryViewerPhoto } from './MemoryPhotoViewer';
import { useGalleryImageBuffer } from './useGalleryImageBuffer';
import { useGallerySwipe } from './useGallerySwipe';
import { useMemoryPhotoActions } from './useMemoryPhotoActions';
import { useMemoryViewerGestures } from './useMemoryViewerGestures';

export interface GalleryViewerSelection {
  photos: MemoryViewerPhoto[];
  photoId: string;
}

const GallerySlide = memo(function GallerySlide({ photo, active, offset, imageRef }: {
  photo: MemoryViewerPhoto; active: boolean; offset: number; imageRef: RefObject<HTMLImageElement | null>;
}) {
  const [ready, setReady] = useState(() => isImageReady(photo.source));
  const [failed, setFailed] = useState(false);
  return <div className="gallery-photo-viewer__slide" aria-hidden={!active} style={{ left: `${offset * 100}%` }}>
    {!ready && !failed ? <LoaderCircle className="gallery-photo-viewer__loading" size={24} aria-hidden="true" /> : null}
    {failed ? <ImageOff size={28} role={active ? 'img' : undefined} aria-label="Foto indisponível" /> : null}
    <img ref={active ? imageRef : undefined} src={photo.source} alt={active ? 'Foto da Galeria' : ''}
      draggable={false} decoding="async" fetchPriority={active ? 'high' : 'low'}
      onLoad={(event) => {
        if (!event.currentTarget.naturalWidth) return;
        markImageReady(photo.source); setReady(true);
      }}
      onError={() => setFailed(true)} style={failed ? { display: 'none' } : undefined} />
  </div>;
});

function GalleryViewerPanel({ selection, onClose, onGoToMemory }: {
  selection: GalleryViewerSelection;
  onClose: () => void;
  onGoToMemory: (photoId: string) => void;
}) {
  const isPresent = useIsPresent();
  const reduceMotion = Boolean(useReducedMotion());
  const panelRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const goAfterMenuRef = useRef<string | null>(null);
  const [index, setIndex] = useState(() => Math.max(0, selection.photos.findIndex((photo) => photo.id === selection.photoId)));
  const photo = selection.photos[index];
  const [menuOpen, setMenuOpen] = useState(false);
  const { action, feedback, runAction } = useMemoryPhotoActions(photo, isPresent);

  useDialogFocus(panelRef, true, onClose, false);
  useMemoryViewerGestures(viewportRef, imageRef, isPresent && !menuOpen, undefined, photo.id);
  const swipe = useGallerySwipe(viewportRef, trackRef, index, selection.photos.length, isPresent && !menuOpen, reduceMotion, setIndex);
  const cachedSlides = useGalleryImageBuffer(selection.photos, index, isPresent);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const block = (event: Event) => {
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
    };
    const gestures = ['touchmove', 'gesturestart', 'gesturechange', 'gestureend'];
    for (const gesture of gestures) panel.addEventListener(gesture, block, { passive: false });
    return () => {
      for (const gesture of gestures) panel.removeEventListener(gesture, block);
    };
  }, []);

  const duration = reduceMotion ? 0 : 0.22;
  return <>
    <motion.div
      ref={panelRef} className="memory-photo-viewer gallery-photo-viewer"
      role="dialog" aria-modal="true" aria-label="Visualizador da Galeria" tabIndex={-1}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onKeyDownCapture={(event) => {
        if (menuOpen || !isPresent) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault(); swipe(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}
    >
      <button data-dialog-initial-focus className="memory-photo-viewer__close" type="button" aria-label="Fechar foto" onClick={onClose} disabled={!isPresent}><X size={21} /></button>
      <button className="gallery-photo-viewer__more" type="button" aria-label="Opções da foto" aria-haspopup="dialog" aria-expanded={menuOpen} disabled={!isPresent} onClick={() => setMenuOpen(true)}><MoreHorizontal size={22} /></button>
      <motion.div
        ref={viewportRef} data-custom-pinch="true" className="memory-photo-viewer__viewport"
        initial={{ scale: reduceMotion ? 1 : 0.985 }} animate={{ scale: 1 }} exit={{ scale: reduceMotion ? 1 : 0.985 }} transition={{ duration }}
        onAnimationComplete={() => viewportRef.current?.dispatchEvent(new Event('memory-viewer:measure'))}
      >
        <div ref={trackRef} className="gallery-photo-viewer__track">
          {cachedSlides.map((position) => {
            const item = selection.photos[position];
            return <GallerySlide key={item.id} photo={item} active={position === index} offset={position - index + 1} imageRef={imageRef} />;
          })}
        </div>
      </motion.div>
      {feedback && !menuOpen ? <div className="gallery-photo-viewer__feedback" role={feedback.error ? 'alert' : 'status'}>{feedback.message}</div> : null}
    </motion.div>
    <BottomSheet isOpen={menuOpen && isPresent} onClose={() => setMenuOpen(false)} ariaLabel="Opções da foto"
      className="memory-options-sheet" backdropClassName="gallery-photo-options-backdrop"
      onExitComplete={() => {
        const id = goAfterMenuRef.current; goAfterMenuRef.current = null;
        if (id && isPresent) onGoToMemory(id);
      }}>
      <span className="memory-options-sheet__handle" aria-hidden="true" />
      <header><span className="eyebrow">FOTO</span><h2>Opções</h2></header>
      <div className="memory-options-sheet__actions" aria-busy={Boolean(action)}>
        <button type="button" disabled={!isPresent} onClick={() => { goAfterMenuRef.current = photo.id; setMenuOpen(false); }}>
          <span><ArrowLeft size={19} /></span><div><strong>Ir até esta imagem em Memórias</strong></div>
        </button>
        <button type="button" disabled={Boolean(action) || !isPresent} onClick={() => void runAction('download')}>
          <span><Download size={19} /></span><div><strong>{action === 'download' ? 'Baixando…' : 'Baixar'}</strong></div>
        </button>
        <button type="button" disabled={Boolean(action) || !isPresent} onClick={() => void runAction('share')}>
          <span><Send size={19} /></span><div><strong>{action === 'share' ? 'Preparando…' : 'Compartilhar'}</strong></div>
        </button>
      </div>
      {feedback ? <p className="memory-options-sheet__error" role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p> : null}
    </BottomSheet>
  </>;
}

export function GalleryPhotoViewer({ selection, isOpen, onClose, onExitComplete, onGoToMemory }: {
  selection: GalleryViewerSelection | null;
  isOpen: boolean;
  onClose: () => void;
  onExitComplete: () => void;
  onGoToMemory: (photoId: string) => void;
}) {
  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {selection && isOpen && selection.photos.length ? <GalleryViewerPanel selection={selection} onClose={onClose} onGoToMemory={onGoToMemory} /> : null}
    </AnimatePresence>, document.body,
  );
}
