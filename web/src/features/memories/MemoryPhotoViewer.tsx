import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { Download, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useDialogFocus } from '../../components/common/useDialogFocus';
import { canShareFile, isCanceledShare, isUnsupportedShare, shareImageFile } from '../../utils/imageFileShare';
import { prepareImageDownload, triggerImageDownload, type PreparedImageDownload } from './memoryImageActions';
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

function MemoryPhotoViewerPanel({ photo, onClose }: {
  photo: MemoryViewerPhoto;
  onClose: () => void;
}) {
  const isPresent = useIsPresent();
  const reduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const preparedRef = useRef<PreparedImageDownload | null>(null);
  const actionRef = useRef(false);
  const activeRef = useRef(isPresent);
  const abortRef = useRef<AbortController | null>(null);
  const [action, setAction] = useState<'download' | 'share' | null>(null);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  activeRef.current = isPresent;

  useDialogFocus(panelRef, true, onClose);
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

  useEffect(() => () => {
    abortRef.current?.abort();
    preparedRef.current = null;
  }, []);

  useEffect(() => {
    if (isPresent) return;
    abortRef.current?.abort();
  }, [isPresent]);

  const runAction = async (nextAction: 'download' | 'share') => {
    if (actionRef.current || !activeRef.current) return;
    actionRef.current = true;
    setAction(nextAction);
    setFeedback(null);
    try {
      if (!preparedRef.current) {
        const controller = new AbortController();
        abortRef.current = controller;
        preparedRef.current = await prepareImageDownload(photo.imageUrl, photo.dateValue, photo.kind, photo.position, controller.signal);
      }
      if (!activeRef.current) return;
      const image = preparedRef.current;
      if (nextAction === 'download') {
        triggerImageDownload(image);
      } else {
        const file = typeof File === 'function' ? new File([image.blob], image.filename, { type: image.mime }) : null;
        if (!file || !canShareFile(file)) {
          triggerImageDownload(image);
          setFeedback({ error: false, message: 'Compartilhamento indisponível; a foto foi baixada.' });
        } else {
          try {
            await shareImageFile(file);
          } catch (reason) {
            if (!activeRef.current || isCanceledShare(reason)) return;
            if (isUnsupportedShare(reason)) {
              triggerImageDownload(image);
              setFeedback({ error: false, message: 'Compartilhamento indisponível; a foto foi baixada.' });
            } else {
              setFeedback({ error: true, message: 'A foto está pronta. Toque em Compartilhar novamente ou use Baixar.' });
            }
          }
        }
      }
    } catch {
      if (activeRef.current) setFeedback({ error: true, message: 'Não foi possível preparar esta foto. Tente novamente.' });
    } finally {
      actionRef.current = false;
      if (activeRef.current) setAction(null);
    }
  };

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
        </div>
      </footer>
    </motion.div>
  );
}

export function MemoryPhotoViewer({ photo, isOpen, onClose, onExitComplete }: {
  photo: MemoryViewerPhoto | null;
  isOpen: boolean;
  onClose: () => void;
  onExitComplete: () => void;
}) {
  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {photo && isOpen ? <MemoryPhotoViewerPanel key={photo.id} photo={photo} onClose={onClose} /> : null}
    </AnimatePresence>,
    document.body,
  );
}
