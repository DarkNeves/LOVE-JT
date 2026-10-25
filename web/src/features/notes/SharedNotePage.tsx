import { ArrowLeft, Heart, RefreshCw, Save } from 'lucide-react';
import { type CSSProperties, type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { LOVE_COLOR_PRESETS, LoveColorPicker, type LoveColorOption } from '../../components/common/LoveColorPicker';
import { ErrorState } from '../../components/common/PageStatus';
import { PageHeader } from '../../components/common/PageHeader';
import { TextAreaField, TextField } from '../../components/common/TextField';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { CoupleNote } from '../../types/domain';
import { markHomeActivity } from '../../utils/homeActivity';
import { isSessionDataAccessDenied, loadSessionData, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

const TITLE_LIMIT = 120;
const DESCRIPTION_LIMIT = 500;
const DEFAULT_NOTE_BACKGROUND = '#F3F5F7';
const NOTE_COLOR_OPTIONS: readonly LoveColorOption[] = [
  { value: null, label: 'Padrão', color: DEFAULT_NOTE_BACKGROUND },
  ...LOVE_COLOR_PRESETS
];
const NOTE_TEXT_COLOR_OPTIONS: readonly LoveColorOption<'white' | 'black'>[] = [
  { value: null, label: 'Automática', color: 'var(--text-strong)' },
  { value: 'white', label: 'Branco', color: '#FFFFFF' },
  { value: 'black', label: 'Preto', color: '#111111' }
];

function noteCardStyle(backgroundColor: string | null, textColor: 'white' | 'black' | null): CSSProperties | undefined {
  if (!backgroundColor && !textColor) return undefined;
  return {
    '--note-card-color': backgroundColor ?? undefined,
    color: textColor === 'white' ? '#FFFFFF' : textColor === 'black' ? '#000000' : undefined
  } as CSSProperties;
}

export function SharedNotePage({ onRequestClose }: { onRequestClose?: () => void } = {}) {
  const navigate = useNavigate();
  const savingRef = useRef(false);
  const readVersion = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const { notes } = useAppServices();
  const { room, userId, user, partner } = useSessionBootstrap();
  const cacheKey = `note:${room?.room_id ?? ''}:${userId ?? ''}`;
  const cached = readSessionData<CoupleNote | null>(cacheKey);
  const [note, setNote] = useState<CoupleNote | null>(() => cached.hit ? cached.value : null);
  const [title, setTitle] = useState(() => cached.hit ? cached.value?.title ?? '' : '');
  const [description, setDescription] = useState(() => cached.hit ? cached.value?.description ?? '' : '');
  const [backgroundColor, setBackgroundColor] = useState<string | null>(() => cached.hit ? cached.value?.card_background_color ?? null : null);
  const [textColor, setTextColor] = useState<'white' | 'black' | null>(() => cached.hit ? cached.value?.card_text_color ?? null : null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cached.hit ? 'ready' : 'loading');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDirty = title !== (note?.title ?? '')
    || description !== (note?.description ?? '')
    || backgroundColor !== (note?.card_background_color ?? null)
    || textColor !== (note?.card_text_color ?? null);
  const backgroundUsesCustom = Boolean(backgroundColor && !LOVE_COLOR_PRESETS.some((option) => option.value === backgroundColor.toUpperCase()));

  const load = useCallback(async (preserveDraft = false, force = false) => {
    if (!room?.room_id || !userId) return;
    const version = ++readVersion.current;
    if (!preserveDraft && !readSessionData<CoupleNote | null>(cacheKey).hit) setStatus('loading');
    try {
      const current = await loadSessionData(cacheKey, () => notes.get(room.room_id), force);
      if (version !== readVersion.current) return;
      setNote(current);
      if (!preserveDraft) {
        setTitle(current?.title ?? '');
        setDescription(current?.description ?? '');
        setBackgroundColor(current?.card_background_color ?? null);
        setTextColor(current?.card_text_color ?? null);
      }
      setStatus('ready');
      setError(null);
    } catch (reason) {
      if (version !== readVersion.current) return;
      if (isSessionDataAccessDenied(reason)) {
        setNote(null); setTitle(''); setDescription(''); setBackgroundColor(null); setTextColor(null);
      }
      setStatus('error');
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o recado.');
    }
  }, [cacheKey, notes, room?.room_id, userId]);

  useEffect(() => { void load(); return () => { readVersion.current++; }; }, [load]);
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
    if (savingRef.current || !room?.room_id || !userId || !title.trim()) return;
    savingRef.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const updated = await notes.update(room.room_id, title.trim(), description, backgroundColor, textColor);
      writeSessionData(cacheKey, updated);
      setNote(updated);
      setTitle(updated.title);
      setDescription(updated.description ?? '');
      setBackgroundColor(updated.card_background_color ?? null);
      setTextColor(updated.card_text_color ?? null);
      setStatus('ready');
      markHomeActivity(room.room_id, 'note', new Date(updated.updated_at).getTime());
      if (mountedRef.current) navigate('/app/home', { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar o recado.');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const authorName = note?.author_user_id === userId ? user?.username : partner?.username;

  return (
    <PageTransition>
      <div className="app-page note-page">
        {onRequestClose ? <button className="back-link page-back" type="button" onClick={onRequestClose}><ArrowLeft size={18} aria-hidden="true" />Voltar</button> : null}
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
            <div
              className={`note-editor__paper${backgroundColor || textColor ? ' has-custom-colors' : ''}${backgroundColor ? ' has-custom-background' : ''}`}
              style={noteCardStyle(backgroundColor, textColor)}
              aria-label="Recado compartilhado"
            >
              <Heart size={22} fill="currentColor" aria-hidden="true" />
              <TextField
                label="Título"
                fieldClassName="note-editor__field"
                id="shared-note-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={TITLE_LIMIT}
                placeholder="Te amo"
                required
              />
              <TextAreaField
                label={<>Descrição <small>(opcional)</small></>}
                fieldClassName="note-editor__field"
                id="shared-note-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={DESCRIPTION_LIMIT}
                rows={5}
                placeholder="Espero que seu dia seja incrível 💗"
              />
              <div className="note-editor__meta">
                <span>
                  {note ? [authorName, new Date(note.updated_at).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ') : 'Escreva o primeiro recado de vocês'}
                </span>
                <span>{description.length}/{DESCRIPTION_LIMIT}</span>
              </div>
            </div>
            <section className="note-appearance-controls" aria-labelledby="note-appearance-title">
              <h3 id="note-appearance-title" className="note-appearance-controls__title">Aparência do cartão</h3>
              <LoveColorPicker
                panelPresentation="bottom-sheet"
                label="Cor de fundo"
                value={backgroundColor}
                previewColor={backgroundColor ?? DEFAULT_NOTE_BACKGROUND}
                options={NOTE_COLOR_OPTIONS}
                customColor={backgroundColor ?? DEFAULT_NOTE_BACKGROUND}
                customSelected={backgroundUsesCustom}
                onSelect={setBackgroundColor}
                onCustomColorChange={setBackgroundColor}
              />
              <LoveColorPicker
                panelPresentation="bottom-sheet"
                label="Cor do texto"
                value={textColor}
                previewColor={textColor === 'white' ? '#FFFFFF' : textColor === 'black' ? '#111111' : 'var(--text-strong)'}
                options={NOTE_TEXT_COLOR_OPTIONS}
                customColor={textColor === 'white' ? '#FFFFFF' : '#111111'}
                customSelected={false}
                onSelect={setTextColor}
                onCustomColorChange={() => undefined}
                allowCustom={false}
              />
              {backgroundColor || textColor ? <button className="note-appearance-reset" type="button" onClick={() => { setBackgroundColor(null); setTextColor(null); }}>Usar aparência padrão</button> : null}
            </section>
            <p className="form-hint">Ao salvar, este texto substitui o recado atual para os dois.</p>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <div className="note-editor__actions">
              <Button
                type="button"
                variant="ghost"
                icon={<RefreshCw size={17} aria-hidden="true" />}
                onClick={() => void load(false, true)}
                disabled={isSaving}
              >
                Recarregar
              </Button>
              <Button
                type="submit"
                icon={<Save size={18} aria-hidden="true" />}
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
