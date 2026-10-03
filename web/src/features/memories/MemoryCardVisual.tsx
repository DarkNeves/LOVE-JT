import { Bookmark, Heart, ImageOff, MoreHorizontal, Send } from 'lucide-react';
import { type CSSProperties, type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Avatar } from '../../components/common/Avatar';
import {
  decodeImageElement,
  imageElementMatchesSource,
  isImageElementRenderable,
  markImageReady
} from '../../services/imageLoading';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { CouplePost } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { normalizeHexColor, readableForegroundFor } from '../../utils/colorContrast';
import { postMediaItems } from '../../utils/memoryDisplay';
import { ProfileFeedPinchZoom } from '../profile/ProfileFeedPinchZoom';
import { MemoryMediaLayout } from './MemoryMediaLayout';

export interface MemoryCardVisualProps {
  post: CouplePost;
  authorName: string;
  authorPhoto?: string | null;
  currentUserId?: string | null;
  footerExtra?: ReactNode;
  staticVisual?: boolean;
  exportBranding?: boolean;
  mediaHeightPercent?: number;
  priority?: boolean;
  moreExpanded?: boolean;
  selectedMediaId?: string;
  selectedMediaPreviewSource?: string;
  showShareAction?: boolean;
  showMoreAction?: boolean;
  showActions?: boolean;
  interactiveMode?: 'default' | 'profile-feed' | 'memories-feed';
  onOpen?: (photoIndex: number, source?: string) => void;
  onOpenAuthor?: () => void;
  onInteraction?: (postId: string, liked: boolean, favorited: boolean) => void;
  onShare?: () => void;
  onMore?: () => void;
}

type MemoryCardStyle = CSSProperties & {
  '--memory-card-color': string;
  '--memory-card-foreground': string;
};

export function MemoryCardVisual({
  post,
  authorName,
  authorPhoto,
  currentUserId,
  footerExtra,
  staticVisual = false,
  exportBranding = false,
  mediaHeightPercent = 100,
  priority = false,
  moreExpanded = false,
  selectedMediaId,
  selectedMediaPreviewSource,
  showShareAction = true,
  showMoreAction = true,
  showActions = true,
  interactiveMode = 'default',
  onOpen,
  onOpenAuthor,
  onInteraction,
  onShare,
  onMore
}: MemoryCardVisualProps) {
  const isFeedPinch = interactiveMode === 'profile-feed' || interactiveMode === 'memories-feed';
  const legacySource = getCloudinaryImageUrl(post.media_url);
  const legacyImageRef = useRef<HTMLImageElement>(null);
  const [legacyLoadState, setLegacyLoadState] = useState<{
    source: string;
    status: 'loading' | 'ready' | 'error';
  }>(() => ({ source: legacySource, status: 'loading' }));
  const legacyStatus = legacyLoadState.source === legacySource ? legacyLoadState.status : 'loading';
  const imageFailed = legacyStatus === 'error';
  const imageReady = legacyStatus === 'ready';
  const hasLegacyPreview = Boolean(selectedMediaPreviewSource && selectedMediaPreviewSource !== legacySource);
  const [legacyImageAspect, setLegacyImageAspect] = useState(4 / 3);
  const confirmLegacyImage = useCallback((image: HTMLImageElement | null) => {
    if (!image || !isImageElementRenderable(image, legacySource)) return false;
    markImageReady(legacySource);
    setLegacyLoadState((current) => current.source === legacySource && current.status === 'ready'
      ? current
      : { source: legacySource, status: 'ready' });
    return true;
  }, [legacySource]);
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
  const mediaItems = useMemo(
    () => postMediaItems(post),
    [
      post.cloudinary_public_id,
      post.frame_position_x,
      post.frame_position_y,
      post.frame_zoom,
      post.id,
      post.media,
      post.media_url
    ]
  );
  const passiveProps = staticVisual ? { tabIndex: -1 } : {};
  const cardColor = normalizeHexColor(post.card_color);
  const cardStyle: MemoryCardStyle | undefined = cardColor ? {
    '--memory-card-color': cardColor,
    '--memory-card-foreground': readableForegroundFor(cardColor)
  } : undefined;

  useLayoutEffect(() => {
    confirmLegacyImage(legacyImageRef.current);
  }, [confirmLegacyImage, post.display_aspect_ratio]);

  const legacyMediaContent = !imageFailed ? (
    <>
      {hasLegacyPreview && !imageReady ? (
        <img className="memory-card__cached-preview is-ready" src={selectedMediaPreviewSource} alt="" aria-hidden="true" draggable={false} />
      ) : null}
      {!imageReady && !hasLegacyPreview ? <span className="memory-card__photo-skeleton skeleton-panel" aria-hidden="true" /> : null}
      <img
        ref={legacyImageRef}
        className={imageReady ? 'is-ready' : ''}
        src={legacySource}
        data-export-src={getCloudinaryImageUrl(post.media_url, 'viewer')}
        crossOrigin={staticVisual ? 'anonymous' : undefined}
        alt={post.caption}
        loading={staticVisual || priority ? 'eager' : 'lazy'}
        fetchPriority={staticVisual || priority ? 'high' : 'low'}
        decoding="async"
        onLoad={(event) => {
          const image = event.currentTarget;
          if (!confirmLegacyImage(image)) return;
          if (staticVisual && image.naturalWidth && image.naturalHeight) {
            setLegacyImageAspect(image.naturalWidth / image.naturalHeight);
          }
          void decodeImageElement(image, legacySource);
        }}
        onError={(event) => {
          const image = event.currentTarget;
          if (!image.complete || image.naturalWidth > 0 || !imageElementMatchesSource(image, legacySource)) return;
          setLegacyLoadState({ source: legacySource, status: 'error' });
        }}
      />
    </>
  ) : hasLegacyPreview ? (
    <img className="memory-card__cached-preview is-ready" src={selectedMediaPreviewSource} alt={post.caption} draggable={false} />
  ) : <span className="memory-card__photo-error"><ImageOff size={28} /> Foto indisponível</span>;

  return (
    <article className={cardColor ? 'has-custom-color' : undefined} style={cardStyle}>
      <header className="memory-card__header">
        <button className="memory-card__author" type="button" onClick={onOpenAuthor} disabled={!onOpenAuthor} {...passiveProps}>
          <Avatar src={authorPhoto} name={authorName} size="sm" exportFallback={staticVisual} />
        </button>
        <button className="memory-card__author-copy" type="button" onClick={onOpenAuthor} disabled={!onOpenAuthor} {...passiveProps}>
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
            selectedId={selectedMediaId}
            selectedPreviewSource={selectedMediaPreviewSource}
            staticVisual={staticVisual}
            priority={priority}
            mediaHeightPercent={mediaHeightPercent}
            interactiveMode={interactiveMode}
            onSelect={interactiveMode === 'profile-feed' ? undefined : (_, index, source) => onOpen?.(index, source)}
          />
        </div>
      ) : (
        isFeedPinch && !staticVisual ? (
          <ProfileFeedPinchZoom
            mediaKey={`${post.id}:${legacySource}:${selectedMediaPreviewSource ?? ''}`}
            className="memory-card__photo is-legacy-aspect"
            onOpen={interactiveMode === 'memories-feed' && onOpen ? (source) => onOpen(0, source ?? legacySource) : undefined}
            ariaLabel={`Abrir foto: ${post.caption}`}
          >{legacyMediaContent}</ProfileFeedPinchZoom>
        ) : onOpen && !isFeedPinch ? (
          <button
            className={`memory-card__photo is-legacy-aspect${staticVisual ? ' has-share-media-height' : ''}`}
            type="button"
            onClick={() => onOpen(0)}
            aria-label={`Abrir memória: ${post.caption}`}
            style={staticVisual ? { aspectRatio: legacyImageAspect / (mediaHeightPercent / 100) } : undefined}
            {...passiveProps}
          >{legacyMediaContent}</button>
        ) : (
          <div
            className={`memory-card__photo is-legacy-aspect${staticVisual ? ' has-share-media-height' : ''}`}
            style={staticVisual ? { aspectRatio: legacyImageAspect / (mediaHeightPercent / 100) } : undefined}
          >{legacyMediaContent}</div>
        )
      )}
      <div className="memory-card__footer">
        <p className="memory-card__caption">{post.caption}</p>
        {showActions ? <div className="memory-card__interactions">
          <div className="memory-card__actions-left">
            <span className="memory-card__like">
              <button
                type="button"
                className={isLiked ? 'is-active' : ''}
                aria-label={isLiked ? 'Remover curtida' : 'Curtir memória'}
                aria-pressed={isLiked}
                onClick={() => onInteraction?.(post.id, !isLiked, isFavorited)}
                {...passiveProps}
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
              onClick={() => onInteraction?.(post.id, isLiked, !isFavorited)}
              {...passiveProps}
            >
              <Bookmark size={20} fill={isFavorited ? 'currentColor' : 'none'} />
            </button>
            {showShareAction ? (
              <button type="button" aria-label="Criar arte para compartilhar" onClick={onShare} {...passiveProps}>
                <Send size={20} strokeWidth={1.9} />
              </button>
            ) : null}
          </div>
          {staticVisual ? (exportBranding ? <MemoryExportBrand /> : null) : (
            showMoreAction ? <div className="memory-card__menu">
              <button type="button" aria-label="Mais opções" aria-expanded={moreExpanded} onClick={onMore}>
                <MoreHorizontal size={21} />
              </button>
            </div> : null
          )}
        </div> : null}
        {footerExtra}
      </div>
    </article>
  );
}

export function MemoryExportBrand() {
  return (
    <span className="memory-share-card-brand" aria-label="Love JT">
      <img src="/icons/notification-icon.png" alt="" aria-hidden="true" crossOrigin="anonymous" />
      <strong>LOVE JT</strong>
    </span>
  );
}
