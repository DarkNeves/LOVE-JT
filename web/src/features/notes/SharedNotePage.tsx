import { Heart, RefreshCw, Save } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useState } from 'react';

import { Button } from '../../components/common/Button';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { ErrorState } from '../../components/common/PageStatus';
import { PageHeader } from '../../components/common/PageHeader';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CoupleNote } from '../../types/domain';
import { markHomeActivity } from '../../utils/homeActivity';
import { loadSessionData, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

const TITLE_LIMIT = 120;
const DESCRIPTION_LIMIT = 500;

export function SharedNotePage() {
  const { notes } = useAppServices();
  const { room, userId, user, partner } = useSessionBootstrap();
  const cacheKey = `note:${room?.room_id ?? ''}:${userId ?? ''}`;
  const cached = readSessionData<CoupleNote | null>(cacheKey);
  const [note, setNote] = useState<CoupleNote | null>(() => cached.hit ? cached.value : null);
  const [title, setTitle] = useState(() => cached.hit ? cached.value?.title ?? '' : '');
  const [description, setDescription] = useState(() => cached.hit ? cached.value?.description ?? '' : '');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cached.hit ? 'ready' : 'loading');
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (preserveDraft = false, force = false) => {
    if (!room?.room_id || !userId) return;
    if (!preserveDraft && !readSessionData<CoupleNote | null>(cacheKey).hit) setStatus('loading');
    try {
      const current = await loadSessionData(cacheKey, () => notes.get(room.room_id, userId), force);
      setNote(current);
      if (!preserveDraft) {
        setTitle(current?.title ?? '');
        setDescription(current?.description ?? '');
        setIsDirty(false);
      }
      setStatus('ready');
      setError(null);
    } catch (reason) {
      setStatus('error');
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o recado.');
    }
  }, [cacheKey, notes, room?.room_id, userId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-note-editor',
      roomId: room.room_id,
      notes: true,
      onNotesChanged: () => void load(isDirty, true)
    });
  }, [isDirty, load, room?.room_id]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!room?.room_id || !userId || !title.trim()) return;
    setIsSaving(true);
    setError(null);
    try {
      const updated = await notes.update(room.room_id, userId, title.trim(), description);
      writeSessionData(cacheKey, updated);
      setNote(updated);
      setTitle(updated.title);
      setDescription(updated.description ?? '');
      setIsDirty(false);
      setStatus('ready');
      markHomeActivity(room.room_id, 'note', new Date(updated.updated_at).getTime());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar o recado.');
    } finally {
      setIsSaving(false);
    }
  };

  const authorName = note?.author_user_id === userId ? user?.username : partner?.username;

  return (
    <PageTransition>
      <div className="app-page note-page">
        <PageHeader
          eyebrow="UM RECADO PARA NÓS"
          title="Recado compartilhado"
          action={<span className="page-header-heart" aria-hidden="true"><Heart fill="currentColor" /></span>}
        />

        {status === 'loading' ? (
          <ContentSkeleton variant="note" label="Abrindo o recado de vocês…" />
        ) : status === 'error' && !note ? (
          <ErrorState message={error ?? undefined} onRetry={() => void load(false, true)} />
        ) : (
          <form className="note-editor" onSubmit={save}>
            <div className="note-editor__paper" aria-label="Recado compartilhado">
              <Heart size={22} fill="currentColor" aria-hidden="true" />
              <label className="field note-editor__field" htmlFor="shared-note-title">
                <span>Título</span>
                <input
                  id="shared-note-title"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setIsDirty(event.target.value !== (note?.title ?? '') || description !== (note?.description ?? ''));
                  }}
                  maxLength={TITLE_LIMIT}
                  placeholder="Te amo"
                  required
                />
              </label>
              <label className="field note-editor__field" htmlFor="shared-note-description">
                <span>Descrição <small>(opcional)</small></span>
                <textarea
                  id="shared-note-description"
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setIsDirty(title !== (note?.title ?? '') || event.target.value !== (note?.description ?? ''));
                  }}
                  maxLength={DESCRIPTION_LIMIT}
                  rows={5}
                  placeholder="Espero que seu dia seja incrível 💗"
                />
              </label>
              <div className="note-editor__meta">
                <span>
                  {note ? [authorName, new Date(note.updated_at).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ') : 'Escreva o primeiro recado de vocês'}
                </span>
                <span>{description.length}/{DESCRIPTION_LIMIT}</span>
              </div>
            </div>
            <p className="form-hint">Ao salvar, este texto substitui o recado atual para os dois.</p>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <div className="note-editor__actions">
              <Button
                type="button"
                variant="ghost"
                icon={<RefreshCw size={17} />}
                onClick={() => void load(false, true)}
                disabled={isSaving}
              >
                Recarregar
              </Button>
              <Button
                type="submit"
                icon={<Save size={18} />}
                isLoading={isSaving}
                disabled={!title.trim() || !isDirty}
              >
                {note ? 'Atualizar recado' : 'Salvar recado'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </PageTransition>
  );
}
