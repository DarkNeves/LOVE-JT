import { ArrowLeft, Bookmark, Download, Grid2X2, Heart, Images, Pencil, Plus, RefreshCw, Send, Trash2, Trophy } from 'lucide-react';
import { Component, lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { BottomSheet } from '../../components/common/BottomSheet';
import { usePhotoMediaViewer } from '../../components/common/usePhotoMediaViewer';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PageHeader } from '../../components/common/PageHeader';
import { PhotoViewer } from '../../components/modals/PhotoViewer';
import { PageTransition, TapCard } from '../../components/motion/LoveMotion';
import { decodeImageElement, preloadImage } from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { AppUser, CouplePost, MonthlyGoal } from '../../types/domain';
import { memoryFeedImageVariant, postMediaItems } from '../../utils/memoryDisplay';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { PartnerProfileSheet } from '../profile/PartnerProfileSheet';
import { ConquestPhotoEditor, type ConquestPhotoUpdate } from './ConquestPhotoEditor';
import { useMemories } from './useMemories';
import { MemoryCardVisual } from './MemoryCardVisual';
import { MonthlyGoalCardVisual } from './MonthlyGoalCardVisual';
import { GalleryPhotoViewer, type GalleryViewerSelection } from './GalleryPhotoViewer';
import { MemoryPhotoViewer, type MemoryViewerPhoto } from './MemoryPhotoViewer';
import { downloadImageCollection, type NativeDownloadUrl } from './memoryImageActions';
import { useAppServices } from '../../services/AppServicesProvider';

const MemoryShareStudio = lazy(() => import('./MemoryShareStudio').then((module) => ({ default: module.MemoryShareStudio })));

class MemoryShareBoundary extends Component<{
  children: ReactNode;
  resetKey: string;
  onFailure: () => void;
}, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (import.meta.env.DEV) console.error('[MemoryShareStudio] A tela de compartilhamento foi isolada após uma falha.', error);
    else console.error('[MemoryShareStudio] Não foi possível abrir o compartilhamento.');
    this.props.onFailure();
  }

  componentDidUpdate(previous: Readonly<{ resetKey: string }>) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface GalleryPhoto {
  id: string;
  postId?: string;
  goalId?: string;
  imageUrl: string;
  alt: string;
  groupKey: string;
  groupLabel: string;
  caption: string | null;
  contextLabel: string | null;
}

function memoryDate(post: CouplePost) {
  const date = post.moment_date
    ? new Date(`${post.moment_date}T12:00:00`)
    : new Date(post.created_at);
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

function galleryPhotosForPosts(posts: CouplePost[]): GalleryPhoto[] {
  return [...posts]
    .sort((left, right) => {
      const dateDifference = memoryDate(right).getTime() - memoryDate(left).getTime();
      return dateDifference || new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
    })
    .flatMap((post) => {
      const date = memoryDate(post);
      const groupKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const groupLabel = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).toLocaleUpperCase('pt-BR');
      const mediaItems = postMediaItems(post);
      return mediaItems.map((media, index) => ({
        id: media.id,
        postId: post.id,
        imageUrl: media.url,
        alt: `${post.caption}${mediaItems.length > 1 ? ` — foto ${index + 1}` : ''}`,
        groupKey,
        groupLabel,
        caption: post.caption,
        contextLabel: null
      }));
    });
}

function MemoryCard({ post, authorName, authorPhoto, currentUserId, requesterName, priority = false, onOpen, onShare, onInteraction, onRequestDeletion, onRespondDeletion, onOpenAuthor }: {
  post: CouplePost;
  authorName: string;
  authorPhoto?: string | null;
  currentUserId?: string | null;
  requesterName: string;
  priority?: boolean;
  onOpen: (photoIndex: number, source?: string) => void;
  onShare: () => void;
  onInteraction: (postId: string, liked: boolean, favorited: boolean) => void;
  onRequestDeletion: () => Promise<void>;
  onRespondDeletion: (decision: 'approve' | 'reject') => Promise<void>;
  onOpenAuthor?: () => void;
}) {
  const { cloudinary } = useAppServices();
  const [menuOpen, setMenuOpen] = useState(false);
  const [deletionOpen, setDeletionOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const photoCount = postMediaItems(post).length;
  return (
    <TapCard className="memory-card">
      <MemoryCardVisual
        post={post}
        authorName={authorName}
        authorPhoto={authorPhoto}
        currentUserId={currentUserId}
        priority={priority}
        interactiveMode="memories-feed"
        onOpen={onOpen}
        onOpenAuthor={onOpenAuthor}
        onInteraction={onInteraction}
        onShare={onShare}
        moreExpanded={menuOpen}
        onMore={() => { setDownloadError(null); setMenuOpen(true); }}
        footerExtra={deletionOpen || post.delete_request?.status === 'pending' ? (
            <div className="memory-card__delete">
              <MemoryDeleteControls
                post={post}
                currentUserId={currentUserId}
                requesterName={requesterName}
                onRequest={onRequestDeletion}
                onRespond={onRespondDeletion}
                startConfirming={deletionOpen}
                onDismiss={() => setDeletionOpen(false)}
              />
            </div>
          ) : null}
      />
      <BottomSheet isOpen={menuOpen} onClose={() => setMenuOpen(false)} ariaLabel="Opções da memória" className="memory-options-sheet">
          <span className="memory-options-sheet__handle" aria-hidden="true" />
          <header><span className="eyebrow">MEMÓRIA</span><h2>Opções</h2></header>
          <div className="memory-options-sheet__actions">
            <button
              type="button"
              disabled={isDownloading}
              onClick={() => {
                setIsDownloading(true);
                setDownloadError(null);
                void downloadMemoryImages(post, post.media_url, cloudinary.createImageDownload).then(() => setMenuOpen(false)).catch(() => {
                  setDownloadError('Não foi possível baixar todas as fotos. Tente novamente.');
                }).finally(() => setIsDownloading(false));
              }}
            >
              <span><Download size={19} /></span><div><strong>{isDownloading ? 'Baixando…' : 'Baixar'}</strong><small>{photoCount > 1 ? `Todas as ${photoCount} fotos em boa qualidade` : 'Imagem em boa qualidade'}</small></div>
            </button>
            <button className="is-destructive" type="button" onClick={() => { setMenuOpen(false); setDeletionOpen(true); }}>
              <span><Trash2 size={19} /></span><div><strong>Apagar</strong><small>Solicita a aprovação do seu amor</small></div>
            </button>
          </div>
          {downloadError ? <p className="memory-options-sheet__error" role="alert">{downloadError}</p> : null}
      </BottomSheet>
    </TapCard>
  );
}

function MemoryDeleteControls({ post, currentUserId, requesterName, onRequest, onRespond, startConfirming = false, onDismiss }: {
  post: CouplePost;
  currentUserId?: string | null;
  requesterName: string;
  onRequest: () => Promise<void>;
  onRespond: (decision: 'approve' | 'reject') => Promise<void>;
  startConfirming?: boolean;
  onDismiss?: () => void;
}) {
  const [confirming, setConfirming] = useState(startConfirming);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = post.delete_request;

  const run = async (action: () => Promise<void>) => {
    setIsWorking(true);
    setError(null);
    try {
      await action();
      setConfirming(false);
      onDismiss?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar a solicitação.');
    } finally {
      setIsWorking(false);
    }
  };

  if (request?.status === 'pending' && request.requested_by === currentUserId) {
    return (
      <div className="memory-delete-status" role="status">
        <strong>Solicitação de exclusão enviada.</strong>
        <span>Aguardando a outra pessoa confirmar.</span>
      </div>
    );
  }

  if (request?.status === 'pending') {
    return (
      <div className="memory-delete-decision">
        <p><strong>{requesterName}</strong> quer apagar esta memória.</p>
        {error ? <span role="alert">{error}</span> : null}
        <div>
          <button type="button" disabled={isWorking} onClick={() => void run(() => onRespond('reject'))}>Manter memória</button>
          <button className="is-destructive" type="button" disabled={isWorking} onClick={() => void run(() => onRespond('approve'))}>Apagar</button>
        </div>
      </div>
    );
  }

  if (confirming) {
    return (
      <div className="memory-delete-confirm">
        <p>A exclusão só acontecerá se a outra pessoa também aprovar.</p>
        {error ? <span role="alert">{error}</span> : null}
        <div>
          <button type="button" disabled={isWorking} onClick={() => { setConfirming(false); onDismiss?.(); }}>Cancelar</button>
          <button className="is-destructive" type="button" disabled={isWorking} onClick={() => void run(onRequest)}>Enviar solicitação</button>
        </div>
      </div>
    );
  }

  return (
    <button className="memory-delete-trigger" type="button" onClick={() => setConfirming(true)}>
      <Trash2 size={16} /> Apagar memória
    </button>
  );
}

function monthlyGoalDate(goal: MonthlyGoal) {
  const value = goal.completion_date ? `${goal.completion_date}T12:00:00` : goal.completed_at ?? goal.updated_at;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

function galleryPhotosForGoals(goals: MonthlyGoal[]): GalleryPhoto[] {
  return goals.flatMap((goal) => {
    const date = monthlyGoalDate(goal);
    const groupKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const groupLabel = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).toLocaleUpperCase('pt-BR');
    return goal.completion_photos.map((photo, index) => ({
      id: photo.id,
      goalId: goal.id,
      imageUrl: photo.media_url,
      alt: `${goal.chosen_option ?? 'Conquista do mês'}${goal.completion_photos.length > 1 ? ` — foto ${index + 1}` : ''}`,
      groupKey,
      groupLabel,
      caption: goal.completion_caption ?? goal.chosen_option ?? null,
      contextLabel: 'Conquista do mês'
    }));
  });
}

function MonthlyGoalMemoryCard({ goal, currentUserId, priority = false, onOpen, onShare, onEditPhotos, onInteraction, onDelete }: {
  goal: MonthlyGoal;
  currentUserId?: string | null;
  priority?: boolean;
  onOpen: (photoIndex: number, source?: string) => void;
  onShare: () => void;
  onEditPhotos: () => void;
  onInteraction: (liked: boolean, favorited: boolean) => void;
  onDelete: () => Promise<void>;
}) {
  const { cloudinary } = useAppServices();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const photoCount = goal.completion_photos.length;
  const download = async () => {
    if (!photoCount) return;
    setIsWorking(true);
    setMenuError(null);
    try {
      await downloadGoalImages(goal, undefined, cloudinary.createImageDownload);
      setMenuOpen(false);
    } catch {
      setMenuError(photoCount > 1 ? 'Não foi possível baixar todas as fotos. Tente novamente.' : 'Não foi possível baixar a imagem. Tente novamente.');
    } finally {
      setIsWorking(false);
    }
  };

  const remove = async () => {
    if (goal.spun_by !== currentUserId) {
      setMenuError('Somente quem girou esta roleta pode excluir a meta.');
      return;
    }
    setIsWorking(true);
    setMenuError(null);
    try {
      await onDelete();
      setMenuOpen(false);
    } catch (reason) {
      setMenuError(reason instanceof Error ? reason.message : 'Não foi possível excluir esta conquista.');
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <TapCard className="memory-card memory-card--monthly-goal">
      <MonthlyGoalCardVisual
        goal={goal}
        currentUserId={currentUserId}
        priority={priority}
        moreExpanded={menuOpen}
        interactiveMode="memories-feed"
        onOpen={onOpen}
        onShare={onShare}
        onInteraction={onInteraction}
        onMore={() => { setMenuError(null); setConfirmingDelete(false); setMenuOpen(true); }}
      />
      <BottomSheet isOpen={menuOpen} onClose={() => !isWorking && setMenuOpen(false)} dismissDisabled={isWorking} ariaLabel="Opções da conquista" className="memory-options-sheet">
          <span className="memory-options-sheet__handle" aria-hidden="true" />
          <header><span className="eyebrow">CONQUISTA DO MÊS</span><h2>{confirmingDelete ? 'Excluir conquista?' : 'Opções'}</h2></header>
          {confirmingDelete ? (
            <div className="memory-delete-decision">
              <p>A meta e suas fotos serão removidas definitivamente.</p>
              {goal.spun_by !== currentUserId ? <span role="alert">Somente quem girou esta roleta pode excluir a meta.</span> : null}
              {menuError ? <span role="alert">{menuError}</span> : null}
              <div>
                <button type="button" disabled={isWorking} onClick={() => setConfirmingDelete(false)}>Cancelar</button>
                <button className="is-destructive" type="button" disabled={isWorking || goal.spun_by !== currentUserId} onClick={() => void remove()}>Excluir</button>
              </div>
            </div>
          ) : (
            <div className="memory-options-sheet__actions">
              <button type="button" disabled={isWorking} onClick={() => void download()}>
                <span><Download size={19} /></span><div><strong>{isWorking ? 'Baixando…' : 'Baixar'}</strong><small>{photoCount > 1 ? `Todas as ${photoCount} fotos em boa qualidade` : 'Foto principal em boa qualidade'}</small></div>
              </button>
              {goal.spun_by === currentUserId ? (
                <button type="button" disabled={isWorking} onClick={() => { setMenuOpen(false); onEditPhotos(); }}>
                  <span><Pencil size={19} /></span><div><strong>Editar fotos</strong><small>Adicionar, remover ou reorganizar</small></div>
                </button>
              ) : null}
              <button className="is-destructive" type="button" onClick={() => setConfirmingDelete(true)}>
                <span><Trash2 size={19} /></span><div><strong>Apagar</strong><small>Respeita quem girou a roleta</small></div>
              </button>
            </div>
          )}
          {!confirmingDelete && menuError ? <p className="memory-options-sheet__error" role="alert">{menuError}</p> : null}
      </BottomSheet>
    </TapCard>
  );
}

function isIOSDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

async function downloadMemoryImages(post: CouplePost, singleImageUrl: string, createUrl: NativeDownloadUrl) {
  const media = postMediaItems(post);
  return downloadImageCollection(
    media.map((item) => ({ imageUrl: media.length > 1 ? item.url : singleImageUrl, photoId: item.id })),
    post.created_at,
    'memoria', createUrl
  );
}

async function downloadGoalImages(goal: MonthlyGoal, fallbackImageUrl: string | undefined, createUrl: NativeDownloadUrl) {
  const imageUrls = goal.completion_photos.map((photo) => ({ imageUrl: photo.media_url, photoId: photo.id }));
  if (imageUrls.length === 0 && fallbackImageUrl) imageUrls.push({ imageUrl: fallbackImageUrl, photoId: goal.id });
  return downloadImageCollection(
    imageUrls,
    goal.completion_date ?? goal.completed_at ?? goal.created_at,
    'conquista', createUrl
  );
}

function MemoryViewerActions({ post, imageUrl, currentUserId, requesterName, onShare, onInteraction, onRequest, onRespond }: {
  post: CouplePost;
  imageUrl: string;
  currentUserId?: string | null;
  requesterName: string;
  onShare: () => void;
  onInteraction: (liked: boolean, favorited: boolean) => void;
  onRequest: () => Promise<void>;
  onRespond: (decision: 'approve' | 'reject') => Promise<void>;
}) {
  const { cloudinary } = useAppServices();
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [deletionOpen, setDeletionOpen] = useState(false);
  const interaction = post.interactions?.find((item) => item.user_id === currentUserId);
  const liked = interaction?.liked ?? false;
  const favorited = interaction?.favorited ?? false;
  const photoCount = postMediaItems(post).length;

  const downloadOriginal = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadMemoryImages(post, imageUrl, cloudinary.createImageDownload);
    } catch {
      setDownloadError(photoCount > 1 ? 'Não foi possível baixar todas as fotos. Tente novamente.' : 'Não foi possível baixar a imagem. Tente novamente.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="memory-viewer-actions memory-viewer-actions--post monthly-goal-viewer-actions">
      <div>
        <button type="button" className={liked ? 'is-active' : ''} aria-label={liked ? 'Remover curtida' : 'Curtir'} title={liked ? 'Remover curtida' : 'Curtir'} aria-pressed={liked} onClick={() => onInteraction(!liked, favorited)}><Heart size={16} fill={liked ? 'currentColor' : 'none'} /></button>
        <button type="button" className={favorited ? 'is-active' : ''} aria-label={favorited ? 'Remover dos favoritos' : 'Favoritar'} title={favorited ? 'Remover dos favoritos' : 'Favoritar'} aria-pressed={favorited} onClick={() => onInteraction(liked, !favorited)}><Bookmark size={16} fill={favorited ? 'currentColor' : 'none'} /></button>
        <button type="button" aria-label="Compartilhar" title="Compartilhar" onClick={onShare}><Send size={16} strokeWidth={1.9} /></button>
        <button type="button" aria-label={isDownloading ? 'Baixando imagens' : photoCount > 1 ? 'Baixar todas as fotos' : 'Baixar imagem'} title={isDownloading ? 'Baixando imagens' : photoCount > 1 ? 'Baixar todas as fotos' : 'Baixar imagem'} disabled={isDownloading} onClick={() => void downloadOriginal()}><Download size={16} /></button>
        <button type="button" className="is-destructive" aria-label="Apagar memória" title="Apagar memória" onClick={() => setDeletionOpen(true)}><Trash2 size={16} /></button>
      </div>
      {deletionOpen || post.delete_request?.status === 'pending' ? (
        <MemoryDeleteControls
          post={post}
          currentUserId={currentUserId}
          requesterName={requesterName}
          onRequest={onRequest}
          onRespond={onRespond}
          startConfirming={deletionOpen}
          onDismiss={() => setDeletionOpen(false)}
        />
      ) : null}
      {downloadError ? <p className="memory-download-error" role="alert">{downloadError}</p> : null}
    </div>
  );
}

function MonthlyGoalViewerActions({ goal, imageUrl, currentUserId, onShare, onInteraction, onDelete }: {
  goal: MonthlyGoal;
  imageUrl: string;
  currentUserId?: string | null;
  onShare: () => void;
  onInteraction: (liked: boolean, favorited: boolean) => void;
  onDelete: () => Promise<void>;
}) {
  const { cloudinary } = useAppServices();
  const [confirming, setConfirming] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const interaction = goal.interactions?.find((item) => item.user_id === currentUserId);
  const liked = interaction?.liked ?? false;
  const favorited = interaction?.favorited ?? false;
  const photoCount = goal.completion_photos.length;

  const download = async () => {
    setIsWorking(true);
    setError(null);
    try {
      await downloadGoalImages(goal, imageUrl, cloudinary.createImageDownload);
    } catch {
      setError(photoCount > 1 ? 'Não foi possível baixar todas as fotos. Tente novamente.' : 'Não foi possível baixar a imagem. Tente novamente.');
    } finally {
      setIsWorking(false);
    }
  };

  const remove = async () => {
    if (goal.spun_by !== currentUserId) {
      setError('Somente quem girou esta roleta pode excluir a meta.');
      return;
    }
    setIsWorking(true);
    setError(null);
    try { await onDelete(); } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível excluir esta conquista.');
    } finally { setIsWorking(false); }
  };

  return (
    <div className="memory-viewer-actions monthly-goal-viewer-actions">
      <div>
        <button type="button" className={liked ? 'is-active' : ''} aria-label={liked ? 'Remover curtida' : 'Curtir'} title={liked ? 'Remover curtida' : 'Curtir'} aria-pressed={liked} onClick={() => onInteraction(!liked, favorited)}><Heart size={16} fill={liked ? 'currentColor' : 'none'} /></button>
        <button type="button" className={favorited ? 'is-active' : ''} aria-label={favorited ? 'Remover dos favoritos' : 'Favoritar'} title={favorited ? 'Remover dos favoritos' : 'Favoritar'} aria-pressed={favorited} onClick={() => onInteraction(liked, !favorited)}><Bookmark size={16} fill={favorited ? 'currentColor' : 'none'} /></button>
        <button type="button" aria-label="Compartilhar" title="Compartilhar" onClick={onShare}><Send size={16} strokeWidth={1.9} /></button>
        <button type="button" aria-label={isWorking ? 'Baixando imagens' : photoCount > 1 ? 'Baixar todas as fotos' : 'Baixar imagem'} title={isWorking ? 'Baixando imagens' : photoCount > 1 ? 'Baixar todas as fotos' : 'Baixar imagem'} disabled={isWorking} onClick={() => void download()}><Download size={16} /></button>
        <button type="button" className="is-destructive" aria-label="Apagar conquista" title="Apagar conquista" disabled={isWorking} onClick={() => { setError(null); setConfirming(true); }}><Trash2 size={16} /></button>
      </div>
      {confirming ? <div className="monthly-goal-viewer-delete"><span>{goal.spun_by === currentUserId ? 'Excluir esta conquista definitivamente?' : 'Somente quem girou esta roleta pode excluir a meta.'}</span><div><button type="button" disabled={isWorking} onClick={() => setConfirming(false)}>Cancelar</button><button type="button" className="is-destructive" disabled={isWorking || goal.spun_by !== currentUserId} onClick={() => void remove()}>Excluir</button></div></div> : null}
      {error ? <p className="memory-download-error" role="alert">{error}</p> : null}
    </div>
  );
}

export function MemoriesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, partner, userId } = useSessionBootstrap();
  const requestedId = (location.state as { photoId?: string } | null)?.photoId
    ?? new URLSearchParams(location.search).get('memory') ?? undefined;
  const requestedPhotoId = (location.state as { memoryPhotoId?: string } | null)?.memoryPhotoId;
  const [detailPostId, setDetailPostId] = useState(requestedId);
  const memories = useMemories(detailPostId);
  const [requestedMemoryMissing, setRequestedMemoryMissing] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const { photo: feedViewerPhoto, isOpen: isFeedViewerOpen, open: openFeedViewer, close: closeFeedViewer, clear: clearFeedViewer } = usePhotoMediaViewer<MemoryViewerPhoto>();
  const galleryViewer = usePhotoMediaViewer<GalleryViewerSelection>();
  const galleryMemoryIdRef = useRef<string | null>(null);
  const [galleryMemoryAnchor, setGalleryMemoryAnchor] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const [view, setView] = useState<'feed' | 'gallery'>('feed');
  const [profileSheetUser, setProfileSheetUser] = useState<AppUser | null>(null);
  const [sharePost, setSharePost] = useState<CouplePost | null>(null);
  const [shareGoal, setShareGoal] = useState<MonthlyGoal | null>(null);
  const [isShareStudioOpen, setIsShareStudioOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);

  useEffect(() => {
    if (!feedViewerPhoto || !isFeedViewerOpen || memories.status !== 'ready') return;
    const exists = feedViewerPhoto.kind === 'memoria'
      ? memories.items.some((post) => postMediaItems(post).some((media) => media.id === feedViewerPhoto.id))
      : memories.monthlyGoals.some((goal) => goal.completion_photos.some((photo) => photo.id === feedViewerPhoto.id));
    if (!exists) closeFeedViewer();
  }, [closeFeedViewer, feedViewerPhoto, isFeedViewerOpen, memories.items, memories.monthlyGoals, memories.status]);

  const openPostShareStudio = (post: CouplePost) => {
    setShareGoal(null);
    setSharePost(post);
    setIsShareStudioOpen(true);
  };

  const openGoalShareStudio = (goal: MonthlyGoal) => {
    setSharePost(null);
    setShareGoal(goal);
    setIsShareStudioOpen(true);
  };

  const clearShareStudio = () => {
    setIsShareStudioOpen(false);
    setSharePost(null);
    setShareGoal(null);
  };

  useEffect(() => {
    if (requestedId && requestedId !== detailPostId) {
      setDetailPostId(requestedId);
      return;
    }
    if (requestedId && memories.status === 'ready' && requestedId === detailPostId) {
      const found = memories.items.some((post) => post.id === requestedId);
      setRequestedMemoryMissing(!found);
      if (found) {
        setFilter('all');
        if (requestedPhotoId) {
          const post = memories.items.find((item) => item.id === requestedId
            && postMediaItems(item).some((photo) => photo.id === requestedPhotoId));
          setView('feed');
          setSelectedPhotoId(null);
          if (post) setGalleryMemoryAnchor(`memory-post-${post.id}`);
        } else setSelectedPhotoId(`${requestedId}:primary`);
        const search = new URLSearchParams(location.search);
        search.delete('memory');
        navigate({ pathname: location.pathname, search: search.toString() }, { replace: true, state: null });
      }
    }
  }, [detailPostId, location.pathname, location.search, memories.items, memories.status, navigate, requestedId, requestedPhotoId]);

  const authors = useMemo(
    () => new Map([
      [user?.user_id, { name: user?.username ?? 'Você', photo: user?.photo_url }],
      [partner?.user_id, { name: partner?.username ?? 'Seu amor', photo: partner?.photo_url }]
    ]),
    [partner, user]
  );
  const visibleItems = useMemo(
    () => filter === 'favorites'
      ? memories.items.filter((post) => post.interactions?.some(
          (interaction) => interaction.user_id === userId && interaction.favorited
        ))
      : memories.items,
    [filter, memories.items, userId]
  );
  const visibleGoals = useMemo(() => filter === 'favorites'
    ? memories.monthlyGoals.filter((goal) => goal.interactions?.some((item) => item.user_id === userId && item.favorited))
    : memories.monthlyGoals, [filter, memories.monthlyGoals, userId]);
  const viewerPhotos = useMemo<GalleryPhoto[]>(() => [...visibleItems.flatMap((post) => {
    const mediaItems = postMediaItems(post);
    return mediaItems.map((media, index) => ({
      id: media.id,
      postId: post.id,
      imageUrl: media.url,
      alt: `${post.caption}${mediaItems.length > 1 ? ` — foto ${index + 1}` : ''}`,
      groupKey: '',
      groupLabel: '',
      caption: post.caption,
      contextLabel: null
    }));
  }), ...galleryPhotosForGoals(visibleGoals)], [visibleGoals, visibleItems]);
  const galleryPhotos = useMemo(() => [
    ...galleryPhotosForPosts(visibleItems),
    ...galleryPhotosForGoals(visibleGoals)
  ].sort((left, right) => right.groupKey.localeCompare(left.groupKey)), [visibleGoals, visibleItems]);
  const galleryGroups = useMemo(() => {
    const groups: Array<{ key: string; label: string; photos: GalleryPhoto[] }> = [];
    for (const photo of galleryPhotos) {
      const current = groups[groups.length - 1];
      if (current?.key === photo.groupKey) current.photos.push(photo);
      else groups.push({ key: photo.groupKey, label: photo.groupLabel, photos: [photo] });
    }
    return groups;
  }, [galleryPhotos]);
  const iosDevice = useMemo(isIOSDevice, []);
  const galleryViewerPhotos = useMemo<MemoryViewerPhoto[]>(() => {
    const metadata = new Map<string, { dateValue: string; kind: 'memoria' | 'conquista'; position: number }>();
    for (const post of visibleItems) postMediaItems(post).forEach((media, position) => {
      metadata.set(media.id, { dateValue: post.created_at, kind: 'memoria', position });
    });
    for (const goal of visibleGoals) goal.completion_photos.forEach((photo, position) => {
      metadata.set(photo.id, { dateValue: goal.completion_date ?? goal.completed_at ?? goal.created_at, kind: 'conquista', position });
    });
    return galleryPhotos.map((photo) => ({
      id: photo.id, imageUrl: photo.imageUrl, source: getCloudinaryImageUrl(photo.imageUrl, iosDevice ? 'feed-cell' : 'feed-feature'), alt: 'Foto da Galeria',
      ...metadata.get(photo.id)!,
    }));
  }, [galleryPhotos, iosDevice, visibleGoals, visibleItems]);

  const finishGalleryViewer = () => {
    galleryViewer.clear();
    const photoId = galleryMemoryIdRef.current;
    galleryMemoryIdRef.current = null;
    if (!photoId) return;
    // Resolve the persisted photo ID to its owning memory, including conquests.
    const post = memories.items.find((item) => postMediaItems(item).some((photo) => photo.id === photoId));
    const goal = memories.monthlyGoals.find((item) => item.completion_photos.some((photo) => photo.id === photoId));
    if (!post && !goal) return;
    setFilter('all');
    setView('feed');
    setGalleryMemoryAnchor(post ? `memory-post-${post.id}` : `memory-goal-${goal!.id}`);
  };

  useEffect(() => {
    if (view !== 'feed' || !galleryMemoryAnchor) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(galleryMemoryAnchor)?.scrollIntoView({ block: 'center', behavior: 'instant' });
      setGalleryMemoryAnchor(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [galleryMemoryAnchor, view]);

  const priorityGalleryIds = useMemo(
    () => new Set(galleryPhotos.slice(0, iosDevice ? 8 : 4).map((photo) => photo.id)),
    [galleryPhotos, iosDevice]
  );
  const activeViewerPhotos = viewerPhotos;
  const selectedPhotoIndex = activeViewerPhotos.findIndex((photo) => photo.id === selectedPhotoId);
  const selectedPhoto = selectedPhotoIndex >= 0 ? activeViewerPhotos[selectedPhotoIndex] : null;
  const previousViewerPhoto = selectedPhotoIndex > 0 ? activeViewerPhotos[selectedPhotoIndex - 1] : null;
  const nextViewerPhoto = selectedPhotoIndex >= 0 && selectedPhotoIndex < activeViewerPhotos.length - 1
    ? activeViewerPhotos[selectedPhotoIndex + 1]
    : null;
  const selected = memories.items.find((post) => post.id === selectedPhoto?.postId) ?? null;
  const selectedGoal = memories.monthlyGoals.find((item) => item.id === selectedPhoto?.goalId) ?? null;
  const editingGoal = memories.monthlyGoals.find((item) => item.id === editingGoalId) ?? null;
  const feedEntries = useMemo(() => [
    ...visibleItems.map((post) => ({ kind: 'post' as const, id: post.id, date: memoryDate(post).getTime(), post })),
    ...visibleGoals.map((goal) => ({ kind: 'goal' as const, id: goal.id, date: monthlyGoalDate(goal).getTime(), goal }))
  ].sort((left, right) => right.date - left.date), [visibleGoals, visibleItems]);

  useEffect(() => {
    if (view !== 'feed' || feedEntries.length === 0) return;
    const sourceForEntry = (entry: (typeof feedEntries)[number]) => {
      if (entry.kind === 'post') {
        if (!entry.post.display_aspect_ratio) return { url: entry.post.media_url, variant: 'feed' as const };
        const mediaItems = postMediaItems(entry.post);
        const firstItem = mediaItems[0];
        if (!firstItem) return null;
        const layout = entry.post.memory_layout ?? (mediaItems.length > 1 ? 'mosaic' : 'single');
        return {
          url: firstItem.url,
          variant: memoryFeedImageVariant(layout, mediaItems.length, 0, firstItem.zoom)
        };
      }

      const photos = entry.goal.completion_photos;
      const firstPhoto = photos[0];
      if (!firstPhoto) return null;
      const layout = photos.length === 1
        ? 'single'
        : photos.length === 2
          ? 'split'
          : photos.length === 3
            ? 'hero-pair'
            : photos.length === 4 ? 'grid' : 'mosaic';
      return {
        url: firstPhoto.media_url,
        variant: memoryFeedImageVariant(layout, photos.length, 0)
      };
    };
    const firstSource = sourceForEntry(feedEntries[0]);
    const nextSource = feedEntries[1] ? sourceForEntry(feedEntries[1]) : null;
    let cancelled = false;

    if (firstSource) {
      void preloadImage(getCloudinaryImageUrl(firstSource.url, firstSource.variant), 'high').then(() => {
        if (!cancelled && nextSource) void preloadImage(getCloudinaryImageUrl(nextSource.url, nextSource.variant), 'low');
      });
    }

    return () => {
      cancelled = true;
    };
  }, [feedEntries, view]);
  const filterControl = (
    <div className={`memories-filter${filter === 'favorites' ? ' is-favorites' : ''}`} role="group" aria-label="Filtrar memórias">
      <span className="memories-filter__indicator" aria-hidden="true" />
      <button type="button" className={filter === 'all' ? 'is-active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todas</button>
      <button type="button" className={filter === 'favorites' ? 'is-active' : ''} aria-pressed={filter === 'favorites'} onClick={() => setFilter('favorites')}>Favoritas</button>
    </div>
  );

  const saveConquestPhotos = async (goalId: string, photos: ConquestPhotoUpdate[]) => {
    const previous = memories.monthlyGoals.find((goal) => goal.id === goalId);
    const saved = await memories.updateMonthlyGoalPhotos(goalId, photos);
    setSelectedPhotoId((current) => {
      if (!current || !previous?.completion_photos.some((photo) => photo.id === current)) return current;
      return saved.completion_photos.some((photo) => photo.id === current)
        ? current
        : saved.completion_photos[0]?.id ?? null;
    });
    return saved;
  };

  return (
    <PageTransition>
      <div className="app-page memories-page">
        {requestedMemoryMissing ? <p role="status">Esta memória não está mais disponível neste espaço.</p> : null}
        <div className={`memories-view memories-view--${view}`}>
          {view === 'gallery' ? (
            <>
              <button className="gallery-back" type="button" onClick={() => { setSelectedPhotoId(null); setView('feed'); }}>
                <ArrowLeft size={17} aria-hidden="true" /> Memórias
              </button>
              <div className="gallery-heading-row">
                <PageHeader eyebrow="TODAS AS FOTOS" title="Galeria" />
                {filterControl}
              </div>
            </>
          ) : (
            <PageHeader
              eyebrow="SÓ PARA VOCÊS DOIS"
              title="Memórias"
              action={
                <Link className="button button--primary button--compact" to="/app/memories/new">
                  <Plus size={18} aria-hidden="true" /> <span>Nova</span>
                </Link>
              }
            />
          )}
          {view === 'feed' ? (
            <div className="memories-toolbar">
              {filterControl}
              <button className="open-gallery-button" type="button" onClick={() => { setSelectedPhotoId(null); setFilter('all'); setView('gallery'); }}>
                <Grid2X2 size={15} aria-hidden="true" /> Abrir galeria
              </button>
            </div>
          ) : null}

          <div className={`memories-filter-content memories-filter-content--${filter}`}>
            {memories.status === 'loading' ? (
              <ContentSkeleton variant="memories" label="Carregando suas memórias…" />
            ) : memories.status === 'error' ? (
              <ErrorState message={memories.error ?? undefined} onRetry={() => void memories.refresh()} />
            ) : memories.items.length === 0 && memories.monthlyGoals.length === 0 ? (
              <EmptyState
                icon={Images}
                title="Sua história começa aqui"
                description="A primeira foto de vocês vai transformar este espaço."
                action={<Link className="button button--primary" to="/app/memories/new"><Plus size={17} aria-hidden="true" /> Criar memória</Link>}
              />
            ) : visibleItems.length === 0 && visibleGoals.length === 0 ? (
              <EmptyState compact icon={Bookmark} title="Nenhuma favorita ainda" description="Toque no marcador de uma memória para encontrá-la aqui." />
            ) : view === 'gallery' ? (
              <div className="memory-gallery" aria-label="Galeria de fotos das memórias">
                {galleryGroups.map((group) => (
                  <section className="memory-gallery__group" key={group.key}>
                    <h2>{group.label}</h2>
                    <div className="memory-gallery__grid">
                      {group.photos.map((photo) => {
                        const thumbnailSource = getCloudinaryImageUrl(photo.imageUrl, 'thumbnail');
                        const isPriority = priorityGalleryIds.has(photo.id);
                        const isFirst = photo.id === galleryPhotos[0]?.id;
                        return (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={() => {
                              galleryMemoryIdRef.current = null;
                              galleryViewer.open({ photos: galleryViewerPhotos, photoId: photo.id });
                            }}
                            aria-label={`Abrir ${photo.alt}`}
                          >
                            <img
                              src={thumbnailSource}
                              alt=""
                              loading={isPriority ? 'eager' : 'lazy'}
                              fetchPriority={isFirst ? 'high' : isPriority ? 'auto' : 'low'}
                              decoding="async"
                              onLoad={(event) => void decodeImageElement(event.currentTarget, thumbnailSource)}
                            />
                            {photo.goalId ? <span className="memory-gallery__goal-marker" aria-hidden="true"><Trophy /></span> : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div className="memories-feed">
                {feedEntries.map((entry, index) => {
                  if (entry.kind === 'goal') return (
                    <div key={`goal-${entry.id}`} id={`memory-goal-${entry.id}`}><MonthlyGoalMemoryCard
                      key={`goal-${entry.id}`}
                      goal={entry.goal}
                      currentUserId={userId}
                      priority={index === 0}
                      onOpen={(photoIndex, source) => {
                        const photo = entry.goal.completion_photos[photoIndex];
                        if (photo) openFeedViewer({
                          id: photo.id, imageUrl: photo.media_url, source: source ?? getCloudinaryImageUrl(photo.media_url),
                          alt: entry.goal.chosen_option ?? 'Conquista do mês',
                          dateValue: entry.goal.completion_date ?? entry.goal.completed_at ?? entry.goal.created_at,
                          kind: 'conquista', position: photoIndex,
                        });
                      }}
                      onShare={() => openGoalShareStudio(entry.goal)}
                      onEditPhotos={() => setEditingGoalId(entry.goal.id)}
                      onInteraction={(liked, favorited) => void memories.setMonthlyGoalInteraction(entry.goal.id, liked, favorited)}
                      onDelete={() => memories.deleteMonthlyGoal(entry.goal.id)}
                    /></div>
                  );
                  const post = entry.post;
                  const author = authors.get(post.author_user_id) ?? { name: 'Seu amor', photo: null };
                  const authorProfile = post.author_user_id === user?.user_id
                    ? user
                    : post.author_user_id === partner?.user_id ? partner : null;
                  return (
                    <div key={post.id} id={`memory-post-${post.id}`}><MemoryCard
                      key={post.id}
                      post={post}
                      authorName={author.name}
                      authorPhoto={author.photo}
                      currentUserId={userId}
                      priority={index === 0}
                      requesterName={authors.get(post.delete_request?.requested_by)?.name ?? 'Seu amor'}
                      onOpen={(photoIndex, source) => {
                        const media = postMediaItems(post)[photoIndex];
                        if (media) openFeedViewer({
                          id: media.id, imageUrl: media.url, source: source ?? getCloudinaryImageUrl(media.url),
                          alt: `${post.caption} — foto ${photoIndex + 1}`,
                          dateValue: post.created_at, kind: 'memoria', position: photoIndex,
                        });
                      }}
                      onShare={() => openPostShareStudio(post)}
                      onInteraction={(postId, liked, favorited) => void memories.setInteraction(postId, liked, favorited)}
                      onRequestDeletion={() => memories.requestDeletion(post.id)}
                      onRespondDeletion={(decision) => memories.respondToDeletion(post.delete_request!.id, decision)}
                      onOpenAuthor={authorProfile ? () => setProfileSheetUser(authorProfile) : undefined}
                    /></div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {memories.status === 'ready' ? (
          <button className="refresh-button" type="button" onClick={() => void memories.refresh()} disabled={memories.isRefreshing} aria-busy={memories.isRefreshing}>
            <RefreshCw className={memories.isRefreshing ? 'spin' : ''} size={16} aria-hidden="true" />
            {memories.isRefreshing ? 'Atualizando…' : 'Atualizar memórias'}
          </button>
        ) : null}

        <GalleryPhotoViewer
          selection={galleryViewer.photo}
          isOpen={galleryViewer.isOpen}
          onClose={galleryViewer.close}
          onExitComplete={finishGalleryViewer}
          onGoToMemory={(photoId) => {
            galleryMemoryIdRef.current = photoId;
            galleryViewer.close();
          }}
        />
        <MemoryPhotoViewer
          photo={feedViewerPhoto}
          isOpen={isFeedViewerOpen}
          onClose={closeFeedViewer}
          onExitComplete={clearFeedViewer}
        />
        <PhotoViewer
          isOpen={!sharePost && !shareGoal && !editingGoal && Boolean(selected || selectedGoal)}
          imageKey={selectedPhoto?.id ?? ''}
          imageUrl={selectedPhoto?.imageUrl ?? ''}
          alt={selectedPhoto?.alt ?? 'Memória do casal'}
          caption={selectedPhoto?.caption}
          contextLabel={selectedPhoto?.contextLabel}
          previousImageUrl={previousViewerPhoto?.imageUrl}
          nextImageUrl={nextViewerPhoto?.imageUrl}
          previousImageKey={previousViewerPhoto?.id}
          nextImageKey={nextViewerPhoto?.id}
          previousCaption={previousViewerPhoto?.caption ?? null}
          nextCaption={nextViewerPhoto?.caption ?? null}
          previousContextLabel={previousViewerPhoto?.contextLabel ?? null}
          nextContextLabel={nextViewerPhoto?.contextLabel ?? null}
          onPrevious={selectedPhotoIndex > 0 ? () => setSelectedPhotoId(activeViewerPhotos[selectedPhotoIndex - 1].id) : undefined}
          onNext={selectedPhotoIndex >= 0 && selectedPhotoIndex < activeViewerPhotos.length - 1
            ? () => setSelectedPhotoId(activeViewerPhotos[selectedPhotoIndex + 1].id)
            : undefined}
          onClose={() => setSelectedPhotoId(null)}
          actions={selected ? (
            <MemoryViewerActions
              key={selected.id}
              post={selected}
              imageUrl={selectedPhoto?.imageUrl ?? selected.media_url}
              currentUserId={userId}
              requesterName={authors.get(selected.delete_request?.requested_by)?.name ?? 'Seu amor'}
              onShare={() => openPostShareStudio(selected)}
              onInteraction={(liked, favorited) => void memories.setInteraction(selected.id, liked, favorited)}
              onRequest={() => memories.requestDeletion(selected.id)}
              onRespond={(decision) => memories.respondToDeletion(selected.delete_request!.id, decision)}
            />
          ) : selectedGoal ? <MonthlyGoalViewerActions key={selectedGoal.id} goal={selectedGoal} imageUrl={selectedPhoto?.imageUrl ?? selectedGoal.completion_photos[0]?.media_url ?? ''} currentUserId={userId} onShare={() => openGoalShareStudio(selectedGoal)} onInteraction={(liked, favorited) => void memories.setMonthlyGoalInteraction(selectedGoal.id, liked, favorited)} onDelete={async () => { await memories.deleteMonthlyGoal(selectedGoal.id); setSelectedPhotoId(null); }} /> : null}
        />
        <ConquestPhotoEditor
          goal={editingGoal}
          currentUserId={userId}
          isOpen={Boolean(editingGoal)}
          onClose={() => setEditingGoalId(null)}
          onSave={saveConquestPhotos}
        />
        {sharePost || shareGoal ? (
          <MemoryShareBoundary resetKey={(sharePost ?? shareGoal)!.id} onFailure={clearShareStudio}>
            <Suspense fallback={null}>
              <MemoryShareStudio
                isOpen={isShareStudioOpen}
                post={sharePost}
                goal={shareGoal}
                authorName={sharePost ? authors.get(sharePost.author_user_id)?.name ?? 'Seu amor' : undefined}
                authorPhoto={sharePost ? authors.get(sharePost.author_user_id)?.photo : undefined}
                currentUserId={userId}
                onClose={() => setIsShareStudioOpen(false)}
                onExitComplete={clearShareStudio}
              />
            </Suspense>
          </MemoryShareBoundary>
        ) : null}
        <PartnerProfileSheet
          user={profileSheetUser}
          isOwnProfile={profileSheetUser?.user_id === user?.user_id}
          isOpen={Boolean(profileSheetUser)}
          onClose={() => setProfileSheetUser(null)}
        />
      </div>
    </PageTransition>
  );
}
