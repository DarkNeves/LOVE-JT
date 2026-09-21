import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, Download, Image as ImageIcon, Layers3, Palette, Send, Sparkles, X } from 'lucide-react';
import {
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';

import { Button } from '../../components/common/Button';
import { LOVE_COLOR_PRESETS, LoveColorPicker } from '../../components/common/LoveColorPicker';
import { useAppServices } from '../../services/AppServicesProvider';
import { getCloudinaryImageUrl } from '../../services/posts';
import { useLoveTheme } from '../../theme/LoveThemeProvider';
import type { CouplePost, MonthlyGoal } from '../../types/domain';
import { postMediaItems } from '../../utils/memoryDisplay';
import { MemoryCardVisual } from './MemoryCardVisual';
import { MonthlyGoalCardVisual } from './MonthlyGoalCardVisual';
import {
  createMemoryShareImageFile,
  downloadMemoryShareBlob,
  MEMORY_SHARE_GRADIENTS,
  memoryShareBackgroundPhoto,
  memoryShareBackgroundStyle,
  memoryShareFilename,
  reportMemoryShareExportFailure,
  renderMemoryShareElement,
  type MemoryShareAssetCache,
  type MemoryShareBackground,
  type MemoryShareSettings
} from './memoryShareArtwork';

type ExportAction = 'download' | 'share';

const focusableSelector = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
const unsupportedShareMessage = "Este dispositivo não permite compartilhar a imagem diretamente. Use 'Baixar imagem' para salvá-la.";

function canShareFile(file: File) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return true;
  return navigator.canShare({ files: [file] });
}

function isIOSWebKit() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function shareErrorName(reason: unknown) {
  if (!reason || typeof reason !== 'object') return '';
  const name = (reason as { name?: unknown }).name;
  return typeof name === 'string' ? name : '';
}

function isCanceledShare(reason: unknown) {
  return shareErrorName(reason) === 'AbortError';
}

function isUnsupportedShare(reason: unknown) {
  return reason instanceof TypeError
    || shareErrorName(reason) === 'NotSupportedError'
    || shareErrorName(reason) === 'DataError';
}

function ColorControl({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const customSelected = !LOVE_COLOR_PRESETS.some((option) => option.value === value.toUpperCase());
  return (
    <LoveColorPicker
      compact
      label={label}
      value={value}
      previewColor={value}
      options={LOVE_COLOR_PRESETS}
      customColor={value}
      customSelected={customSelected}
      onSelect={(nextValue) => { if (nextValue) onChange(nextValue); }}
      onCustomColorChange={onChange}
    />
  );
}

export function MemoryShareStudio({
  isOpen,
  post,
  goal,
  authorName,
  authorPhoto,
  currentUserId,
  onClose,
  onExitComplete
}: {
  isOpen: boolean;
  post?: CouplePost | null;
  goal?: MonthlyGoal | null;
  authorName?: string;
  authorPhoto?: string | null;
  currentUserId?: string | null;
  onClose: () => void;
  onExitComplete: () => void;
}) {
  const { cloudinary } = useAppServices();
  const { accent, darkBackgroundStyle, resolvedAppearance } = useLoveTheme();
  const reduceMotion = useReducedMotion();
  const shareItem = post ?? goal ?? null;
  const media = useMemo(() => post
    ? postMediaItems(post)
    : goal?.completion_photos.map((photo) => ({
        id: photo.id,
        url: photo.media_url,
        publicId: photo.cloudinary_public_id,
        order: photo.display_order,
        x: 50,
        y: 50,
        zoom: 1
      })) ?? [], [goal, post]);
  const [settings, setSettings] = useState<MemoryShareSettings>(() => ({
    format: '9:16',
    background: 'gradient',
    solidColor: '#251A20',
    gradientColors: ['#183A47', '#6F7771', '#D6B58F'],
    gradientDirection: 'diagonal-down',
    backgroundPhotoId: '',
    backgroundBlur: 14,
    cardScale: 100,
    mediaHeight: 100,
    cardTheme: 'white',
    cardAccentColor: '#7A3148',
    cardAccentTextColor: '#FFFFFF',
    showBranding: true,
    brandScale: 100
  }));
  const [fitScale, setFitScale] = useState(0);
  const [action, setAction] = useState<ExportAction | null>(null);
  const [preparedExport, setPreparedExport] = useState<{ key: string; blob: Blob; shareable: boolean | null } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const assetCacheRef = useRef<MemoryShareAssetCache>(new Map());
  const actionRef = useRef<ExportAction | null>(null);
  const onCloseRef = useRef(onClose);
  actionRef.current = action;
  onCloseRef.current = onClose;

  const exportKey = useMemo(() => shareItem
    ? `${shareItem.id}:${shareItem.updated_at}:${authorName ?? ''}:${authorPhoto ?? ''}:${currentUserId ?? ''}:${resolvedAppearance}:${darkBackgroundStyle}:${accent.primary}:${JSON.stringify(settings)}`
    : '', [accent.primary, authorName, authorPhoto, currentUserId, darkBackgroundStyle, resolvedAppearance, settings, shareItem]);
  const hasPreparedExport = preparedExport?.key === exportKey;
  const previewBackgroundPhoto = shareItem && settings.background === 'photo'
    ? memoryShareBackgroundPhoto(shareItem, settings.backgroundPhotoId, 'feed')
    : '';
  const exportBackgroundPhoto = shareItem && settings.background === 'photo'
    ? memoryShareBackgroundPhoto(shareItem, settings.backgroundPhotoId, 'viewer')
    : '';

  const updateSettings = useCallback((change: Partial<MemoryShareSettings>) => {
    setSettings((current) => ({ ...current, ...change }));
  }, []);

  const updateGradientColor = useCallback((index: number, value: string) => {
    setSettings((current) => {
      const colors: [string, string, string] = [...current.gradientColors];
      colors[index] = value;
      return { ...current, gradientColors: colors };
    });
  }, []);

  const downloadExport = useCallback((blob: Blob, filename: string, successMessage: string) => {
    try {
      downloadMemoryShareBlob(blob, filename);
      setFeedback({ type: 'success', message: successMessage });
      return true;
    } catch (reason) {
      reportMemoryShareExportFailure('download', reason);
      setFeedback({ type: 'error', message: 'Não foi possível baixar a imagem. Tente novamente.' });
      return false;
    }
  }, []);

  const shareExport = useCallback(async (blob: Blob, filename: string, generatedDuringThisTap: boolean) => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof File !== 'function') {
      downloadExport(blob, filename, 'Compartilhamento indisponível; a imagem foi baixada.');
      return false;
    }

    let file: File;
    try {
      file = createMemoryShareImageFile(blob, filename);
    } catch (reason) {
      reportMemoryShareExportFailure('file', reason);
      setFeedback({ type: 'error', message: unsupportedShareMessage });
      return false;
    }

    try {
      if (!canShareFile(file)) {
        downloadExport(blob, filename, 'Compartilhamento indisponível; a imagem foi baixada.');
        return false;
      }
    } catch (reason) {
      reportMemoryShareExportFailure('share', reason);
      downloadExport(blob, filename, 'Compartilhamento indisponível; a imagem foi baixada.');
      return false;
    }

    try {
      const shareData: ShareData = { files: [file] };
      // On iOS the file-only payload is the most reliable way to keep the
      // item classified as an image instead of a generic attachment.
      if (!isIOSWebKit()) {
        shareData.title = 'Nossa memória no Love JT';
        shareData.text = 'Um momento nosso, guardado no Love JT 💙';
      }
      await navigator.share(shareData);
      setFeedback({ type: 'success', message: 'Memória pronta para compartilhar.' });
      return true;
    } catch (reason) {
      if (isCanceledShare(reason)) {
        setFeedback(null);
        return true;
      }
      reportMemoryShareExportFailure('share', reason);
      if (isUnsupportedShare(reason)) {
        downloadExport(blob, filename, 'Compartilhamento indisponível; a imagem foi baixada.');
        return false;
      }
      setFeedback({
        type: 'error',
        message: generatedDuringThisTap
          ? 'A imagem está pronta. Toque em Compartilhar novamente para abrir as opções do celular.'
          : "Não foi possível abrir o compartilhamento. Tente novamente ou use 'Baixar imagem'."
      });
      return true;
    }
  }, [downloadExport]);

  useEffect(() => {
    if (media.length === 0) return;
    setSettings((current) => media.some((item) => item.id === current.backgroundPhotoId)
      ? current
      : { ...current, backgroundPhotoId: media[0].id });
  }, [media]);

  useEffect(() => {
    setFeedback(null);
    setPreparedExport(null);
  }, [exportKey]);

  useLayoutEffect(() => {
    if (!shareItem || !sceneRef.current || !cardRef.current) return;
    const scene = sceneRef.current;
    const card = cardRef.current;
    const measure = () => {
      const availableWidth = scene.clientWidth * 0.78;
      const availableHeight = scene.clientHeight * 0.78;
      const nextScale = Math.min(1, availableWidth / card.offsetWidth, availableHeight / card.offsetHeight);
      if (Number.isFinite(nextScale) && nextScale > 0) {
        setFitScale((current) => Math.abs(current - nextScale) < 0.001 ? current : nextScale);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(scene);
    observer.observe(card);
    return () => observer.disconnect();
  }, [settings.format, shareItem]);

  useEffect(() => {
    if (!shareItem) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    let scrollLocked = false;
    const lockTimer = window.setTimeout(() => {
      document.body.style.overflow = 'hidden';
      scrollLocked = true;
      panelRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
    }, reduceMotion ? 0 : 230);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !actionRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>(focusableSelector)];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(lockTimer);
      if (scrollLocked) document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      assetCacheRef.current.clear();
      previousFocus?.focus();
    };
  }, [reduceMotion, shareItem]);

  const createExport = useCallback(async (nextAction: ExportAction) => {
    const scene = sceneRef.current;
    if (!shareItem || !scene || actionRef.current) return;
    actionRef.current = nextAction;
    setAction(nextAction);
    setFeedback(null);
    try {
      const blob = await renderMemoryShareElement(
        scene,
        settings.format,
        assetCacheRef.current,
        cloudinary.fetchExportImage
      );
      const filename = memoryShareFilename(shareItem, settings.format);
      setPreparedExport({ key: exportKey, blob, shareable: null });
      if (nextAction === 'download') {
        downloadExport(blob, filename, 'Memória salva com carinho.');
      } else {
        const shareable = await shareExport(blob, filename, true);
        setPreparedExport((current) => current?.key === exportKey ? { ...current, shareable } : current);
      }
    } catch (reason) {
      reportMemoryShareExportFailure('blob', reason);
      setFeedback({ type: 'error', message: 'Não foi possível preparar a imagem em alta qualidade.' });
    } finally {
      actionRef.current = null;
      setAction(null);
    }
  }, [cloudinary, downloadExport, exportKey, settings.format, shareExport, shareItem]);

  const sharePrepared = useCallback(() => {
    if (!shareItem || actionRef.current) return;
    if (!preparedExport || preparedExport.key !== exportKey) {
      void createExport('share');
      return;
    }
    const filename = memoryShareFilename(shareItem, settings.format);
    actionRef.current = 'share';
    setAction('share');
    setFeedback(null);
    void shareExport(preparedExport.blob, filename, false)
      .then((shareable) => {
        setPreparedExport((current) => current?.key === exportKey ? { ...current, shareable } : current);
      })
      .finally(() => {
        actionRef.current = null;
        setAction(null);
      });
  }, [createExport, exportKey, preparedExport, settings.format, shareExport, shareItem]);

  const downloadArtwork = useCallback(() => {
    if (!shareItem || actionRef.current) return;
    if (preparedExport?.key === exportKey) {
      downloadExport(preparedExport.blob, memoryShareFilename(shareItem, settings.format), 'Memória salva com carinho.');
      return;
    }
    void createExport('download');
  }, [createExport, downloadExport, exportKey, preparedExport, settings.format, shareItem]);

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && !action) onClose();
  };

  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {isOpen && shareItem ? (
        <motion.div
          className="memory-share-backdrop"
          onMouseDown={closeFromBackdrop}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.22, ease: 'easeOut' }}
        >
          <motion.section
            ref={panelRef}
            className="memory-share-studio"
            role="dialog"
            aria-modal="true"
            aria-labelledby="memory-share-title"
            initial={reduceMotion ? false : { opacity: 0, y: 20, scale: 0.982 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 14, scale: 0.99 }}
            transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="memory-share-studio__header">
              <div><span><Sparkles size={14} /> COMPARTILHAR</span><h2 id="memory-share-title">Sua memória, do jeitinho do app</h2><p>Personalize o fundo e as proporções sem perder a identidade do cartão.</p></div>
              <button type="button" onClick={onClose} disabled={Boolean(action)} aria-label="Fechar compartilhamento"><X size={20} /></button>
            </header>

            <div className="memory-share-studio__content">
              <div className="memory-share-preview-column">
                <div className={`memory-share-preview memory-share-preview--${settings.format.replace(':', 'x')}`}>
                  <div ref={sceneRef} className="memory-share-artwork" style={memoryShareBackgroundStyle(settings)} role="img" aria-label="Prévia da memória centralizada sobre o fundo escolhido">
                    {previewBackgroundPhoto ? (
                      <div className="memory-share-artwork__background" aria-hidden="true">
                        <img src={previewBackgroundPhoto} data-export-src={exportBackgroundPhoto} crossOrigin="anonymous" alt="" style={{ filter: `blur(${settings.backgroundBlur}px)` }} />
                      </div>
                    ) : null}
                    <div ref={cardRef} className="memory-share-artwork__card-positioner" style={{ '--memory-share-card-scale': fitScale * (settings.cardScale / 100) } as CSSProperties}>
                      <div
                        className={`memory-share-artwork__card memory-card is-card-${settings.cardTheme}${goal ? ' memory-card--monthly-goal' : ''}`}
                        style={{
                          '--memory-share-brand-scale': settings.brandScale / 100,
                          '--color-primary': post ? accent.primary : undefined,
                          '--memory-share-card-accent': settings.cardAccentColor,
                          '--memory-share-card-accent-text': settings.cardAccentTextColor
                        } as CSSProperties}
                      >
                        {post ? (
                          <MemoryCardVisual
                            post={post}
                            authorName={authorName ?? 'Seu amor'}
                            authorPhoto={authorPhoto}
                            currentUserId={currentUserId}
                            staticVisual
                            exportBranding={settings.showBranding}
                            mediaHeightPercent={settings.mediaHeight}
                          />
                        ) : goal ? (
                          <MonthlyGoalCardVisual
                            goal={goal}
                            currentUserId={currentUserId}
                            staticVisual
                            exportBranding={settings.showBranding}
                            mediaHeightPercent={settings.mediaHeight}
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
                <small>O mesmo cartão do feed · alta qualidade somente ao baixar ou compartilhar</small>
              </div>

              <div className="memory-share-controls">
                <fieldset className="memory-share-formats">
                  <legend>Formato final</legend>
                  <div>
                    <button type="button" className={settings.format === '9:16' ? 'is-selected' : ''} aria-pressed={settings.format === '9:16'} onClick={() => updateSettings({ format: '9:16' })}><span className="is-story" aria-hidden="true" /><strong>9:16</strong><small>Story</small></button>
                    <button type="button" className={settings.format === '4:3' ? 'is-selected' : ''} aria-pressed={settings.format === '4:3'} onClick={() => updateSettings({ format: '4:3' })}><span className="is-post" aria-hidden="true" /><strong>4:3</strong><small>Post</small></button>
                    <button type="button" className={settings.format === '3:4' ? 'is-selected' : ''} aria-pressed={settings.format === '3:4'} onClick={() => updateSettings({ format: '3:4' })}><span className="is-portrait" aria-hidden="true" /><strong>3:4</strong><small>Retrato</small></button>
                    <button type="button" className={settings.format === '1:1' ? 'is-selected' : ''} aria-pressed={settings.format === '1:1'} onClick={() => updateSettings({ format: '1:1' })}><span className="is-square" aria-hidden="true" /><strong>1:1</strong><small>Quadrado</small></button>
                  </div>
                </fieldset>

                <fieldset className="memory-share-card-theme">
                  <legend>Aparência do cartão</legend>
                  <div>
                    <button type="button" className={settings.cardTheme === 'white' ? 'is-selected' : ''} aria-pressed={settings.cardTheme === 'white'} onClick={() => updateSettings({ cardTheme: 'white' })}><span className="is-white" aria-hidden="true" /><strong>Branco</strong></button>
                    <button type="button" className={settings.cardTheme === 'black' ? 'is-selected' : ''} aria-pressed={settings.cardTheme === 'black'} onClick={() => updateSettings({ cardTheme: 'black' })}><span className="is-black" aria-hidden="true" /><strong>Preto</strong></button>
                  </div>
                  {goal ? (
                    <div className="memory-share-card-accent-controls">
                      <ColorControl label="Cor principal" value={settings.cardAccentColor} onChange={(cardAccentColor) => updateSettings({ cardAccentColor })} />
                      <ColorControl label="Texto e troféu" value={settings.cardAccentTextColor} onChange={(cardAccentTextColor) => updateSettings({ cardAccentTextColor })} />
                    </div>
                  ) : null}
                </fieldset>

                <fieldset className="memory-share-background-controls">
                  <legend>Fundo da imagem</legend>
                  <div className="memory-share-segmented" aria-label="Tipo de fundo">
                    {([
                      ['solid', 'Cor', <Palette size={14} />],
                      ['gradient', 'Gradiente', <Layers3 size={14} />],
                      ['photo', 'Foto', <ImageIcon size={14} />]
                    ] as Array<[MemoryShareBackground, string, ReactElement]>).map(([id, label, icon]) => (
                      <button key={id} type="button" className={settings.background === id ? 'is-selected' : ''} aria-pressed={settings.background === id} onClick={() => updateSettings({ background: id })}>{icon}{label}</button>
                    ))}
                  </div>

                  {settings.background === 'solid' ? <ColorControl label="Cor do fundo" value={settings.solidColor} onChange={(solidColor) => updateSettings({ solidColor })} /> : null}
                  {settings.background === 'gradient' ? (
                    <div className="memory-share-gradient-controls">
                      <div className="memory-share-color-row">
                        {settings.gradientColors.map((color, index) => <ColorControl key={index} label={`Cor ${index + 1}`} value={color} onChange={(value) => updateGradientColor(index, value)} />)}
                      </div>
                      <span className="memory-share-control-label">Direção</span>
                      <div className="memory-share-direction-strip">
                        {MEMORY_SHARE_GRADIENTS.map((option) => <button key={option.id} type="button" className={settings.gradientDirection === option.id ? 'is-selected' : ''} aria-pressed={settings.gradientDirection === option.id} onClick={() => updateSettings({ gradientDirection: option.id })}>{option.label}</button>)}
                      </div>
                    </div>
                  ) : null}
                  {settings.background === 'photo' ? (
                    <div className="memory-share-photo-background">
                      <span className="memory-share-control-label">Foto de fundo</span>
                      <div className="memory-share-photo-strip">
                        {media.map((item, index) => (
                          <button key={item.id} type="button" className={settings.backgroundPhotoId === item.id ? 'is-selected' : ''} aria-label={`Usar foto ${index + 1} como fundo`} aria-pressed={settings.backgroundPhotoId === item.id} onClick={() => updateSettings({ backgroundPhotoId: item.id })}>
                            <img src={getCloudinaryImageUrl(item.url, 'thumbnail')} alt="" loading="lazy" />
                            {settings.backgroundPhotoId === item.id ? <Check size={14} /> : null}
                          </button>
                        ))}
                      </div>
                      <label className="memory-share-range"><span><span>Desfoque do fundo</span><b>{settings.backgroundBlur}px</b></span><input type="range" min="0" max="30" step="1" value={settings.backgroundBlur} onChange={(event) => updateSettings({ backgroundBlur: Number(event.target.value) })} /></label>
                    </div>
                  ) : null}
                </fieldset>

                <fieldset className="memory-share-card-controls">
                  <legend>Proporções do cartão</legend>
                  <div>
                    <label className="memory-share-range"><span><span>Tamanho do cartão</span><b>{settings.cardScale}%</b></span><input type="range" min="80" max="120" step="1" value={settings.cardScale} onChange={(event) => updateSettings({ cardScale: Number(event.target.value) })} /></label>
                    <label className="memory-share-range"><span><span>Altura da área de fotos</span><b>{settings.mediaHeight}%</b></span><input type="range" min="70" max="130" step="1" value={settings.mediaHeight} onChange={(event) => updateSettings({ mediaHeight: Number(event.target.value) })} /></label>
                  </div>
                </fieldset>

                <fieldset className="memory-share-brand-control">
                  <legend>Marca Love JT</legend>
                  <button type="button" className={settings.showBranding ? 'is-selected' : ''} aria-pressed={settings.showBranding} onClick={() => updateSettings({ showBranding: !settings.showBranding })}>
                    <span aria-hidden="true"><img src="/icons/notification-icon.png" alt="" /></span>
                    <span><strong>{settings.showBranding ? 'Marca visível' : 'Marca oculta'}</strong><small>Logo e nome dentro do cartão</small></span>
                  </button>
                  {settings.showBranding ? (
                    <label className="memory-share-range memory-share-brand-size">
                      <span><span>Tamanho da marca</span><b>{settings.brandScale}%</b></span>
                      <input type="range" min="70" max="140" step="5" value={settings.brandScale} onChange={(event) => updateSettings({ brandScale: Number(event.target.value) })} />
                    </label>
                  ) : null}
                </fieldset>

                {feedback ? <p className={`memory-share-feedback is-${feedback.type}`} role="status">{feedback.type === 'success' ? <Check size={15} /> : null}{feedback.message}</p> : null}
              </div>
            </div>

            <footer className="memory-share-studio__footer">
              <Button variant="secondary" icon={<Download size={17} />} isLoading={action === 'download'} disabled={!fitScale || Boolean(action)} onClick={downloadArtwork}>Baixar imagem</Button>
              <Button icon={<Send size={17} strokeWidth={1.9} />} isLoading={action === 'share'} disabled={!fitScale || Boolean(action)} onClick={sharePrepared}>{hasPreparedExport && preparedExport?.shareable ? 'Compartilhar agora' : 'Compartilhar'}</Button>
            </footer>
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
