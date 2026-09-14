import { ArrowLeft, CalendarDays, Camera, Check, ChevronLeft, ChevronRight, Heart, ImagePlus, Pencil, RotateCcw, Send, X } from 'lucide-react';
import {
  type ChangeEvent,
  type FormEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';

import { Button } from '../../components/common/Button';
import { LoveDatePicker } from '../../components/common/LoveDatePicker';
import { Modal } from '../../components/common/Modal';
import { PageHeader } from '../../components/common/PageHeader';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import type { CouplePost, MemoryAspectRatio, MemoryLayout } from '../../types/domain';
import { formatDateOnly, localDateInputValue } from '../../utils/date';
import { markHomeActivity } from '../../utils/homeActivity';
import {
  type MemoryFraming,
  type MemoryMediaItem,
  closestMemoryAspectRatio,
  compatibleMemoryLayouts,
  memoryAspectRatioCss,
  memoryAspectRatios
} from '../../utils/memoryDisplay';
import { readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { MemoryMediaLayout } from './MemoryMediaLayout';

const CAPTION_LIMIT = 280;
const IMAGE_FILE_EXTENSION = /\.(?:avif|gif|heic|heif|jpe?g|png|webp)$/i;
type PublishingStage = 'idle' | 'preparing' | 'uploading' | 'saving' | 'success' | 'error';

interface DraftPhoto extends MemoryMediaItem {
  file: File;
  previewUrl: string;
}

interface GesturePoint {
  x: number;
  y: number;
}

type FramingGesture = {
  type: 'pan';
  pointerId: number;
  startPoint: GesturePoint;
  startFraming: MemoryFraming;
} | {
  type: 'pinch';
  pointerIds: [number, number];
  startCenter: GesturePoint;
  startDistance: number;
  startFraming: MemoryFraming;
  startTranslation: GesturePoint;
  focalPoint: GesturePoint;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function FramingPreview({
  previewUrl,
  format,
  framing,
  disabled,
  onChange,
  onRemove,
  onEdit,
  onNaturalAspect,
  interactive = true
}: {
  previewUrl: string;
  format: MemoryAspectRatio;
  framing: MemoryFraming;
  disabled: boolean;
  onChange: (framing: MemoryFraming) => void;
  onRemove?: () => void;
  onEdit?: () => void;
  onNaturalAspect: (aspectRatio: number) => void;
  interactive?: boolean;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const animationFrameRef = useRef(0);
  const settleTimeoutRef = useRef(0);
  const framingRef = useRef(framing);
  const metricsRef = useRef({ frameWidth: 0, frameHeight: 0, imageWidth: 0, imageHeight: 0 });
  const pointersRef = useRef(new Map<number, GesturePoint>());
  const gestureRef = useRef<FramingGesture | null>(null);

  const translationFor = (current: MemoryFraming) => {
    const metrics = metricsRef.current;
    const maxX = Math.max(0, (metrics.imageWidth * current.zoom - metrics.frameWidth) / 2);
    const maxY = Math.max(0, (metrics.imageHeight * current.zoom - metrics.frameHeight) / 2);
    return {
      x: ((50 - current.x) / 50) * maxX,
      y: ((50 - current.y) / 50) * maxY
    };
  };

  const paint = (next: MemoryFraming, settle = false) => {
    framingRef.current = next;
    if (settle) imageRef.current?.classList.add('is-settling');
    if (animationFrameRef.current) return;
    animationFrameRef.current = window.requestAnimationFrame(() => {
      animationFrameRef.current = 0;
      if (!imageRef.current) return;
      const current = framingRef.current;
      imageRef.current.style.objectPosition = `${current.x}% ${current.y}%`;
      imageRef.current.style.transformOrigin = `${current.x}% ${current.y}%`;
      imageRef.current.style.transform = `scale(${current.zoom})`;
    });
  };

  const measureImage = () => {
    const frame = frameRef.current;
    const image = imageRef.current;
    if (!frame || !image || !image.naturalWidth || !image.naturalHeight) return;
    const frameWidth = frame.clientWidth;
    const frameHeight = frame.clientHeight;
    const coverScale = Math.max(frameWidth / image.naturalWidth, frameHeight / image.naturalHeight);
    const imageWidth = image.naturalWidth * coverScale;
    const imageHeight = image.naturalHeight * coverScale;
    metricsRef.current = { frameWidth, frameHeight, imageWidth, imageHeight };
    paint(framingRef.current);
  };

  const pointDistance = (first: GesturePoint, second: GesturePoint) => (
    Math.hypot(second.x - first.x, second.y - first.y)
  );

  const pointCenter = (first: GesturePoint, second: GesturePoint): GesturePoint => ({
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2
  });

  const startPan = (pointerId: number, point: GesturePoint) => {
    gestureRef.current = {
      type: 'pan',
      pointerId,
      startPoint: point,
      startFraming: framingRef.current
    };
  };

  const startPinch = () => {
    const pointers = [...pointersRef.current.entries()].slice(0, 2);
    if (pointers.length < 2) return;
    const [[firstId, first], [secondId, second]] = pointers;
    const frame = frameRef.current;
    if (!frame) return;
    const bounds = frame.getBoundingClientRect();
    const startCenter = pointCenter(first, second);
    gestureRef.current = {
      type: 'pinch',
      pointerIds: [firstId, secondId],
      startCenter,
      startDistance: Math.max(1, pointDistance(first, second)),
      startFraming: framingRef.current,
      startTranslation: translationFor(framingRef.current),
      focalPoint: {
        x: startCenter.x - (bounds.left + bounds.width / 2),
        y: startCenter.y - (bounds.top + bounds.height / 2)
      }
    };
  };

  const framingFromTranslation = (translation: GesturePoint, zoom: number): MemoryFraming => {
    const metrics = metricsRef.current;
    const maxX = Math.max(0, (metrics.imageWidth * zoom - metrics.frameWidth) / 2);
    const maxY = Math.max(0, (metrics.imageHeight * zoom - metrics.frameHeight) / 2);
    return {
      x: maxX > 0 ? clamp(50 - (translation.x / maxX) * 50, 0, 100) : 50,
      y: maxY > 0 ? clamp(50 - (translation.y / maxY) * 50, 0, 100) : 50,
      zoom
    };
  };

  const settleAndCommit = () => {
    const current = framingRef.current;
    const settled = {
      x: clamp(current.x, 0, 100),
      y: clamp(current.y, 0, 100),
      zoom: clamp(current.zoom, 1, 3)
    };
    const needsSettle = settled.x !== current.x || settled.y !== current.y || settled.zoom !== current.zoom;
    paint(settled, needsSettle);
    if (needsSettle) {
      if (settleTimeoutRef.current) window.clearTimeout(settleTimeoutRef.current);
      settleTimeoutRef.current = window.setTimeout(() => {
        settleTimeoutRef.current = 0;
        imageRef.current?.classList.remove('is-settling');
      }, 180);
    }
    onChange(settled);
  };

  useLayoutEffect(() => {
    framingRef.current = framing;
    if (!imageRef.current) return;
    imageRef.current.style.objectPosition = `${framing.x}% ${framing.y}%`;
    imageRef.current.style.transformOrigin = `${framing.x}% ${framing.y}%`;
    imageRef.current.style.transform = `scale(${framing.zoom})`;
  }, [framing]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(measureImage);
    window.addEventListener('resize', measureImage, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measureImage);
    };
  }, [format]);

  useEffect(() => () => {
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    if (settleTimeoutRef.current) window.clearTimeout(settleTimeoutRef.current);
  }, []);

  const finishPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (pointersRef.current.size >= 2) {
      startPinch();
      return;
    }
    const remaining = [...pointersRef.current.entries()][0];
    if (remaining) {
      startPan(remaining[0], remaining[1]);
      return;
    }
    gestureRef.current = null;
    event.currentTarget.classList.remove('is-interacting');
    settleAndCommit();
  };

  return (
    <div className="memory-framing">
      <div
        ref={frameRef}
        className={`photo-composer has-photo${interactive ? '' : ' is-preview'}`}
        style={{ aspectRatio: memoryAspectRatioCss[format] }}
        onPointerDown={(event) => {
          if (!interactive || disabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
          measureImage();
          if (settleTimeoutRef.current) {
            window.clearTimeout(settleTimeoutRef.current);
            settleTimeoutRef.current = 0;
          }
          imageRef.current?.classList.remove('is-settling');
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.classList.add('is-interacting');
          const point = { x: event.clientX, y: event.clientY };
          pointersRef.current.set(event.pointerId, point);
          if (pointersRef.current.size === 1) startPan(event.pointerId, point);
          else if (pointersRef.current.size === 2) startPinch();
        }}
        onPointerMove={(event) => {
          if (!pointersRef.current.has(event.pointerId)) return;
          event.preventDefault();
          pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          const gesture = gestureRef.current;
          if (!gesture) return;

          if (gesture.type === 'pan' && gesture.pointerId === event.pointerId) {
            const metrics = metricsRef.current;
            const maxX = Math.max(0, (metrics.imageWidth * gesture.startFraming.zoom - metrics.frameWidth) / 2);
            const maxY = Math.max(0, (metrics.imageHeight * gesture.startFraming.zoom - metrics.frameHeight) / 2);
            const pixelsPerXPercent = (maxX * 2) / 100;
            const pixelsPerYPercent = (maxY * 2) / 100;
            paint({
              ...gesture.startFraming,
              x: pixelsPerXPercent > 0
                ? clamp(gesture.startFraming.x - (event.clientX - gesture.startPoint.x) / pixelsPerXPercent, 0, 100)
                : 50,
              y: pixelsPerYPercent > 0
                ? clamp(gesture.startFraming.y - (event.clientY - gesture.startPoint.y) / pixelsPerYPercent, 0, 100)
                : 50
            });
            return;
          }

          if (gesture.type === 'pinch') {
            const first = pointersRef.current.get(gesture.pointerIds[0]);
            const second = pointersRef.current.get(gesture.pointerIds[1]);
            if (!first || !second) return;
            const center = pointCenter(first, second);
            const zoom = clamp(
              gesture.startFraming.zoom * (pointDistance(first, second) / gesture.startDistance),
              1,
              3
            );
            const zoomRatio = zoom / gesture.startFraming.zoom;
            const translation = {
              x: gesture.focalPoint.x
                - (gesture.focalPoint.x - gesture.startTranslation.x) * zoomRatio
                + center.x - gesture.startCenter.x,
              y: gesture.focalPoint.y
                - (gesture.focalPoint.y - gesture.startTranslation.y) * zoomRatio
                + center.y - gesture.startCenter.y
            };
            paint(framingFromTranslation(translation, zoom));
          }
        }}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onLostPointerCapture={finishPointer}
      >
        <img
          ref={imageRef}
          src={previewUrl}
          alt="Prévia do enquadramento final da memória"
          draggable={false}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) {
              measureImage();
              onNaturalAspect(image.naturalWidth / image.naturalHeight);
            }
          }}
        />
        {interactive ? <span className="memory-framing__hint">Arraste · use dois dedos para ampliar</span> : null}
        {onRemove || onEdit ? (
          <div className="memory-image-actions">
            {onEdit ? (
              <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={onEdit} aria-label="Editar foto" disabled={disabled}>
                <Pencil size={17} />
              </button>
            ) : null}
            {onRemove ? (
              <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={onRemove} aria-label="Remover foto" disabled={disabled}>
                <X size={18} />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {interactive ? <div className="memory-framing__controls">
        <span>Mova com um dedo e amplie com dois.</span>
        <button
          type="button"
          onClick={() => {
            const reset = { x: 50, y: 50, zoom: 1 };
            paint(reset, true);
            if (settleTimeoutRef.current) window.clearTimeout(settleTimeoutRef.current);
            settleTimeoutRef.current = window.setTimeout(() => {
              settleTimeoutRef.current = 0;
              imageRef.current?.classList.remove('is-settling');
            }, 180);
            onChange(reset);
          }}
          disabled={disabled}
          aria-label="Redefinir enquadramento"
        >
          <RotateCcw size={15} />
        </button>
      </div> : null}
    </div>
  );
}

function PublishingOverlay({
  stage,
  error,
  onRetry,
  onBack
}: {
  stage: Exclude<PublishingStage, 'idle'>;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
}) {
  const isSuccess = stage === 'success';
  const isError = stage === 'error';
  const message = stage === 'preparing'
    ? 'Preparando a memória…'
    : stage === 'uploading'
      ? 'Guardando esse momento para vocês…'
      : stage === 'saving'
        ? 'Quase lá 💗'
        : isSuccess
          ? 'Memória guardada 💗'
          : 'Não conseguimos publicar agora.';
  const detail = stage === 'preparing'
    ? 'Organizando os detalhes desse momento.'
    : stage === 'uploading'
      ? 'Enviando as fotos com carinho.'
      : stage === 'saving'
        ? 'Salvando na história de vocês.'
        : 'Esse capítulo já está com vocês.';

  return createPortal(
    <div className={`memory-publishing is-${stage}`} role="dialog" aria-modal="true" aria-label="Publicação da memória">
      <div className="memory-publishing__decorations" aria-hidden="true">
        <Heart className="memory-publishing__floating-heart memory-publishing__floating-heart--one" fill="currentColor" />
        <Heart className="memory-publishing__floating-heart memory-publishing__floating-heart--two" fill="currentColor" />
        <Heart className="memory-publishing__floating-heart memory-publishing__floating-heart--three" fill="currentColor" />
        <i className="memory-publishing__sparkle memory-publishing__sparkle--one">✦</i>
        <i className="memory-publishing__sparkle memory-publishing__sparkle--two">✦</i>
        <i className="memory-publishing__floating-dot memory-publishing__floating-dot--one" />
        <i className="memory-publishing__floating-dot memory-publishing__floating-dot--two" />
        <span className="memory-publishing__plane"><Send /></span>
      </div>
      <div className="memory-publishing__scene" aria-hidden="true">
        <i className="memory-publishing__particle memory-publishing__particle--one" />
        <i className="memory-publishing__particle memory-publishing__particle--two" />
        <i className="memory-publishing__particle memory-publishing__particle--three" />
        <span className="memory-publishing__card"><ImagePlus size={28} /></span>
        <span className="memory-publishing__heart">
          {isSuccess ? <Check size={28} /> : <Heart size={25} fill="currentColor" />}
        </span>
      </div>
      <div key={stage} className="memory-publishing__copy" role={isError ? 'alert' : 'status'} aria-live="polite">
        <strong>{message}</strong>
        {!isError ? <span>{detail}</span> : null}
        {isError && error ? <span>{error}</span> : null}
      </div>
      {isError ? (
        <div className="memory-publishing__actions">
          <button type="button" className="button button--primary" onClick={onRetry}>Tentar novamente</button>
          <button type="button" className="button button--secondary" onClick={onBack}>Voltar</button>
        </div>
      ) : null}
    </div>,
    document.body
  );
}

export function MemoryComposerPage() {
  const navigate = useNavigate();
  const { posts, cloudinary } = useAppServices();
  const { room, userId } = useSessionBootstrap();
  const today = localDateInputValue(new Date());
  const [caption, setCaption] = useState('');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [editingFraming, setEditingFraming] = useState<MemoryFraming | null>(null);
  const [format, setFormat] = useState<MemoryAspectRatio>('1:1');
  const [layout, setLayout] = useState<MemoryLayout>('single');
  const [momentDate, setMomentDate] = useState(today);
  const [cardColor, setCardColor] = useState<string | null>(null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [publishingStage, setPublishingStage] = useState<PublishingStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const publishingRef = useRef(false);
  const successTimeoutRef = useRef(0);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const uploadedRef = useRef(new Map<string, { url: string; publicId: string | null }>());
  const formatTouchedRef = useRef(false);
  const photosRef = useRef<DraftPhoto[]>([]);
  const isPublishing = ['preparing', 'uploading', 'saving', 'success'].includes(publishingStage);
  const selectedPhoto = photos.find((photo) => photo.id === selectedPhotoId) ?? photos[0] ?? null;
  const editingPhoto = photos.find((photo) => photo.id === editingPhotoId) ?? null;
  const layoutOptions = compatibleMemoryLayouts(photos.length);
  const hasCustomCardColor = Boolean(cardColor);
  const resolvedLayout = layoutOptions.some((option) => option.id === layout)
    ? layout
    : layoutOptions[0].id;

  useEffect(() => { photosRef.current = photos; }, [photos]);

  useEffect(() => () => {
    photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
  }, []);

  useEffect(() => () => {
    if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
  }, []);

  useEffect(() => {
    if (publishingStage === 'idle') return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [publishingStage]);

  useEffect(() => {
    const compatibleLayouts = compatibleMemoryLayouts(photos.length);
    if (!compatibleLayouts.some((option) => option.id === layout)) setLayout(compatibleLayouts[0].id);
  }, [layout, photos.length]);

  const chooseFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = [...(event.target.files ?? [])];
    const imageFiles = selectedFiles.filter((file) => file.type.startsWith('image/') || IMAGE_FILE_EXTENSION.test(file.name));
    if (imageFiles.length !== selectedFiles.length) {
      setError('Use apenas arquivos de imagem.');
      return;
    }
    const available = Math.max(0, 10 - photos.length);
    const additions = imageFiles.slice(0, available).map((file, index) => {
      const previewUrl = URL.createObjectURL(file);
      return {
        id: `${Date.now()}-${index}-${file.name}`,
        file,
        previewUrl,
        url: previewUrl,
        publicId: null,
        order: photos.length + index,
        x: 50,
        y: 50,
        zoom: 1
      };
    });
    if (!additions.length) {
      setError(photos.length >= 10 ? 'Cada memória pode reunir até 10 fotos.' : 'Escolha pelo menos uma foto.');
      return;
    }
    setError(null);
    setPhotos((current) => [...current, ...additions]);
    setSelectedPhotoId(additions[0].id);
    if (photos.length === 0) formatTouchedRef.current = false;
    event.target.value = '';
  };

  const updateFraming = (photoId: string, framing: MemoryFraming) => {
    setPhotos((current) => current.map((photo) => photo.id === photoId ? { ...photo, ...framing } : photo));
  };

  const openPhotoEditor = (photo: DraftPhoto) => {
    setEditingPhotoId(photo.id);
    setEditingFraming({ x: photo.x, y: photo.y, zoom: photo.zoom });
  };

  const closePhotoEditor = () => {
    setEditingPhotoId(null);
    setEditingFraming(null);
  };

  const savePhotoFraming = () => {
    if (editingPhoto && editingFraming) updateFraming(editingPhoto.id, editingFraming);
    closePhotoEditor();
  };

  const removePhoto = (photoId: string) => {
    const index = photos.findIndex((photo) => photo.id === photoId);
    const photo = photos[index];
    if (!photo) return;
    URL.revokeObjectURL(photo.previewUrl);
    uploadedRef.current.delete(photo.id);
    const next = photos.filter((item) => item.id !== photoId).map((item, order) => ({ ...item, order }));
    setPhotos(next);
    if (selectedPhotoId === photoId) setSelectedPhotoId(next[Math.min(index, next.length - 1)]?.id ?? null);
  };

  const movePhoto = (photoId: string, direction: -1 | 1) => {
    const index = photos.findIndex((photo) => photo.id === photoId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= photos.length) return;
    const next = [...photos];
    [next[index], next[target]] = [next[target], next[index]];
    setPhotos(next.map((photo, order) => ({ ...photo, order })));
  };

  const publishMemory = async () => {
    if (publishingRef.current || !room?.room_id || !userId || !photos.length || !caption.trim() || !momentDate) return;
    publishingRef.current = true;
    setError(null);
    setPublishingStage('preparing');
    try {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      setPublishingStage('uploading');
      for (const photo of photos) {
        if (!uploadedRef.current.has(photo.id)) {
          uploadedRef.current.set(photo.id, await cloudinary.uploadMemoryImage(photo.file));
        }
      }
      const uploadedPhotos = photos.map((photo) => ({ photo, uploaded: uploadedRef.current.get(photo.id)! }));
      if ((uploadedPhotos.length > 1 && !uploadedPhotos[0].uploaded.publicId)
        || uploadedPhotos.slice(1).some(({ uploaded }) => !uploaded.publicId)) {
        throw new Error('O Cloudinary não retornou os dados necessários para publicar todas as fotos.');
      }
      const primary = uploadedPhotos[0];
      setPublishingStage('saving');
      const created = await posts.create({
        room_id: room.room_id,
        author_user_id: userId,
        caption: caption.trim(),
        media_url: primary.uploaded.url,
        ...(primary.uploaded.publicId && { cloudinary_public_id: primary.uploaded.publicId }),
        display_aspect_ratio: format,
        frame_position_x: Math.round(primary.photo.x),
        frame_position_y: Math.round(primary.photo.y),
        frame_zoom: Math.round(primary.photo.zoom * 100) / 100,
        moment_date: momentDate,
        memory_layout: resolvedLayout,
        ...(cardColor && { card_color: cardColor }),
        additional_media: uploadedPhotos.slice(1).map(({ photo, uploaded }, index) => ({
          media_url: uploaded.url,
          cloudinary_public_id: uploaded.publicId!,
          display_order: index + 1,
          frame_position_x: Math.round(photo.x),
          frame_position_y: Math.round(photo.y),
          frame_zoom: Math.round(photo.zoom * 100) / 100
        }))
      });
      const cacheKey = `memories:${room.room_id}:${userId}`;
      const cached = readSessionData<CouplePost[]>(cacheKey);
      if (cached.hit) writeSessionData(cacheKey, [created, ...cached.value.filter((post) => post.id !== created.id)]);
      const homeCacheKey = `home-posts:${room.room_id}:${userId}`;
      const homeCached = readSessionData<CouplePost[]>(homeCacheKey);
      if (homeCached.hit) {
        writeSessionData(homeCacheKey, [created, ...homeCached.value.filter((post) => post.id !== created.id)].slice(0, 4));
      }
      markHomeActivity(room.room_id, 'memories', new Date(created.created_at).getTime());
      setPublishingStage('success');
      successTimeoutRef.current = window.setTimeout(() => {
        navigate('/app/memories', { replace: true });
      }, 900);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível publicar a memória.');
      setPublishingStage('error');
      publishingRef.current = false;
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void publishMemory();
  };

  return (
    <PageTransition>
      <div className="app-page composer-page">
        <button className="back-link page-back page-back--filled" type="button" onClick={() => navigate(-1)} disabled={isPublishing}>
          <ArrowLeft size={17} /> Voltar
        </button>
        <PageHeader eyebrow="UM NOVO CAPÍTULO" title="Nova memória" description="Escolha uma ou mais fotos e conte um pedacinho desse momento." />

        <form className="composer-card form-stack" onSubmit={submit}>
          <fieldset className="memory-format-selector" disabled={isPublishing}>
            <legend>Formato da memória</legend>
            <div>
              {memoryAspectRatios.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className={format === ratio ? 'is-selected' : ''}
                  aria-pressed={format === ratio}
                  onClick={() => {
                    formatTouchedRef.current = true;
                    setFormat(ratio);
                  }}
                >{ratio}</button>
              ))}
            </div>
          </fieldset>

          {photos.length === 1 && selectedPhoto ? (
            <div className="memory-gallery-editor memory-gallery-editor--single">
              <FramingPreview
                key={selectedPhoto.id}
                previewUrl={selectedPhoto.previewUrl}
                format={format}
                framing={selectedPhoto}
                disabled={isPublishing}
                onChange={(framing) => updateFraming(selectedPhoto.id, framing)}
                onRemove={() => removePhoto(selectedPhoto.id)}
                onEdit={() => openPhotoEditor(selectedPhoto)}
                interactive={false}
                onNaturalAspect={(aspectRatio) => {
                  if (!formatTouchedRef.current) setFormat(closestMemoryAspectRatio(aspectRatio));
                }}
              />
            </div>
          ) : photos.length > 1 && selectedPhoto ? (
            <div className="memory-gallery-editor">
              <fieldset className="memory-layout-selector" disabled={isPublishing}>
                <legend>Composição</legend>
                <div>
                  {layoutOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={resolvedLayout === option.id ? 'is-selected' : ''}
                      aria-pressed={resolvedLayout === option.id}
                      onClick={() => setLayout(option.id)}
                    >{option.label}</button>
                  ))}
                </div>
              </fieldset>

              <div className="memory-gallery-editor__preview">
                <span>Prévia no feed · {photos.length} {photos.length === 1 ? 'foto' : 'fotos'}</span>
                <div className="memory-gallery-editor__canvas">
                  <div className="memory-image-actions">
                    <button type="button" onClick={() => openPhotoEditor(selectedPhoto)} aria-label="Editar foto selecionada" disabled={isPublishing}><Pencil size={17} /></button>
                    <button type="button" onClick={() => removePhoto(selectedPhoto.id)} aria-label="Remover foto selecionada" disabled={isPublishing}><X size={18} /></button>
                  </div>
                  <MemoryMediaLayout
                    items={photos}
                    layout={resolvedLayout}
                    aspectRatio={format}
                    alt="Prévia da memória"
                    selectedId={selectedPhoto?.id}
                    onSelect={(photo) => setSelectedPhotoId(photo.id)}
                    onNaturalAspect={(aspectRatio, index) => {
                      if (index === 0 && !formatTouchedRef.current) setFormat(closestMemoryAspectRatio(aspectRatio));
                    }}
                  />
                </div>
              </div>

              <div className="memory-photo-strip" aria-label="Fotos selecionadas">
                {photos.map((photo, index) => (
                  <div key={photo.id} className={selectedPhoto?.id === photo.id ? 'is-selected' : ''}>
                    <button type="button" onClick={() => setSelectedPhotoId(photo.id)} aria-label={`Selecionar foto ${index + 1}`}>
                      <img src={photo.previewUrl} alt="" draggable={false} />
                      <span>{index + 1}</span>
                    </button>
                    <span>
                      <button type="button" onClick={() => movePhoto(photo.id, -1)} disabled={isPublishing || index === 0} aria-label="Mover foto para trás"><ChevronLeft size={14} /></button>
                      <button type="button" onClick={() => movePhoto(photo.id, 1)} disabled={isPublishing || index === photos.length - 1} aria-label="Mover foto para frente"><ChevronRight size={14} /></button>
                    </span>
                  </div>
                ))}
              </div>

              <div className="memory-preview-actions">
                <span>Foto {selectedPhoto.order + 1} selecionada</span>
              </div>
            </div>
          ) : (
            <button
              className="photo-composer photo-composer--picker"
              type="button"
              disabled={isPublishing}
              onClick={() => galleryInputRef.current?.click()}
            >
              <div>
                <ImagePlus size={34} aria-hidden="true" />
                <strong>Escolha a foto desse momento</strong>
                <span>JPG, PNG, HEIC ou outro formato aceito pelo navegador</span>
              </div>
            </button>
          )}

          <div className="photo-actions">
            <label className="button button--secondary">
              <ImagePlus size={17} /> <span>{photos.length ? 'Adicionar fotos' : 'Galeria'}</span>
              <input ref={galleryInputRef} type="file" accept="image/*" multiple onChange={chooseFiles} disabled={isPublishing || photos.length >= 10} />
            </label>
            <label className="button button--secondary">
              <Camera size={17} /> <span>Câmera</span>
              <input type="file" accept="image/*" capture="environment" onChange={chooseFiles} disabled={isPublishing || photos.length >= 10} />
            </label>
          </div>

          <div className="field date-picker-field">
            <span>Data do momento</span>
            <button
              className="event-picker-trigger"
              type="button"
              disabled={isPublishing}
              onClick={() => setIsDatePickerOpen((current) => !current)}
              aria-expanded={isDatePickerOpen}
            >
              <CalendarDays size={17} />
              {formatDateOnly(momentDate) ?? 'Escolha a data'}
            </button>
            {isDatePickerOpen ? (
              <div className="date-picker-field__panel">
                <LoveDatePicker
                  value={momentDate}
                  max={today}
                  quickNavigation
                  title="Data do momento"
                  onChange={(value) => {
                    setMomentDate(value);
                    setIsDatePickerOpen(false);
                  }}
                  onClose={() => setIsDatePickerOpen(false)}
                />
              </div>
            ) : null}
          </div>

          <fieldset className="memory-card-color-selector" disabled={isPublishing}>
            <legend>Cor do cartão <small>opcional</small></legend>
            <div>
              <button
                type="button"
                className={`memory-card-color-selector__default${cardColor ? '' : ' is-selected'}`}
                aria-pressed={!cardColor}
                onClick={() => setCardColor(null)}
              >Padrão</button>
              <label className={`memory-card-color-selector__custom${hasCustomCardColor ? ' is-selected' : ''}`}>
                <input
                  type="color"
                  value={cardColor ?? '#7A3148'}
                  onChange={(event) => setCardColor(event.target.value.toUpperCase())}
                  disabled={isPublishing}
                  aria-label="Escolher cor personalizada para o cartão"
                />
                <span style={{ backgroundColor: cardColor ?? undefined }}>{hasCustomCardColor ? <Check size={14} /> : '+'}</span>
                <b>Escolher cor</b>
              </label>
            </div>
          </fieldset>

          <label className="field">
            <span>Legenda</span>
            <textarea
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              maxLength={CAPTION_LIMIT}
              rows={4}
              placeholder="Escreva uma legenda curta…"
              required
              disabled={isPublishing}
            />
            <small className="character-count">{caption.length}/{CAPTION_LIMIT}</small>
          </label>

          {!cloudinary.isConfigured() ? (
            <p className="form-warning" role="status">
              O envio de fotos ficará disponível quando as variáveis públicas do Cloudinary forem adicionadas.
            </p>
          ) : null}
          {error && publishingStage === 'idle' ? <p className="form-error" role="alert">{error}</p> : null}
          <Button
            fullWidth
            type="submit"
            icon={<Send size={18} />}
            disabled={isPublishing || !photos.length || !caption.trim() || !momentDate || !cloudinary.isConfigured()}
          >
            Publicar memória
          </Button>
        </form>

        <Modal
          isOpen={Boolean(editingPhoto && editingFraming)}
          onClose={closePhotoEditor}
          backdropVariant="strong-blur"
          title="Editar foto"
          description="Mova com um dedo e use dois dedos para ampliar."
          size="lg"
          footer={(
            <>
              <Button variant="ghost" onClick={closePhotoEditor}>Cancelar</Button>
              <Button onClick={savePhotoFraming}>Salvar</Button>
            </>
          )}
        >
          {editingPhoto && editingFraming ? (
            <FramingPreview
              key={editingPhoto.id}
              previewUrl={editingPhoto.previewUrl}
              format={format}
              framing={editingFraming}
              disabled={false}
              onChange={setEditingFraming}
              onNaturalAspect={() => undefined}
            />
          ) : null}
        </Modal>
        {publishingStage !== 'idle' ? (
          <PublishingOverlay
            stage={publishingStage}
            error={error}
            onRetry={() => void publishMemory()}
            onBack={() => {
              setError(null);
              setPublishingStage('idle');
            }}
          />
        ) : null}
      </div>
    </PageTransition>
  );
}
