import { Bookmark, Heart, MoreHorizontal, Send, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';

import { decodeImageElement } from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { MonthlyGoal } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { ProfileFeedPinchZoom } from '../profile/ProfileFeedPinchZoom';
import { MemoryExportBrand } from './MemoryCardVisual';
import { MemoryMediaLayout } from './MemoryMediaLayout';

export function MonthlyGoalCardVisual({
  goal,
  currentUserId,
  staticVisual = false,
  exportBranding = false,
  mediaHeightPercent = 100,
  priority = false,
  moreExpanded = false,
  interactiveMode = 'default',
  onOpen,
  onInteraction,
  onShare,
  onMore
}: {
  goal: MonthlyGoal;
  currentUserId?: string | null;
  staticVisual?: boolean;
  exportBranding?: boolean;
  mediaHeightPercent?: number;
  priority?: boolean;
  moreExpanded?: boolean;
  interactiveMode?: 'default' | 'memories-feed';
  onOpen?: (index: number, source?: string) => void;
  onInteraction?: (liked: boolean, favorited: boolean) => void;
  onShare?: () => void;
  onMore?: () => void;
}) {
  const date = goal.completion_date
    ? formatDateOnly(goal.completion_date, { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  const interaction = goal.interactions?.find((item) => item.user_id === currentUserId);
  const isLiked = interaction?.liked ?? false;
  const isFavorited = interaction?.favorited ?? false;
  const likeCount = goal.interactions?.filter((item) => item.liked).length ?? 0;
  const [singlePhotoAspect, setSinglePhotoAspect] = useState(4 / 3);
  const goalMonth = new Date(`${goal.goal_month}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' });
  const mediaItems = useMemo(() => goal.completion_photos.map((photo) => ({
    id: photo.id,
    url: photo.media_url,
    publicId: photo.cloudinary_public_id,
    order: photo.display_order,
    x: 50,
    y: 50,
    zoom: 1
  })), [goal.completion_photos]);
  const collageLayout = mediaItems.length === 2
    ? 'split'
    : mediaItems.length === 3
      ? 'hero-pair'
      : mediaItems.length === 4 ? 'grid' : 'mosaic';
  const passiveProps = staticVisual ? { tabIndex: -1 } : {};
  const singlePhotoSource = mediaItems[0] ? getCloudinaryImageUrl(mediaItems[0].url) : '';
  const singlePhotoContent = mediaItems.length === 1 ? (
    <img
      src={singlePhotoSource}
      data-export-src={getCloudinaryImageUrl(mediaItems[0].url, 'viewer')}
      crossOrigin={staticVisual ? 'anonymous' : undefined}
      alt={goal.chosen_option ?? 'Conquista do mês'}
      loading={staticVisual || priority ? 'eager' : 'lazy'}
      fetchPriority={staticVisual || priority ? 'high' : 'low'}
      decoding="async"
      onLoad={(event) => {
        const image = event.currentTarget;
        if (staticVisual && image.naturalWidth && image.naturalHeight) {
          setSinglePhotoAspect(Math.max(image.naturalWidth / image.naturalHeight, 520 / 620));
        }
        void decodeImageElement(image, singlePhotoSource);
      }}
    />
  ) : null;

  return (
    <article>
      <header className="monthly-goal-memory__header">
        <span><Trophy /></span>
        <strong>Conquista do mês</strong>
        <time dateTime={goal.completion_date ?? goal.completed_at ?? undefined}>{date}</time>
      </header>
      {mediaItems.length === 1 ? (
        interactiveMode === 'memories-feed' && !staticVisual ? (
          <ProfileFeedPinchZoom
            mediaKey={`${goal.id}:${mediaItems[0].id}:${singlePhotoSource}`}
            className="monthly-goal-memory__single"
            onOpen={onOpen ? (source) => onOpen(0, source ?? singlePhotoSource) : undefined}
            ariaLabel="Abrir foto da conquista"
          >{singlePhotoContent}</ProfileFeedPinchZoom>
        ) : (
          <button
            className={`monthly-goal-memory__single${staticVisual ? ' has-share-media-height' : ''}`}
            type="button"
            onClick={() => onOpen?.(0)}
            aria-label="Abrir foto da conquista"
            tabIndex={staticVisual ? -1 : undefined}
            style={staticVisual ? { aspectRatio: singlePhotoAspect / (mediaHeightPercent / 100) } : undefined}
          >
            {singlePhotoContent}
          </button>
        )
      ) : (
        <div className="monthly-goal-memory__collage">
          <MemoryMediaLayout
            items={mediaItems}
            layout={collageLayout}
            aspectRatio="4:3"
            alt={goal.chosen_option ?? 'Conquista do mês'}
            staticVisual={staticVisual}
            priority={priority}
            mediaHeightPercent={mediaHeightPercent}
            interactiveMode={interactiveMode}
            onSelect={staticVisual ? undefined : (_, index, source) => onOpen?.(index, source)}
          />
        </div>
      )}
      <div className="memory-card__footer monthly-goal-memory__footer">
        <p className="monthly-goal-memory__context">
          <strong>{goal.chosen_option ?? 'Conquista do mês'}</strong><span>· {goalMonth}</span>
        </p>
        <div className="memory-card__interactions">
          <div className="memory-card__actions-left">
            <span className="memory-card__like">
              <button
                type="button"
                className={isLiked ? 'is-active' : ''}
                aria-label={isLiked ? 'Remover curtida' : 'Curtir conquista'}
                aria-pressed={isLiked}
                onClick={() => onInteraction?.(!isLiked, isFavorited)}
                {...passiveProps}
              >
                <Heart size={20} fill={isLiked ? 'currentColor' : 'none'} />
              </button>
              <span>{likeCount}</span>
            </span>
            <button
              type="button"
              className={isFavorited ? 'is-active' : ''}
              aria-label={isFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
              aria-pressed={isFavorited}
              onClick={() => onInteraction?.(isLiked, !isFavorited)}
              {...passiveProps}
            >
              <Bookmark size={20} fill={isFavorited ? 'currentColor' : 'none'} />
            </button>
            <button type="button" aria-label="Criar arte para compartilhar" onClick={onShare} {...passiveProps}>
              <Send size={20} strokeWidth={1.9} />
            </button>
          </div>
          {staticVisual ? (exportBranding ? <MemoryExportBrand /> : null) : (
            <div className="memory-card__menu">
              <button type="button" aria-label="Mais opções" aria-expanded={moreExpanded} onClick={onMore}>
                <MoreHorizontal size={21} />
              </button>
            </div>
          )}
        </div>
        {goal.completion_caption ? <p className="memory-card__caption">{goal.completion_caption}</p> : null}
      </div>
    </article>
  );
}
