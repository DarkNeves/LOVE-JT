import { Camera, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { useAppServices } from '../../services/AppServicesProvider';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { MonthlyGoal } from '../../types/domain';
import { mapWithConcurrency } from '../../utils/limitedConcurrency';

const MAX_CONQUEST_PHOTOS = 10;

type PhotoDraft = {
  key: string;
  kind: 'existing' | 'new';
  photoId?: string;
  file?: File;
  previewUrl: string;
  fileSignature?: string;
};

export type ConquestPhotoUpdate = {
  id?: string;
  media_asset_id?: string;
};

function existingDrafts(goal: MonthlyGoal): PhotoDraft[] {
  return goal.completion_photos.map((photo) => ({
    key: `existing:${photo.id}`,
    kind: 'existing',
    photoId: photo.id,
    previewUrl: photo.media_url,
  }));
}

function signatureFor(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function ConquestPhotoEditor({
  goal,
  currentUserId,
  isOpen,
  onClose,
  onSave,
}: {
  goal: MonthlyGoal | null;
  currentUserId?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (goalId: string, photos: ConquestPhotoUpdate[]) => Promise<MonthlyGoal>;
}) {
  const { cloudinary } = useAppServices();
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef(new Set<string>());
  const uploadedRef = useRef(new Map<string, { assetId: string }>());
  const goalRef = useRef(goal);
  const [drafts, setDrafts] = useState<PhotoDraft[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  goalRef.current = goal;

  const releaseObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    const selectedGoal = goalRef.current;
    if (!isOpen || !selectedGoal) {
      releaseObjectUrls();
      uploadedRef.current.clear();
      setDrafts([]);
      return;
    }
    releaseObjectUrls();
    uploadedRef.current.clear();
    setDrafts(existingDrafts(selectedGoal));
    setError(null);
    setProgress(null);
  }, [goal?.id, isOpen, releaseObjectUrls]);

  useEffect(() => () => releaseObjectUrls(), [releaseObjectUrls]);

  const originalOrder = useMemo(
    () => goal?.completion_photos.map((photo) => `existing:${photo.id}`).join('|') ?? '',
    [goal]
  );
  const currentOrder = drafts.map((photo) => photo.key).join('|');
  const hasChanges = Boolean(goal) && originalOrder !== currentOrder;
  const canEdit = Boolean(goal && currentUserId && goal.spun_by === currentUserId);

  const choosePhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const candidates = [...(event.target.files ?? [])].filter((file) => file.type.startsWith('image/'));
    const knownSignatures = new Set(drafts.flatMap((photo) => photo.fileSignature ? [photo.fileSignature] : []));
    const additions: PhotoDraft[] = [];
    for (const file of candidates) {
      if (additions.length >= MAX_CONQUEST_PHOTOS - drafts.length) break;
      const fileSignature = signatureFor(file);
      if (knownSignatures.has(fileSignature)) continue;
      knownSignatures.add(fileSignature);
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.add(previewUrl);
      additions.push({
        key: `new:${Date.now()}:${additions.length}:${fileSignature}`,
        kind: 'new',
        file,
        previewUrl,
        fileSignature,
      });
    }
    if (additions.length) setDrafts((current) => [...current, ...additions]);
    event.target.value = '';
    setError(null);
  };

  const removePhoto = (photo: PhotoDraft) => {
    if (photo.kind === 'new') {
      URL.revokeObjectURL(photo.previewUrl);
      objectUrlsRef.current.delete(photo.previewUrl);
      uploadedRef.current.delete(photo.key);
    }
    setDrafts((current) => current.filter((candidate) => candidate.key !== photo.key));
    setError(null);
  };

  const movePhoto = (index: number, direction: -1 | 1) => {
    const destination = index + direction;
    if (destination < 0 || destination >= drafts.length) return;
    setDrafts((current) => {
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  };

  const close = () => {
    if (isSaving) return;
    releaseObjectUrls();
    uploadedRef.current.clear();
    onClose();
  };

  const save = async () => {
    if (!goal || !canEdit || isSaving || !hasChanges) return;
    if (drafts.length < 1 || drafts.length > MAX_CONQUEST_PHOTOS) {
      setError('A conquista precisa manter de 1 a 10 fotos.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const newPhotos = drafts.filter((photo) => photo.kind === 'new');
      const pendingPhotos = newPhotos.filter((photo) => !uploadedRef.current.has(photo.key));
      let uploadedCount = newPhotos.length - pendingPhotos.length;
      await mapWithConcurrency(pendingPhotos, 2, async (draft) => {
        if (!draft.file) throw new Error('Uma das novas fotos não está mais disponível.');
        const uploaded = await cloudinary.uploadMemoryImage(draft.file, goal.room_id);
        uploadedRef.current.set(draft.key, uploaded);
        uploadedCount += 1;
        setProgress(`Enviando foto ${uploadedCount} de ${newPhotos.length}…`);
        return uploaded;
      });
      const photos: ConquestPhotoUpdate[] = drafts.map((draft) => {
        if (draft.kind === 'existing' && draft.photoId) return { id: draft.photoId };
        const uploaded = uploadedRef.current.get(draft.key);
        if (!uploaded) throw new Error('Uma das novas fotos não foi enviada.');
        return { media_asset_id: uploaded.assetId };
      });
      setProgress('Atualizando a conquista…');
      await onSave(goal.id, photos);
      releaseObjectUrls();
      uploadedRef.current.clear();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar as fotos.');
    } finally {
      setProgress(null);
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen && Boolean(goal)}
      onClose={close}
      title="Editar fotos da conquista"
      description="As fotos que você não remover continuarão publicadas."
      size="lg"
      backdropVariant="strong-blur"
      resetScrollOnOpen
      className="conquest-photo-editor-modal"
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={isSaving}>Cancelar</Button>
          <Button onClick={() => void save()} isLoading={isSaving} disabled={!canEdit || !hasChanges || drafts.length < 1}>
            Salvar fotos
          </Button>
        </>
      )}
    >
      <div className="conquest-photo-editor">
        <div className="conquest-photo-editor__status" role="status">
          <span>{drafts.length}/{MAX_CONQUEST_PHOTOS} fotos</span>
          <strong className={hasChanges ? 'has-changes' : ''}>{hasChanges ? 'Alterações pendentes' : 'Sem alterações'}</strong>
        </div>
        <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={choosePhotos} />
        <Button
          type="button"
          variant="secondary"
          icon={<Camera />}
          onClick={() => inputRef.current?.click()}
          disabled={isSaving || drafts.length >= MAX_CONQUEST_PHOTOS}
        >
          Adicionar fotos
        </Button>
        <div className="conquest-photo-editor__grid" aria-label="Fotos atuais da conquista">
          {drafts.map((photo, index) => (
            <div key={photo.key}>
              <img
                src={photo.kind === 'existing' ? getCloudinaryImageUrl(photo.previewUrl, 'thumbnail') : photo.previewUrl}
                alt={`Foto ${index + 1} da conquista`}
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'low'}
                decoding="async"
              />
              <span>{index + 1}{photo.kind === 'new' ? ' · Nova' : ''}</span>
              <div>
                <button type="button" onClick={() => movePhoto(index, -1)} disabled={isSaving || index === 0} aria-label="Mover foto para trás"><ChevronLeft /></button>
                <button type="button" onClick={() => movePhoto(index, 1)} disabled={isSaving || index === drafts.length - 1} aria-label="Mover foto para frente"><ChevronRight /></button>
                <button type="button" onClick={() => removePhoto(photo)} disabled={isSaving} aria-label={`Remover foto ${index + 1}`}><Trash2 /></button>
              </div>
            </div>
          ))}
        </div>
        {drafts.length === 0 ? <p className="conquest-photo-editor__empty">Adicione pelo menos uma foto para salvar a conquista.</p> : null}
        {progress ? <p className="conquest-photo-editor__progress" role="status">{progress}</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </div>
    </Modal>
  );
}
