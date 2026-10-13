import {
  ArrowLeft,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  History,
  Heart,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  X
} from 'lucide-react';
import { type ChangeEvent, type CSSProperties, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { LoveDatePicker } from '../../components/common/LoveDatePicker';
import { Modal } from '../../components/common/Modal';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PhotoViewer } from '../../components/modals/PhotoViewer';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { getCloudinaryImageUrl } from '../../services/posts';
import { subscribeToRoomChanges } from '../../services/realtime';
import type { MonthlyGoal } from '../../types/domain';
import { formatDateOnly, localDateInputValue } from '../../utils/date';
import { markHomeActivity } from '../../utils/homeActivity';
import { mapWithConcurrency } from '../../utils/limitedConcurrency';
import { clearSessionDataByPrefix, loadSessionData, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';

interface DraftPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

function monthLabel(value: string) {
  return monthFormatter.format(new Date(`${value}T12:00:00`));
}

function normalizedOption(value: string) {
  return value.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function cleanOptions(values: string[]) {
  return values.map((value) => value.trim().replace(/\s+/g, ' ')).filter(Boolean);
}

type SelectionPhase = 'cycling' | 'slowing' | 'confirming';

function FloatingDatePicker({ anchorRef, value, max, onChange, onClose }: {
  anchorRef: RefObject<HTMLButtonElement | null>;
  value: string;
  max: string;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({ opacity: 0 });

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current;
      const popover = popoverRef.current;
      if (!anchor || !popover) return;
      const anchorRect = anchor.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 24);
      const height = popover.offsetHeight;
      const left = Math.min(window.innerWidth - width - 12, Math.max(12, anchorRect.left));
      const below = anchorRect.bottom + 8;
      const top = below + height <= window.innerHeight - 12
        ? below
        : Math.max(12, anchorRect.top - height - 8);
      setPosition({ top, left, width, opacity: 1 });
    };
    place();
    window.addEventListener('resize', place, { passive: true });
    window.addEventListener('scroll', place, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchorRef]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [onClose]);

  return createPortal(
    <div className="monthly-goal-date-popover-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={popoverRef} className="monthly-goal-date-popover" style={position}>
        <LoveDatePicker value={value} max={max} title="Data da conclusão" quickNavigation onChange={onChange} onClose={onClose} />
      </div>
    </div>,
    document.body
  );
}

function ConquestSavingOverlay({ stage }: { stage: 'saving' | 'success' }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);
  return createPortal(
    <div className="conquest-saving-backdrop" role="dialog" aria-modal="true" aria-label={stage === 'success' ? 'Conquista salva' : 'Guardando sua conquista'}>
      <div className={`monthly-goal-saving is-${stage}`} role="status" aria-live="polite">
        <div className="conquest-saving__hearts" aria-hidden="true"><Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" /></div>
        <div className="memory-publishing__scene" aria-hidden="true">
          <i className="memory-publishing__particle memory-publishing__particle--one" />
          <i className="memory-publishing__particle memory-publishing__particle--two" />
          <span className="memory-publishing__card"><Trophy /></span>
          <span className="memory-publishing__heart"><Heart fill="currentColor" /></span>
        </div>
        <div className="memory-publishing__copy">
          <strong>{stage === 'success' ? 'Conquista salva ❤️' : 'Guardando sua conquista...'}</strong>
          <span>{stage === 'success' ? 'Esse momento agora faz parte da história de vocês.' : 'Estamos cuidando das fotos e dos detalhes.'}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}

function MonthlyGoalSelectionOverlay({ options, selectedIndex, phase, step, duration }: {
  options: string[];
  selectedIndex: number;
  phase: SelectionPhase;
  step: number;
  duration: number;
}) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  const selectedOption = options[selectedIndex] ?? options[0] ?? '';
  const optionStyle = { '--selection-duration': `${duration}ms` } as CSSProperties;

  return createPortal(
    <div className={`monthly-goal-selection-backdrop is-${phase}`} role="dialog" aria-modal="true" aria-label="Sorteando a meta do mês">
      <div className="monthly-goal-selection__hearts" aria-hidden="true">
        <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
        <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
      </div>
      <section className="monthly-goal-selection">
        <span className="monthly-goal-selection__icon" aria-hidden="true">{phase === 'confirming' ? <CheckCircle2 /> : <Sparkles />}</span>
        <p className="eyebrow">{phase === 'confirming' ? 'META ESCOLHIDA' : 'DECIDINDO A META'}</p>
        <h2>{phase === 'confirming' ? 'A escolha de vocês está pronta' : 'O próximo momento de vocês está chegando'}</h2>
        <div className="monthly-goal-selection__option" style={optionStyle} aria-live="polite">
          <strong key={step}>{selectedOption}</strong>
        </div>
        <small>{phase === 'confirming' ? 'Esta é a escolha oficial do casal.' : 'Escolhendo com carinho entre as ideias de vocês…'}</small>
      </section>
    </div>,
    document.body
  );
}

function GoalDetails({ goal, onOpenPhoto }: { goal: MonthlyGoal; onOpenPhoto: (goal: MonthlyGoal, index: number) => void }) {
  return (
    <div className="monthly-goal-details">
      <p><span>Mês</span><strong>{monthLabel(goal.goal_month)}</strong></p>
      <p><span>Meta</span><strong>{goal.chosen_option ?? 'Ainda não sorteada'}</strong></p>
      <p><span>Status</span><strong>{goal.completed_at ? 'Meta cumprida ❤️' : goal.chosen_option ? 'Ainda vamos cumprir' : 'Preparando opções'}</strong></p>
      {goal.spun_at ? <p><span>Sorteada em</span><strong>{new Date(goal.spun_at).toLocaleDateString('pt-BR')}</strong></p> : null}
      {goal.completion_date ? <p><span>Concluída em</span><strong>{formatDateOnly(goal.completion_date)}</strong></p> : null}
      {goal.completion_caption ? <blockquote>{goal.completion_caption}</blockquote> : null}
      {goal.completion_photos.length ? (
        <div className="monthly-goal-photo-grid">
          {goal.completion_photos.map((photo, index) => (
            <button key={photo.id} type="button" onClick={() => onOpenPhoto(goal, index)} aria-label={`Abrir foto ${index + 1}`}>
              <img src={getCloudinaryImageUrl(photo.media_url, 'thumbnail')} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function MonthlyGoalPage({ routeOverlay = false, onRequestClose }: { routeOverlay?: boolean; onRequestClose?: () => void } = {}) {
  const navigate = useNavigate();
  const { monthlyGoals, cloudinary } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const monthlyGoalCacheKey = `monthly-goal:${room?.room_id ?? ''}:${userId ?? ''}`;
  const cachedGoal = readSessionData<MonthlyGoal | null>(monthlyGoalCacheKey);
  const hadCachedGoalRef = useRef(cachedGoal.hit);
  const inputRef = useRef<HTMLInputElement>(null);
  const completionDateButtonRef = useRef<HTMLButtonElement>(null);
  const photosRef = useRef<DraftPhoto[]>([]);
  const spinTimeoutRef = useRef(0);
  const selectionRunRef = useRef(0);
  const selectionWaitResolveRef = useRef<(() => void) | null>(null);
  const completionSubmitRef = useRef(false);
  const uploadedPhotosRef = useRef(new Map<string, { assetId: string }>());
  const [goal, setGoal] = useState<MonthlyGoal | null>(() => cachedGoal.hit ? cachedGoal.value : null);
  const [history, setHistory] = useState<MonthlyGoal[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => cachedGoal.hit ? 'ready' : 'loading');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [busy, setBusy] = useState<'idle' | 'saving' | 'deciding' | 'completing'>('idle');
  const [spinPhase, setSpinPhase] = useState<'idle' | SelectionPhase>('idle');
  const [spinOptions, setSpinOptions] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectionStep, setSelectionStep] = useState(0);
  const [selectionDuration, setSelectionDuration] = useState(180);
  const [error, setError] = useState<string | null>(null);
  const [completionOpen, setCompletionOpen] = useState(false);
  const [completionDate, setCompletionDate] = useState(localDateInputValue(new Date()));
  const [completionDatePickerOpen, setCompletionDatePickerOpen] = useState(false);
  const [completionStage, setCompletionStage] = useState<'editing' | 'saving' | 'success'>('editing');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [historyGoal, setHistoryGoal] = useState<MonthlyGoal | null>(null);
  const [reuseOpen, setReuseOpen] = useState(false);
  const [viewerGoal, setViewerGoal] = useState<MonthlyGoal | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteGoal, setDeleteGoal] = useState<MonthlyGoal | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useLayoutEffect(() => {
    if (routeOverlay) return;
    const scrollContainer = document.scrollingElement;
    if (!(scrollContainer instanceof HTMLElement)) {
      window.scrollTo(0, 0);
      return;
    }

    const previousScrollBehavior = scrollContainer.style.scrollBehavior;
    scrollContainer.style.scrollBehavior = 'auto';
    scrollContainer.scrollTop = 0;
    scrollContainer.scrollLeft = 0;
    scrollContainer.style.scrollBehavior = previousScrollBehavior;
  }, []);

  photosRef.current = photos;
  const load = useCallback(async (force = false) => {
    if (!room?.room_id) return;
    try {
      const [current, previous] = await Promise.all([
        loadSessionData(monthlyGoalCacheKey, () => monthlyGoals.getCurrent(room.room_id), force),
        monthlyGoals.getHistory(room.room_id)
      ]);
      setGoal(current);
      setHistory(previous);
      setStatus('ready');
    } catch {
      if (!readSessionData<MonthlyGoal | null>(monthlyGoalCacheKey).hit) setStatus('error');
    }
  }, [monthlyGoalCacheKey, monthlyGoals, room?.room_id]);

  useEffect(() => { void load(hadCachedGoalRef.current); }, [load]);
  useEffect(() => {
    if (!room?.room_id) return;
    return subscribeToRoomChanges({
      name: 'love-jt-monthly-goal',
      roomId: room.room_id,
      monthlyGoals: true,
      onMonthlyGoalsChanged: () => void load(true)
    });
  }, [load, room?.room_id]);
  useEffect(() => {
    if (goal?.chosen_option) return;
    setOptions(goal?.options?.length ? goal.options : ['', '']);
  }, [goal?.id, goal?.updated_at]);
  useEffect(() => () => {
    selectionRunRef.current += 1;
    photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    if (spinTimeoutRef.current) window.clearTimeout(spinTimeoutRef.current);
    selectionWaitResolveRef.current?.();
    selectionWaitResolveRef.current = null;
  }, []);

  const preparedOptions = useMemo(() => cleanOptions(options), [options]);
  const reusableOptionLists = useMemo(() => history.filter((item) => cleanOptions(item.options ?? []).length >= 2), [history]);
  const hasDuplicate = new Set(preparedOptions.map(normalizedOption)).size !== preparedOptions.length;

  const saveOptions = async () => {
    if (!room?.room_id || hasDuplicate || preparedOptions.length > 5) return null;
    setBusy('saving');
    setError(null);
    try {
      const saved = await monthlyGoals.saveOptions(room.room_id, preparedOptions);
      setGoal(saved);
      writeSessionData(monthlyGoalCacheKey, saved);
      markHomeActivity(room.room_id, 'monthly-goal');
      return saved;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar as opções.');
      return null;
    } finally {
      setBusy('idle');
    }
  };

  const spin = async () => {
    if (!room?.room_id || preparedOptions.length < 2 || hasDuplicate || busy !== 'idle') return;
    const runId = selectionRunRef.current + 1;
    selectionRunRef.current = runId;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const previewDuration = reduceMotion ? 280 : 180;
    let previewIndex = 0;
    let step = 0;
    const cyclePreview = () => {
      if (selectionRunRef.current !== runId) return;
      previewIndex = (previewIndex + 1) % preparedOptions.length;
      setSelectedIndex(previewIndex);
      setSelectionStep(++step);
      spinTimeoutRef.current = window.setTimeout(cyclePreview, previewDuration);
    };
    const waitForStep = (duration: number) => new Promise<void>((resolve) => {
      selectionWaitResolveRef.current = resolve;
      spinTimeoutRef.current = window.setTimeout(() => {
        selectionWaitResolveRef.current = null;
        resolve();
      }, duration);
    });

    setBusy('deciding');
    setError(null);
    setSpinOptions(preparedOptions);
    setSelectedIndex(0);
    setSelectionStep(0);
    setSelectionDuration(previewDuration);
    setSpinPhase('cycling');
    spinTimeoutRef.current = window.setTimeout(cyclePreview, previewDuration);
    try {
      const saved = await monthlyGoals.saveOptions(room.room_id, preparedOptions);
      const decided = await monthlyGoals.spin(room.room_id);
      if (selectionRunRef.current !== runId) return;
      if (spinTimeoutRef.current) window.clearTimeout(spinTimeoutRef.current);

      const officialOptions = decided.options.length ? decided.options : saved.options;
      const officialIndex = Math.max(0, officialOptions.findIndex((option) => option === decided.chosen_option));
      const terminalSteps = reduceMotion
        ? [{ index: (officialIndex + 1) % officialOptions.length, duration: 240 }, { index: officialIndex, duration: 340 }]
        : [
            { index: (officialIndex + 1) % officialOptions.length, duration: 230 },
            { index: (officialIndex + 2) % officialOptions.length, duration: 320 },
            { index: (officialIndex + officialOptions.length - 1) % officialOptions.length, duration: 430 },
            { index: officialIndex, duration: 590 }
          ];

      setSpinOptions(officialOptions);
      setSpinPhase('slowing');
      for (const terminalStep of terminalSteps) {
        if (selectionRunRef.current !== runId) return;
        setSelectedIndex(terminalStep.index);
        setSelectionDuration(terminalStep.duration);
        setSelectionStep(++step);
        await waitForStep(terminalStep.duration);
      }
      if (selectionRunRef.current !== runId) return;

      setSpinPhase('confirming');
      setSelectedIndex(officialIndex);
      setSelectionStep(++step);
      await waitForStep(reduceMotion ? 320 : 680);
      if (selectionRunRef.current !== runId) return;

      setGoal(decided);
      writeSessionData(monthlyGoalCacheKey, decided);
      setSpinPhase('idle');
      setBusy('idle');
      markHomeActivity(room.room_id, 'monthly-goal');
    } catch (reason) {
      if (selectionRunRef.current !== runId) return;
      if (spinTimeoutRef.current) window.clearTimeout(spinTimeoutRef.current);
      setBusy('idle');
      setSpinPhase('idle');
      setError(reason instanceof Error ? reason.message : 'Não foi possível girar a roleta.');
      void load();
    }
  };

  const choosePhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])].filter((file) => file.type.startsWith('image/')).slice(0, 10 - photos.length);
    const additions = files.map((file, index) => ({
      id: `${Date.now()}-${index}-${file.name}`,
      file,
      previewUrl: URL.createObjectURL(file)
    }));
    if (additions.length) setPhotos((current) => [...current, ...additions]);
    event.target.value = '';
  };

  const removePhoto = (id: string) => {
    setPhotos((current) => {
      const removed = current.find((photo) => photo.id === id);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      uploadedPhotosRef.current.delete(id);
      return current.filter((photo) => photo.id !== id);
    });
  };

  const movePhoto = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= photos.length) return;
    setPhotos((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const complete = async () => {
    if (!room?.room_id || !photos.length || !completionDate || busy !== 'idle' || completionSubmitRef.current) return;
    completionSubmitRef.current = true;
    setBusy('completing');
    setCompletionStage('saving');
    setError(null);
    try {
      const pendingPhotos = photos.filter((photo) => !uploadedPhotosRef.current.has(photo.id));
      await mapWithConcurrency(pendingPhotos, 2, async (photo) => {
        const stored = await cloudinary.uploadMemoryImage(photo.file, room.room_id);
        uploadedPhotosRef.current.set(photo.id, stored);
        return stored;
      });
      const uploaded = photos.map((photo) => uploadedPhotosRef.current.get(photo.id)!);
      const completed = await monthlyGoals.complete(room.room_id, {
        completion_date: completionDate,
        caption: null,
        photos: uploaded.map((photo) => ({ media_asset_id: photo.assetId }))
      });
      setGoal(completed);
      writeSessionData(monthlyGoalCacheKey, completed);
      clearSessionDataByPrefix(`agenda:${room.room_id}:`);
      setCompletionStage('success');
      markHomeActivity(room.room_id, 'monthly-goal');
      await new Promise<void>((resolve) => { spinTimeoutRef.current = window.setTimeout(resolve, 850); });
      photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
      uploadedPhotosRef.current.clear();
      setPhotos([]);
      setCompletionOpen(false);
      setCompletionStage('editing');
    } catch (reason) {
      setCompletionStage('editing');
      setError(reason instanceof Error ? reason.message : 'Não foi possível concluir a meta.');
    } finally {
      completionSubmitRef.current = false;
      setBusy('idle');
    }
  };

  const removeMonthlyGoal = async () => {
    if (!room?.room_id || !deleteGoal || deleting) return;
    if (deleteGoal.spun_by !== userId) {
      setDeleteError('Somente quem girou esta roleta pode excluir a meta.');
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      await monthlyGoals.delete(room.room_id, deleteGoal.id);
      clearSessionDataByPrefix(`agenda:${room.room_id}:`);
      if (goal?.id === deleteGoal.id) setGoal(null);
      if (goal?.id === deleteGoal.id) writeSessionData(monthlyGoalCacheKey, null);
      setHistory((current) => current.filter((item) => item.id !== deleteGoal.id));
      setDeleteGoal(null);
      setDeleteOpen(false);
      markHomeActivity(room.room_id, 'monthly-goal');
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : 'Não foi possível excluir esta meta.');
    } finally {
      setDeleting(false);
    }
  };

  const openPhoto = (selectedGoal: MonthlyGoal, index: number) => {
    setViewerGoal(selectedGoal);
    setViewerIndex(index);
  };
  const viewerPhotos = viewerGoal?.completion_photos ?? [];
  const viewerPhoto = viewerPhotos[viewerIndex];
  const completedHeroPhotos = goal?.completed_at ? goal.completion_photos.slice(0, 3) : [];

  if (status === 'error') {
    return <PageTransition entrance="premium" flushTop={routeOverlay}><div className="app-page"><ErrorState title="Meta indisponível" message="Não foi possível carregar a meta do casal." onRetry={() => void load()} /></div></PageTransition>;
  }

  return (
    <PageTransition entrance="premium" flushTop={routeOverlay}>
      <div className="app-page monthly-goal-page">
        <header className="monthly-goal-header">
          <button className="icon-button" type="button" onClick={() => onRequestClose ? onRequestClose() : navigate('/app/home')} aria-label="Voltar"><ArrowLeft /></button>
          <div><p className="eyebrow">ROLETA DO CASAL</p><h1>Meta do mês</h1></div>
          <a href="#monthly-goal-history" className="icon-button" aria-label="Ver histórico"><History /></a>
        </header>

        {status === 'loading' ? <div className="monthly-goal-hydrating" aria-label="Carregando meta do mês"><span /><span /><span /></div> : goal?.chosen_option ? (
          <section className={`monthly-goal-hero${goal.completed_at ? ' is-completed' : ''}`}>
            <div className="monthly-goal-hero__decor" aria-hidden="true"><i /><i /><i /><i /></div>
            {goal.completed_at ? (
              <div className="monthly-goal-hero__hearts" aria-hidden="true">
                <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
                <Heart fill="currentColor" /><Heart fill="currentColor" /><Heart fill="currentColor" />
              </div>
            ) : null}
            <p>META DE {monthLabel(goal.goal_month).toUpperCase()}</p>
            <h2>{goal.chosen_option}</h2>
            {!goal.completed_at ? <Button icon={<CheckCircle2 />} onClick={() => { setError(null); setCompletionDatePickerOpen(false); setCompletionOpen(true); }}>Concluir meta</Button> : null}
            <span>{goal.completed_at ? <><Trophy /> Meta cumprida ❤️</> : <><Clock3 /> Ainda vamos cumprir</>}</span>
            {goal.completion_date ? <time>{formatDateOnly(goal.completion_date)}</time> : null}
            {completedHeroPhotos.length ? (
              <div className={`monthly-goal-hero__photos is-${completedHeroPhotos.length}`} aria-label={`${completedHeroPhotos.length} fotos da conquista`}>
                {completedHeroPhotos.map((photo, index) => (
                  <button key={photo.id} type="button" onClick={() => openPhoto(goal, index)} aria-label={`Ver foto ${index + 1} da conquista`}>
                    <img src={getCloudinaryImageUrl(photo.media_url, 'thumbnail')} alt="" loading="lazy" decoding="async" />
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        ) : (
          <section className="monthly-goal-setup">
            <div><p className="eyebrow">{preparedOptions.length >= 2 ? 'PRONTA PARA GIRAR' : 'PREPAREM ESTE MÊS'}</p><h2>O que vocês querem viver juntos?</h2><p>Adicionem de 2 a 5 ideias. Depois de sorteada, a escolha fica oficial para o casal.</p></div>
            <div className="monthly-goal-options">
              {options.map((option, index) => (
                <label key={index}>
                  <span>{index + 1}</span>
                  <input value={option} maxLength={120} placeholder={index === 0 ? 'Ir a uma pizzaria' : 'Outra ideia especial'} onChange={(event) => setOptions((current) => current.map((value, itemIndex) => itemIndex === index ? event.target.value : value))} />
                  {options.length > 2 ? <button type="button" onClick={() => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remover opção ${index + 1}`}><X /></button> : null}
                </label>
              ))}
              {options.length < 5 ? <button className="monthly-goal-add-option" type="button" onClick={() => setOptions((current) => [...current, ''])}><Plus /> Adicionar opção</button> : null}
            </div>
            <button className="monthly-goal-reuse-trigger" type="button" disabled={!reusableOptionLists.length} onClick={() => setReuseOpen(true)}>
              <History />
              <span><strong>Reutilizar lista anterior</strong><small>{reusableOptionLists.length ? 'Escolha ideias salvas em outro mês' : 'Nenhuma lista anterior disponível'}</small></span>
              <ChevronRight />
            </button>
            {hasDuplicate ? <p className="form-error" role="alert">As opções precisam ser diferentes.</p> : error ? <p className="form-error" role="alert">{error}</p> : null}
            <div className="monthly-goal-setup__actions">
              <Button variant="secondary" onClick={() => void saveOptions()} isLoading={busy === 'saving'} disabled={hasDuplicate}>Salvar ideias</Button>
              <Button icon={<Sparkles />} onClick={() => void spin()} isLoading={busy === 'deciding'} disabled={preparedOptions.length < 2 || hasDuplicate}>Girar roleta</Button>
            </div>
          </section>
        )}

        {goal?.chosen_option ? <GoalDetails goal={goal} onOpenPhoto={openPhoto} /> : null}

        <section id="monthly-goal-history" className="monthly-goal-history">
          <header><div><p className="eyebrow">NOSSA HISTÓRIA</p><h2>Metas anteriores</h2></div><History /></header>
          {history.length ? history.map((item) => (
            <button key={item.id} type="button" onClick={() => setHistoryGoal(item)}>
              <span><strong>{monthLabel(item.goal_month)}</strong><small>{item.chosen_option ?? 'Sem sorteio registrado'}</small></span>
              <span className={item.completed_at ? 'is-completed' : ''}>{item.completed_at ? '✓ Cumprida' : 'Não concluída'} <ChevronRight /></span>
            </button>
          )) : <EmptyState compact icon={Target} title="A história começa este mês" description="As próximas metas ficarão guardadas aqui." />}
        </section>
        {(goal || history.length) ? <button className="monthly-goal-delete-entry" type="button" onClick={() => { setDeleteError(null); setDeleteGoal(null); setDeleteOpen(true); }}><Trash2 /> Excluir uma meta</button> : null}
      </div>

      {spinPhase !== 'idle' ? <MonthlyGoalSelectionOverlay options={spinOptions} selectedIndex={selectedIndex} phase={spinPhase} step={selectionStep} duration={selectionDuration} /> : null}

      <Modal
        isOpen={completionOpen && completionStage === 'editing'}
        onClose={() => { if (busy === 'idle') { setCompletionDatePickerOpen(false); setCompletionOpen(false); } }}
        title="Concluir meta"
        description="Registrem este momento com pelo menos uma foto."
        backdropVariant="strong-blur"
        footer={<><Button variant="ghost" onClick={() => { setCompletionDatePickerOpen(false); setCompletionOpen(false); }} disabled={busy !== 'idle'}>Cancelar</Button><Button icon={<Trophy />} onClick={() => void complete()} isLoading={busy === 'completing'} disabled={!photos.length || !completionDate}>{error ? 'Tentar novamente' : 'Guardar conquista'}</Button></>}
      >
        <div className="monthly-goal-completion form-stack">
          <div className="field"><span>Data da conclusão</span><button ref={completionDateButtonRef} className="monthly-goal-date-trigger" type="button" aria-expanded={completionDatePickerOpen} onClick={() => setCompletionDatePickerOpen((current) => !current)}><CalendarDays /> {formatDateOnly(completionDate)}</button></div>
          <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={choosePhotos} />
          <Button type="button" variant="secondary" icon={<Camera />} onClick={() => inputRef.current?.click()} disabled={photos.length >= 10}>Adicionar fotos</Button>
          {photos.length ? <div className="monthly-goal-photo-drafts">{photos.map((photo, index) => (
            <div key={photo.id}>
              <img
                src={photo.previewUrl}
                alt=""
                loading={index < 4 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'low'}
                decoding="async"
              />
              <span>{index + 1}</span>
              <div><button type="button" onClick={() => movePhoto(index, -1)} disabled={index === 0} aria-label="Mover para trás"><ChevronLeft /></button><button type="button" onClick={() => movePhoto(index, 1)} disabled={index === photos.length - 1} aria-label="Mover para frente"><ChevronRight /></button><button type="button" onClick={() => removePhoto(photo.id)} aria-label="Remover foto"><Trash2 /></button></div>
            </div>
          ))}</div> : <p className="monthly-goal-photo-hint"><Camera /> Adicione pelo menos uma foto da conquista.</p>}
          {error ? <p className="form-error" role="alert">{error}</p> : null}
        </div>
      </Modal>
      {completionOpen && completionStage === 'editing' && completionDatePickerOpen ? <FloatingDatePicker anchorRef={completionDateButtonRef} value={completionDate} max={localDateInputValue(new Date())} onChange={(value) => { setCompletionDate(value); setCompletionDatePickerOpen(false); }} onClose={() => setCompletionDatePickerOpen(false)} /> : null}
      {completionStage !== 'editing' ? <ConquestSavingOverlay stage={completionStage} /> : null}

      <Modal isOpen={reuseOpen} onClose={() => setReuseOpen(false)} title="Reutilizar ideias" description="Escolha uma lista anterior para copiar e editar neste mês." size="sm" backdropVariant="strong-blur" resetScrollOnOpen>
        <div className="monthly-goal-reuse-list">
          {reusableOptionLists.map((item) => {
            const reusableOptions = cleanOptions(item.options).slice(0, 5);
            return <button key={item.id} type="button" onClick={() => { setOptions(reusableOptions); setError(null); setReuseOpen(false); }}><strong>{monthLabel(item.goal_month)}</strong><span>{reusableOptions.join(' · ')}</span><ChevronRight /></button>;
          })}
        </div>
      </Modal>

      <Modal
        isOpen={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title={deleteGoal ? 'Excluir esta meta?' : 'Excluir uma meta'}
        description={deleteGoal ? 'A meta e as fotos da conquista serão removidas definitivamente.' : 'Escolha uma meta atual ou anterior.'}
        footer={deleteGoal ? <><Button variant="ghost" onClick={() => { setDeleteGoal(null); setDeleteError(null); }} disabled={deleting}>Voltar</Button><Button variant="danger" icon={<Trash2 />} onClick={() => void removeMonthlyGoal()} isLoading={deleting} disabled={deleteGoal.spun_by !== userId}>Excluir meta</Button></> : undefined}
      >
        {deleteGoal ? <div className="monthly-goal-delete-confirm"><strong>{deleteGoal.chosen_option ?? 'Meta sem sorteio'}</strong><span>{monthLabel(deleteGoal.goal_month)} · {deleteGoal.completed_at ? 'Concluída' : 'Não concluída'}</span>{deleteError ? <p className="form-error" role="alert">{deleteError}</p> : null}</div> : <div className="monthly-goal-delete-list">{[...(goal ? [goal] : []), ...history].map((item) => <button key={item.id} type="button" onClick={() => { setDeleteGoal(item); setDeleteError(item.spun_by === userId ? null : 'Somente quem girou esta roleta pode excluir a meta.'); }}><span><strong>{monthLabel(item.goal_month)}</strong><small>{item.chosen_option ?? 'Sem sorteio registrado'}</small><em>{item.completed_at ? 'Concluída' : 'Não concluída'}</em></span><ChevronRight /></button>)}</div>}
      </Modal>

      <Modal isOpen={Boolean(historyGoal)} onClose={() => setHistoryGoal(null)} title={historyGoal ? monthLabel(historyGoal.goal_month) : 'Meta anterior'} size="lg" backdropVariant="strong-blur" resetScrollOnOpen>
        {historyGoal ? <GoalDetails goal={historyGoal} onOpenPhoto={openPhoto} /> : null}
      </Modal>

      {viewerPhoto ? <PhotoViewer
        isOpen={Boolean(viewerGoal)}
        imageKey={viewerPhoto.id}
        imageUrl={viewerPhoto.media_url}
        alt={`Foto da meta ${viewerGoal?.chosen_option ?? ''}`}
        caption={viewerGoal?.completion_caption}
        contextLabel="Conquista do mês"
        previousImageUrl={viewerPhotos[viewerIndex - 1]?.media_url}
        nextImageUrl={viewerPhotos[viewerIndex + 1]?.media_url}
        previousImageKey={viewerPhotos[viewerIndex - 1]?.id}
        nextImageKey={viewerPhotos[viewerIndex + 1]?.id}
        onPrevious={() => setViewerIndex((current) => Math.max(0, current - 1))}
        onNext={() => setViewerIndex((current) => Math.min(viewerPhotos.length - 1, current + 1))}
        onClose={() => setViewerGoal(null)}
      /> : null}
    </PageTransition>
  );
}
