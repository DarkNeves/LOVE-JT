import { useLayoutEffect, useRef, useState } from 'react';
import { useAppServices } from '../../services/AppServicesProvider';
import { isIOSDevice } from '../../utils/device';

import { canShareFile, isCanceledShare, isUnsupportedShare, shareImageFile } from '../../utils/imageFileShare';
import { downloadImage, prepareImageDownload, triggerImageDownload, type PreparedImageDownload } from './memoryImageActions';
import type { MemoryViewerPhoto } from './MemoryPhotoViewer';

/** Prepare only the selected photo, on demand; share and download reuse its blob. */
export function useMemoryPhotoActions(photo: MemoryViewerPhoto, active: boolean) {
  const { cloudinary } = useAppServices();
  const preparedRef = useRef<PreparedImageDownload | null>(null);
  const actionRef = useRef(false);
  const activeRef = useRef(active);
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const [action, setAction] = useState<'download' | 'share' | null>(null);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);
  activeRef.current = active;

  useLayoutEffect(() => {
    generationRef.current += 1;
    preparedRef.current = null;
    actionRef.current = false;
    setAction(null);
    setFeedback(null);
    return () => {
      generationRef.current += 1;
      abortRef.current?.abort();
      preparedRef.current = null;
    };
  }, [photo.id, photo.imageUrl]);

  useLayoutEffect(() => {
    if (!active) abortRef.current?.abort();
  }, [active]);

  const runAction = async (nextAction: 'download' | 'share') => {
    if (actionRef.current || !activeRef.current) return;
    const generation = generationRef.current;
    const isCurrent = () => activeRef.current && generationRef.current === generation;
    actionRef.current = true;
    setAction(nextAction);
    setFeedback(null);
    try {
      if (nextAction === 'download' && isIOSDevice()) {
        const controller = new AbortController();
        abortRef.current = controller;
        await downloadImage(photo.imageUrl, photo.dateValue, photo.kind,
          { photoId: photo.id, createUrl: cloudinary.createImageDownload }, photo.position, controller.signal);
        return;
      }
      if (!preparedRef.current) {
        const controller = new AbortController();
        abortRef.current = controller;
        const prepared = await prepareImageDownload(photo.imageUrl, photo.dateValue, photo.kind, photo.position, controller.signal);
        if (!isCurrent()) return;
        preparedRef.current = prepared;
      }
      if (!isCurrent()) return;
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
            if (!isCurrent() || isCanceledShare(reason)) return;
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
      if (isCurrent()) setFeedback({ error: true, message: 'Não foi possível preparar esta foto. Tente novamente.' });
    } finally {
      if (isCurrent()) {
        actionRef.current = false;
        setAction(null);
      }
    }
  };

  return { action, feedback, runAction };
}
