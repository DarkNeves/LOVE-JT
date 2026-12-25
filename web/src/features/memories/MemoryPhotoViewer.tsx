import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { Download, Send, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useDialogFocus } from '../../components/common/useDialogFocus';
import { MemoryDeleteControls } from './MemoryDeleteControls';
import { useMemoryPhotoActions } from './useMemoryPhotoActions';
import { useMemoryViewerGestures } from './useMemoryViewerGestures';

export interface MemoryViewerPhoto {
  id: string;
  imageUrl: string;
  source: string;
  alt: string;
  dateValue: string;
  kind: 'memoria' | 'conquista';
  position: number;
}

function MemoryPhotoViewerPanel({ photo, onClose, onDeletePhoto }: {
  photo: MemoryViewerPhoto;
  onClose: () => void;
  onDeletePhoto?: () => Promise<void>;
}) {
  const isPresent = useIsPresent();
  const reduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { action, feedback, runAction } = useMemoryPhotoActions(photo, isPresent);

  useDialogFocus(panelRef, true, onClose, false);
  useMemoryViewerGestures(viewportRef, imageRef, isPresent);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const blockNativeGesture = (event: Event) => {
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
    };
    const gestures = ['touchmove', 'gesturestart', 'gesturechange', 'gestureend'];
    for (const gesture of gestures) panel.addEventListener(gesture, blockNativeGesture, { passive: false });
    return () => {
      for (const gesture of gestures) panel.removeEventListener(gesture, blockNativeGesture);
    };
  }, []);

  const duration = reduceMotion ? 0 : 0.22;
  return (
    <motion.div
      ref={panelRef}
      className="memory-photo-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Visualizador individual de foto"
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <button data-dialog-initial-focus className="memory-photo-viewer__close" type="button" aria-label="Fechar foto" onClick={onClose} disabled={!isPresent}>
        <X size={21} />
      </button>
      <motion.div
        ref={viewportRef}
        data-custom-pinch="true"
        className="memory-photo-viewer__viewport"
        initial={{ scale: reduceMotion ? 1 : 0.985 }}
        animate={{ scale: 1 }}
        exit={{ scale: reduceMotion ? 1 : 0.985 }}
        transition={{ duration }}
        onAnimationComplete={() => viewportRef.current?.dispatchEvent(new Event('memory-viewer:measure'))}
      >
        <img ref={imageRef} src={photo.source} alt={photo.alt} draggable={false} onError={() => setImageFailed(true)} />
      </motion.div>
      <footer className="memory-photo-viewer__footer">
        {imageFailed ? <p role="alert">Não foi possível exibir esta foto.</p> : null}
        {feedback ? <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p> : null}
        <div className="memory-photo-viewer__actions" aria-busy={Boolean(action)}>
          <button type="button" aria-label="Baixar foto aberta" disabled={Boolean(action) || !isPresent} onClick={() => void runAction('download')}>
            <Download size={18} /><span>{action === 'download' ? 'Baixando…' : 'Baixar'}</span>
          </button>
          <button type="button" aria-label="Compartilhar foto aberta" disabled={Boolean(action) || !isPresent} onClick={() => void runAction('share')}>
            <Send size={18} /><span>{action === 'share' ? 'Preparando…' : 'Compartilhar'}</span>
          </button>
          {onDeletePhoto ? (
            <button type="button" aria-label="Apagar esta foto" disabled={Boolean(action) || !isPresent}
              onClick={() => setConfirmingDelete(true)}>
              <Trash2 size={18} /><span>Apagar</span>
            </button>
          ) : null}
        </div>
        {confirmingDelete && onDeletePhoto && isPresent ? (
          <MemoryDeleteControls photoOnly onDelete={onDeletePhoto} onDismiss={() => setConfirmingDelete(false)} />
        ) : null}
      </footer>
    </motion.div>
  );
}

export function MemoryPhotoViewer({ photo, isOpen, onClose, onExitComplete, onDeletePhoto }: {
  photo: MemoryViewerPhoto | null;
  isOpen: boolean;
  onClose: () => void;
  onDeletePhoto?: () => Promise<void>;
  onExitComplete: () => void;
}) {
  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {photo && isOpen ? <MemoryPhotoViewerPanel key={photo.id} photo={photo} onClose={onClose} onDeletePhoto={onDeletePhoto} /> : null}
    </AnimatePresence>,
    document.body,
  );
}
