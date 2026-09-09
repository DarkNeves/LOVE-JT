import { ArrowLeft, Bookmark, Download, Grid2X2, Heart, ImageOff, Images, MoreHorizontal, Plus, RefreshCw, Trash2, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { BottomSheet } from '../../components/common/BottomSheet';
import { ContentSkeleton } from '../../components/common/ContentSkeleton';
import { EmptyState, ErrorState } from '../../components/common/PageStatus';
import { PageHeader } from '../../components/common/PageHeader';
import { PhotoViewer } from '../../components/modals/PhotoViewer';
import { PageTransition, TapCard } from '../../components/motion/LoveMotion';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { AppUser, CouplePost, MonthlyGoal } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { postMediaItems } from '../../utils/memoryDisplay';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { PartnerProfileSheet } from '../profile/PartnerProfileSheet';
import { useMemories } from './useMemories';
import { MemoryMediaLayout } from './MemoryMediaLayout';

interface GalleryPhoto {
  id: string;
  postId?: string;
  goalId?: string;
  imageUrl: string;
  alt: string;
  groupKey: string;
  groupLabel: string;
  contextLabel?: string;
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
        groupLabel
      }));
    });
}

function MemoryCard({ post, authorName, authorPhoto, currentUserId, requesterName, onOpen, onInteraction, onRequestDeletion, onRespondDeletion, onOpenAuthor }: {
  post: CouplePost;
  authorName: string;
  authorPhoto?: string | null;
  currentUserId?: string | null;
  requesterName: string;
  onOpen: (photoIndex: number) => void;
  onInteraction: (postId: string, liked: boolean, favorited: boolean) => void;
  onRequestDeletion: () => Promise<void>;
  onRespondDeletion: (decision: 'approve' | 'reject') => Promise<void>;
  onOpenAuthor?: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deletionOpen, setDeletionOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const createdAt = new Date(post.created_at);
  const formattedDate = post.moment_date
    ? formatDateOnly(post.moment_date, { day: 'numeric', month: 'short', year: 'numeric' })
    : Number.isNaN(createdAt.getTime())
      ? ''
      : createdAt.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
  const interaction = post.interactions?.find((item) => item.user_id === currentUserId);
  const isLiked = interaction?.liked ?? false;
  const isFavorited = interaction?.favorited ?? false;
  const likeCount = post.interactions?.filter((item) => item.liked).length ?? 0;
  const mediaItems = postMediaItems(post);
  return (
    <TapCard className="memory-card">
      <article>
        <header className="memory-card__header">
          <button className="memory-card__author" type="button" onClick={onOpenAuthor} disabled={!onOpenAuthor}>
            <Avatar src={authorPhoto} name={authorName} size="sm" />
          </button>
          <button className="memory-card__author-copy" type="button" onClick={onOpenAuthor} disabled={!onOpenAuthor}>
            <strong>{authorName}</strong>
            <span>Compartilhado com seu amor</span>
          </button>
          <time dateTime={post.moment_date ?? post.created_at}>{formattedDate}</time>
        </header>
        {post.display_aspect_ratio ? (
          <div className="memory-card__photo">
            <MemoryMediaLayout
              items={mediaItems}
              layout={post.memory_layout ?? (mediaItems.length > 1 ? 'mosaic' : 'single')}
              aspectRatio={post.display_aspect_ratio}
              alt={post.caption}
              onSelect={(_, index) => onOpen(index)}
            />
          </div>
        ) : (
          <button
            className="memory-card__photo is-legacy-aspect"
            type="button"
            onClick={() => onOpen(0)}
            aria-label={`Abrir memória: ${post.caption}`}
          >
            {!imageFailed ? (
              <>
                {!imageReady ? <span className="memory-card__photo-skeleton skeleton-panel" aria-hidden="true" /> : null}
                <img
                  className={imageReady ? 'is-ready' : ''}
                  src={getCloudinaryImageUrl(post.media_url)}
                  alt={post.caption}
                  loading="lazy"
                  onLoad={(event) => {
                    const image = event.currentTarget;
                    const reveal = () => setImageReady(true);
                    if (typeof image.decode === 'function') void image.decode().catch(() => undefined).then(reveal);
                    else reveal();
                  }}
                  onError={() => setImageFailed(true)}
                />
              </>
            ) : <span className="memory-card__photo-error"><ImageOff size={28} /> Foto indisponível</span>}
          </button>
        )}
        <div className="memory-card__footer">
          <p className="memory-card__caption">{post.caption}</p>
          <div className="memory-card__interactions">
            <div className="memory-card__actions-left">
              <span className="memory-card__like">
                <button
                  type="button"
                  className={isLiked ? 'is-active' : ''}
                  aria-label={isLiked ? 'Remover curtida' : 'Curtir memória'}
                  aria-pressed={isLiked}
                  onClick={() => onInteraction(post.id, !isLiked, isFavorited)}
                >
                  <Heart size={20} fill={isLiked ? 'currentColor' : 'none'} />
                </button>
                <span aria-label={`${likeCount} curtida${likeCount === 1 ? '' : 's'}`}>{likeCount}</span>
              </span>
              <button
                type="button"
                className={isFavorited ? 'is-active' : ''}
                aria-label={isFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                aria-pressed={isFavorited}
                onClick={() => onInteraction(post.id, isLiked, !isFavorited)}
              >
                <Bookmark size={20} fill={isFavorited ? 'currentColor' : 'none'} />
              </button>
            </div>
            <div className="memory-card__menu">
              <button type="button" aria-label="Mais opções" aria-expanded={menuOpen} onClick={() => { setDownloadError(null); setMenuOpen(true); }}>
                <MoreHorizontal size={21} />
              </button>
            </div>
          </div>
          {deletionOpen || post.delete_request?.status === 'pending' ? (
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
        </div>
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
                void downloadMemoryImage(post, post.media_url).then(() => setMenuOpen(false)).catch(() => {
                  setDownloadError('Não foi possível baixar a imagem. Tente novamente.');
                }).finally(() => setIsDownloading(false));
              }}
            >
              <span><Download size={19} /></span><div><strong>{isDownloading ? 'Baixando…' : 'Baixar'}</strong><small>Imagem em boa qualidade</small></div>
            </button>
            <button className="is-destructive" type="button" onClick={() => { setMenuOpen(false); setDeletionOpen(true); }}>
              <span><Trash2 size={19} /></span><div><strong>Apagar</strong><small>Solicita a aprovação do seu amor</small></div>
            </button>
          </div>
          {downloadError ? <p className="memory-options-sheet__error" role="alert">{downloadError}</p> : null}
        </BottomSheet>
      </article>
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

const extensionByMime: Record<string, string> = {
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

function downloadExtension(url: string, mime: string) {
  const fromMime = extensionByMime[mime.toLowerCase()];
  if (fromMime) return fromMime;
  try {
    const match = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (match) return match[1].toLowerCase();
  } catch {
    // The fetch below will surface an invalid URL to the user.
  }
  return 'jpg';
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
      contextLabel: 'Conquista do mês'
    }));
  });
}

function MonthlyGoalMemoryCard({ goal, currentUserId, onOpen, onInteraction, onDelete }: {
  goal: MonthlyGoal;
  currentUserId?: string | null;
  onOpen: (index: number) => void;
  onInteraction: (liked: boolean, favorited: boolean) => void;
  onDelete: () => Promise<void>;
}) {
  const date = goal.completion_date ? formatDateOnly(goal.completion_date, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const interaction = goal.interactions?.find((item) => item.user_id === currentUserId);
  const isLiked = interaction?.liked ?? false;
  const isFavorited = interaction?.favorited ?? false;
  const likeCount = goal.interactions?.filter((item) => item.liked).length ?? 0;
  const goalMonth = new Date(`${goal.goal_month}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' });
  const mediaItems = goal.completion_photos.map((photo) => ({ id: photo.id, url: photo.media_url, publicId: photo.cloudinary_public_id, order: photo.display_order, x: 50, y: 50, zoom: 1 }));
  const collageLayout = mediaItems.length === 2 ? 'split' : mediaItems.length === 3 ? 'hero-pair' : mediaItems.length === 4 ? 'grid' : 'mosaic';

  const download = async () => {
    const photo = goal.completion_photos[0];
    if (!photo) return;
    setIsWorking(true);
    setMenuError(null);
    try {
      await downloadImage(photo.media_url, goal.completion_date ?? goal.completed_at ?? goal.created_at, 'conquista');
      setMenuOpen(false);
    } catch {
      setMenuError('Não foi possível baixar a imagem. Tente novamente.');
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
      <article>
        <header className="monthly-goal-memory__header">
          <span><Trophy /></span>
          <strong>Conquista do mês</strong>
          <time dateTime={goal.completion_date ?? goal.completed_at ?? undefined}>{date}</time>
        </header>
        {mediaItems.length === 1 ? <button className="monthly-goal-memory__single" type="button" onClick={() => onOpen(0)} aria-label="Abrir foto da conquista"><img src={getCloudinaryImageUrl(mediaItems[0].url)} alt={goal.chosen_option ?? 'Conquista do mês'} loading="lazy" decoding="async" /></button> : <div className="monthly-goal-memory__collage"><MemoryMediaLayout items={mediaItems} layout={collageLayout} aspectRatio="4:3" alt={goal.chosen_option ?? 'Conquista do mês'} onSelect={(_, index) => onOpen(index)} /></div>}
        <div className="memory-card__footer monthly-goal-memory__footer">
          <p className="monthly-goal-memory__context"><strong>{goal.chosen_option ?? 'Conquista do mês'}</strong><span>· {goalMonth}</span></p>
          <div className="memory-card__interactions">
            <div className="memory-card__actions-left">
              <span className="memory-card__like"><button type="button" className={isLiked ? 'is-active' : ''} aria-label={isLiked ? 'Remover curtida' : 'Curtir conquista'} aria-pressed={isLiked} onClick={() => onInteraction(!isLiked, isFavorited)}><Heart size={20} fill={isLiked ? 'currentColor' : 'none'} /></button><span>{likeCount}</span></span>
              <button type="button" className={isFavorited ? 'is-active' : ''} aria-label={isFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} aria-pressed={isFavorited} onClick={() => onInteraction(isLiked, !isFavorited)}><Bookmark size={20} fill={isFavorited ? 'currentColor' : 'none'} /></button>
            </div>
            <button type="button" aria-label="Mais opções" aria-expanded={menuOpen} onClick={() => { setMenuError(null); setConfirmingDelete(false); setMenuOpen(true); }}><MoreHorizontal size={21} /></button>
          </div>
          {goal.completion_caption ? <p className="memory-card__caption">{goal.completion_caption}</p> : null}
        </div>
        <BottomSheet isOpen={menuOpen} onClose={() => !isWorking && setMenuOpen(false)} ariaLabel="Opções da conquista" className="memory-options-sheet">
          <span className="memory-options-sheet__handle" aria-hidden="true" />
          <header><span className="eyebrow">CONQUISTA DO MÊS</span><h2>{confirmingDelete ? 'Excluir conquista?' : 'Opções'}</h2></header>
          {confirmingDelete ? <div className="memory-delete-decision"><p>A meta e suas fotos serão removidas definitivamente.</p>{goal.spun_by !== currentUserId ? <span role="alert">Somente quem girou esta roleta pode excluir a meta.</span> : null}{menuError ? <span role="alert">{menuError}</span> : null}<div><button type="button" disabled={isWorking} onClick={() => setConfirmingDelete(false)}>Cancelar</button><button className="is-destructive" type="button" disabled={isWorking || goal.spun_by !== currentUserId} onClick={() => void remove()}>Excluir</button></div></div> : <div className="memory-options-sheet__actions"><button type="button" disabled={isWorking} onClick={() => void download()}><span><Download size={19} /></span><div><strong>{isWorking ? 'Baixando…' : 'Baixar'}</strong><small>Foto principal em boa qualidade</small></div></button><button className="is-destructive" type="button" onClick={() => setConfirmingDelete(true)}><span><Trash2 size={19} /></span><div><strong>Apagar</strong><small>Respeita quem girou a roleta</small></div></button></div>}
          {!confirmingDelete && menuError ? <p className="memory-options-sheet__error" role="alert">{menuError}</p> : null}
        </BottomSheet>
      </article>
    </TapCard>
  );
}

async function downloadImage(imageUrl: string, dateValue: string, kind: 'memoria' | 'conquista' = 'memoria') {
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error('download-failed');
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const created = new Date(dateValue);
  const date = Number.isNaN(created.getTime()) ? 'foto' : created.toISOString().slice(0, 10);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = `${kind}-love-jt-${date}.${downloadExtension(imageUrl, blob.type)}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

async function downloadMemoryImage(post: CouplePost, imageUrl: string) {
  return downloadImage(imageUrl, post.created_at);
}

function MemoryViewerActions({ post, imageUrl, currentUserId, requesterName, onInteraction, onRequest, onRespond }: {
  post: CouplePost;
  imageUrl: string;
  currentUserId?: string | null;
  requesterName: string;
  onInteraction: (liked: boolean, favorited: boolean) => void;
  onRequest: () => Promise<void>;
  onRespond: (decision: 'approve' | 'reject') => Promise<void>;
}) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [deletionOpen, setDeletionOpen] = useState(false);
  const interaction = post.interactions?.find((item) => item.user_id === currentUserId);
  const liked = interaction?.liked ?? false;
  const favorited = interaction?.favorited ?? false;

  const downloadOriginal = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadMemoryImage(post, imageUrl);
    } catch {
      setDownloadError('Não foi possível baixar a imagem. Tente novamente.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="memory-viewer-actions monthly-goal-viewer-actions">
      <div>
        <button type="button" className={liked ? 'is-active' : ''} aria-pressed={liked} onClick={() => onInteraction(!liked, favorited)}><Heart size={16} fill={liked ? 'currentColor' : 'none'} /> Curtir</button>
        <button type="button" className={favorited ? 'is-active' : ''} aria-pressed={favorited} onClick={() => onInteraction(liked, !favorited)}><Bookmark size={16} fill={favorited ? 'currentColor' : 'none'} /> Favoritar</button>
        <button type="button" disabled={isDownloading} onClick={() => void downloadOriginal()}><Download size={16} /> {isDownloading ? 'Baixando…' : 'Baixar'}</button>
        <button type="button" className="is-destructive" onClick={() => setDeletionOpen(true)}><Trash2 size={16} /> Apagar</button>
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

function MonthlyGoalViewerActions({ goal, imageUrl, currentUserId, onInteraction, onDelete }: {
  goal: MonthlyGoal;
  imageUrl: string;
  currentUserId?: string | null;
  onInteraction: (liked: boolean, favorited: boolean) => void;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const interaction = goal.interactions?.find((item) => item.user_id === currentUserId);
  const liked = interaction?.liked ?? false;
  const favorited = interaction?.favorited ?? false;

  const download = async () => {
    setIsWorking(true);
    setError(null);
    try {
      await downloadImage(imageUrl, goal.completion_date ?? goal.completed_at ?? goal.created_at, 'conquista');
    } catch {
      setError('Não foi possível baixar a imagem. Tente novamente.');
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
        <button type="button" className={liked ? 'is-active' : ''} onClick={() => onInteraction(!liked, favorited)}><Heart size={16} fill={liked ? 'currentColor' : 'none'} /> Curtir</button>
        <button type="button" className={favorited ? 'is-active' : ''} onClick={() => onInteraction(liked, !favorited)}><Bookmark size={16} fill={favorited ? 'currentColor' : 'none'} /> Favoritar</button>
        <button type="button" disabled={isWorking} onClick={() => void download()}><Download size={16} /> Baixar</button>
        <button type="button" className="is-destructive" disabled={isWorking} onClick={() => { setError(null); setConfirming(true); }}><Trash2 size={16} /> Apagar</button>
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
  const memories = useMemories();
  const requestedId = (location.state as { photoId?: string } | null)?.photoId;
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const [view, setView] = useState<'feed' | 'gallery'>('feed');
  const [profileSheetUser, setProfileSheetUser] = useState<AppUser | null>(null);

  useEffect(() => {
    if (requestedId && memories.items.length) {
      setSelectedPhotoId(memories.items.some((post) => post.id === requestedId) ? `${requestedId}:primary` : null);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, memories.items, navigate, requestedId]);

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
      groupLabel: ''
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
  const activeViewerPhotos = view === 'gallery' ? galleryPhotos : viewerPhotos;
  const selectedPhotoIndex = activeViewerPhotos.findIndex((photo) => photo.id === selectedPhotoId);
  const selectedPhoto = selectedPhotoIndex >= 0 ? activeViewerPhotos[selectedPhotoIndex] : null;
  const selected = memories.items.find((post) => post.id === selectedPhoto?.postId) ?? null;
  const selectedGoal = memories.monthlyGoals.find((item) => item.id === selectedPhoto?.goalId) ?? null;
  const feedEntries = useMemo(() => [
    ...visibleItems.map((post) => ({ kind: 'post' as const, id: post.id, date: memoryDate(post).getTime(), post })),
    ...visibleGoals.map((goal) => ({ kind: 'goal' as const, id: goal.id, date: monthlyGoalDate(goal).getTime(), goal }))
  ].sort((left, right) => right.date - left.date), [visibleGoals, visibleItems]);
  const filterControl = (
    <div className={`memories-filter${filter === 'favorites' ? ' is-favorites' : ''}`} role="group" aria-label="Filtrar memórias">
      <span className="memories-filter__indicator" aria-hidden="true" />
      <button type="button" className={filter === 'all' ? 'is-active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todas</button>
      <button type="button" className={filter === 'favorites' ? 'is-active' : ''} aria-pressed={filter === 'favorites'} onClick={() => setFilter('favorites')}>Favoritas</button>
    </div>
  );

  return (
    <PageTransition>
      <div className="app-page memories-page">
        <div className={`memories-view memories-view--${view}`}>
          {view === 'gallery' ? (
            <>
              <button className="gallery-back" type="button" onClick={() => { setSelectedPhotoId(null); setView('feed'); }}>
                <ArrowLeft size={17} /> Memórias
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
                  <Plus size={18} /> <span>Nova</span>
                </Link>
              }
            />
          )}
          {view === 'feed' ? (
            <div className="memories-toolbar">
              {filterControl}
              <button className="open-gallery-button" type="button" onClick={() => { setSelectedPhotoId(null); setFilter('all'); setView('gallery'); }}>
                <Grid2X2 size={15} /> Abrir galeria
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
                action={<Link className="button button--primary" to="/app/memories/new"><Plus size={17} /> Criar memória</Link>}
              />
            ) : visibleItems.length === 0 && visibleGoals.length === 0 ? (
              <EmptyState compact icon={Bookmark} title="Nenhuma favorita ainda" description="Toque no marcador de uma memória para encontrá-la aqui." />
            ) : view === 'gallery' ? (
              <div className="memory-gallery" aria-label="Galeria de fotos das memórias">
                {galleryGroups.map((group) => (
                  <section className="memory-gallery__group" key={group.key}>
                    <h2>{group.label}</h2>
                    <div className="memory-gallery__grid">
                      {group.photos.map((photo) => (
                        <button key={photo.id} type="button" onClick={() => setSelectedPhotoId(photo.id)} aria-label={`Abrir ${photo.alt}`}>
                          <img src={getCloudinaryImageUrl(photo.imageUrl, 'thumbnail')} alt="" loading="lazy" decoding="async" />
                          {photo.goalId ? <span className="memory-gallery__goal-marker" aria-hidden="true"><Trophy /></span> : null}
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div className="memories-feed">
                {feedEntries.map((entry) => {
                  if (entry.kind === 'goal') return <MonthlyGoalMemoryCard key={`goal-${entry.id}`} goal={entry.goal} currentUserId={userId} onOpen={(index) => setSelectedPhotoId(entry.goal.completion_photos[index]?.id ?? null)} onInteraction={(liked, favorited) => void memories.setMonthlyGoalInteraction(entry.goal.id, liked, favorited)} onDelete={() => memories.deleteMonthlyGoal(entry.goal.id)} />;
                  const post = entry.post;
                  const author = authors.get(post.author_user_id) ?? { name: 'Seu amor', photo: null };
                  const authorProfile = post.author_user_id === user?.user_id
                    ? user
                    : post.author_user_id === partner?.user_id ? partner : null;
                  return (
                    <MemoryCard
                      key={post.id}
                      post={post}
                      authorName={author.name}
                      authorPhoto={author.photo}
                      currentUserId={userId}
                      requesterName={authors.get(post.delete_request?.requested_by)?.name ?? 'Seu amor'}
                      onOpen={(photoIndex) => setSelectedPhotoId(postMediaItems(post)[photoIndex]?.id ?? `${post.id}:primary`)}
                      onInteraction={(postId, liked, favorited) => void memories.setInteraction(postId, liked, favorited)}
                      onRequestDeletion={() => memories.requestDeletion(post.id)}
                      onRespondDeletion={(decision) => memories.respondToDeletion(post.delete_request!.id, decision)}
                      onOpenAuthor={authorProfile ? () => setProfileSheetUser(authorProfile) : undefined}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {memories.status === 'ready' ? (
          <button className="refresh-button" type="button" onClick={() => void memories.refresh()} disabled={memories.isRefreshing}>
            <RefreshCw className={memories.isRefreshing ? 'spin' : ''} size={16} />
            {memories.isRefreshing ? 'Atualizando…' : 'Atualizar memórias'}
          </button>
        ) : null}

        <PhotoViewer
          isOpen={Boolean(selected || selectedGoal)}
          imageKey={selectedPhoto?.id ?? ''}
          imageUrl={selectedPhoto?.imageUrl ?? ''}
          alt={selectedPhoto?.alt ?? 'Memória do casal'}
          caption={selected?.caption ?? selectedGoal?.completion_caption ?? selectedGoal?.chosen_option}
          contextLabel={selectedPhoto?.contextLabel}
          previousImageUrl={activeViewerPhotos[selectedPhotoIndex - 1]?.imageUrl}
          nextImageUrl={activeViewerPhotos[selectedPhotoIndex + 1]?.imageUrl}
          previousImageKey={activeViewerPhotos[selectedPhotoIndex - 1]?.id}
          nextImageKey={activeViewerPhotos[selectedPhotoIndex + 1]?.id}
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
              onInteraction={(liked, favorited) => void memories.setInteraction(selected.id, liked, favorited)}
              onRequest={() => memories.requestDeletion(selected.id)}
              onRespond={(decision) => memories.respondToDeletion(selected.delete_request!.id, decision)}
            />
          ) : selectedGoal ? <MonthlyGoalViewerActions key={selectedGoal.id} goal={selectedGoal} imageUrl={selectedPhoto?.imageUrl ?? selectedGoal.completion_photos[0]?.media_url ?? ''} currentUserId={userId} onInteraction={(liked, favorited) => void memories.setMonthlyGoalInteraction(selectedGoal.id, liked, favorited)} onDelete={async () => { await memories.deleteMonthlyGoal(selectedGoal.id); setSelectedPhotoId(null); }} /> : null}
        />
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
