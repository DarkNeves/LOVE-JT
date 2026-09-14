import { Bookmark, Heart, ImageOff, MoreHorizontal, Send } from 'lucide-react';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { Avatar } from '../../components/common/Avatar';
import { getCloudinaryImageUrl } from '../../services/posts';
import type { CouplePost } from '../../types/domain';
import { formatDateOnly } from '../../utils/date';
import { normalizeHexColor, readableForegroundFor } from '../../utils/colorContrast';
import { postMediaItems } from '../../utils/memoryDisplay';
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
  moreExpanded?: boolean;
  onOpen?: (photoIndex: number) => void;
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
  moreExpanded = false,
  onOpen,
  onOpenAuthor,
  onInteraction,
  onShare,
  onMore
}: MemoryCardVisualProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [legacyImageAspect, setLegacyImageAspect] = useState(4 / 3);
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
  const passiveProps = staticVisual ? { tabIndex: -1 } : {};
  const cardColor = normalizeHexColor(post.card_color);
  const cardStyle: MemoryCardStyle | undefined = cardColor ? {
    '--memory-card-color': cardColor,
    '--memory-card-foreground': readableForegroundFor(cardColor)
  } : undefined;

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
            staticVisual={staticVisual}
            mediaHeightPercent={mediaHeightPercent}
            onSelect={(_, index) => onOpen?.(index)}
          />
        </div>
      ) : (
        <button
          className={`memory-card__photo is-legacy-aspect${staticVisual ? ' has-share-media-height' : ''}`}
          type="button"
          onClick={() => onOpen?.(0)}
          aria-label={`Abrir memória: ${post.caption}`}
          style={staticVisual ? { aspectRatio: legacyImageAspect / (mediaHeightPercent / 100) } : undefined}
          {...passiveProps}
        >
          {!imageFailed ? (
            <>
              {!imageReady ? <span className="memory-card__photo-skeleton skeleton-panel" aria-hidden="true" /> : null}
              <img
                className={imageReady ? 'is-ready' : ''}
                src={getCloudinaryImageUrl(post.media_url)}
                data-export-src={getCloudinaryImageUrl(post.media_url, 'viewer')}
                crossOrigin={staticVisual ? 'anonymous' : undefined}
                alt={post.caption}
                loading={staticVisual ? 'eager' : 'lazy'}
                decoding="async"
                onLoad={(event) => {
                  const image = event.currentTarget;
                  if (staticVisual && image.naturalWidth && image.naturalHeight) {
                    setLegacyImageAspect(image.naturalWidth / image.naturalHeight);
                  }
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
