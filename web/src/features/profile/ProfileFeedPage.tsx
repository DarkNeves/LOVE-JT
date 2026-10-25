import { ArrowLeft, Images } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { useRouteLayerFocus } from '../../components/common/useDialogFocus';
import { useAnimatedRouteBack } from '../../components/common/useAnimatedRouteBack';
import { usePhotoMediaViewer } from '../../components/common/usePhotoMediaViewer';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import {
  getCloudinaryImageUrl,
  type ProfileFeedNavigationSeed,
  type ProfileFeedPage as ProfileFeedPageData,
} from '../../services/posts';
import type { CouplePost } from '../../types/domain';
import { isSessionDataAccessDenied, readSessionData, writeSessionData } from '../../utils/sessionDataCache';
import { memoryFeedImageVariant, postMediaItems } from '../../utils/memoryDisplay';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { MemoryCardVisual } from '../memories/MemoryCardVisual';
import { MemoryPhotoViewer, type MemoryViewerPhoto } from '../memories/MemoryPhotoViewer';

type ProfileMode = 'self' | 'partner';
type FeedStatus = 'loading' | 'ready' | 'error';
type ProfileFeedLocationState = {
  fromProfile?: boolean;
  feedSeed?: ProfileFeedNavigationSeed;
};

const PROFILE_FEED_PAGE_SIZE = 10;

function feedScrollTop(viewport: HTMLElement | null) {
  return viewport ? viewport.scrollTop : window.scrollY;
}

function scrollFeedTo(viewport: HTMLElement | null, top: number) {
  (viewport ?? window).scrollTo({ top, behavior: 'instant' });
}

function scrollFeedBy(viewport: HTMLElement | null, top: number) {
  (viewport ?? window).scrollBy({ top, behavior: 'instant' });
}

function uniquePosts(posts: CouplePost[]) {
  return [...new Map(posts.map((post) => [post.id, post])).values()];
}

function ProfileFeedSkeleton() {
  return (
    <div className="profile-feed-skeleton" role="status" aria-label="Carregando publicações do perfil">
      {[0, 1, 2].map((item) => (
        <article key={item}>
          <header><i /><span /><small /></header>
          <b />
          <footer><span /><span /></footer>
        </article>
      ))}
    </div>
  );
}

export function ProfileFeedPage({ mode, overlay = false, covered = false }: { mode: ProfileMode; overlay?: boolean; covered?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const [searchParams] = useSearchParams();
  const { posts, profiles } = useAppServices();
  const { room, userId, user, partner } = useSessionBootstrap();
  const targetUser = mode === 'self' ? user : partner;
  const targetUserId = targetUser?.user_id ?? null;
  const anchorPostId = searchParams.get('post')?.trim() || null;
  const anchorMediaId = searchParams.get('media')?.trim() || null;
  const locationState = location.state as ProfileFeedLocationState | null;
  const navigationSeed = locationState?.feedSeed?.authorUserId === targetUserId
    && locationState.feedSeed.anchorPostId === anchorPostId
    ? locationState.feedSeed
    : null;
  const initialOptions = {
    anchorPostId: anchorPostId ?? undefined,
    limit: PROFILE_FEED_PAGE_SIZE,
    offset: 0,
  };
  const cachedPage = room?.room_id && targetUserId
    ? posts.peekProfileFeed(room.room_id, targetUserId, initialOptions)
    : null;
  const initialPage = navigationSeed?.page ?? cachedPage;
  const [items, setItems] = useState<CouplePost[]>(() => initialPage?.items ?? []);
  const [status, setStatus] = useState<FeedStatus>(() => initialPage ? 'ready' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const [rangeStart, setRangeStart] = useState(initialPage?.offset ?? 0);
  const [total, setTotal] = useState(initialPage?.total ?? 0);
  const [hasPrevious, setHasPrevious] = useState(initialPage?.has_previous ?? false);
  const [hasNext, setHasNext] = useState(initialPage?.has_next ?? false);
  const [anchorMissing, setAnchorMissing] = useState(Boolean(initialPage && !initialPage.anchor_found));
  const [positioned, setPositioned] = useState(Boolean(navigationSeed));
  const [pageSynchronized, setPageSynchronized] = useState(Boolean(cachedPage && !navigationSeed));
  const [isLoadingPrevious, setIsLoadingPrevious] = useState(false);
  const [isLoadingNext, setIsLoadingNext] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const scrollViewportRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const topSentinelRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const postElementsRef = useRef(new Map<string, HTMLElement>());
  const paginationRef = useRef({ previous: false, next: false });
  const prependAnchorRef = useRef<{ postId: string; top: number; scrollTop: number } | null>(null);
  const closingRef = useRef(false);
  const closedRef = useRef(false);
  const closeTimerRef = useRef(0);
  const viewer = usePhotoMediaViewer<MemoryViewerPhoto>();
  const nativeFinishRef = useRef<() => boolean>(() => false);

  useEffect(() => {
    const photo = viewer.photo;
    if (!viewer.isOpen || !photo || status !== 'ready') return;
    if (!items.some((post) => postMediaItems(post).some((media) => media.id === photo.id))) viewer.close();
  }, [items, status, viewer.close, viewer.isOpen, viewer.photo]);

  useEffect(() => () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  }, []);

  useLayoutEffect(() => {
    const viewport = overlay ? scrollViewportRef.current : null;
    scrollFeedTo(viewport, 0);
  }, [overlay]);

  const captureViewportAnchor = useCallback(() => {
    const postElements = listRef.current?.querySelectorAll<HTMLElement>(':scope > .profile-feed-card');
    if (!postElements?.length) return null;
    const viewportTop = headerRef.current?.getBoundingClientRect().bottom ?? 0;
    let anchor = postElements[postElements.length - 1];
    for (const element of postElements) {
      if (element.getBoundingClientRect().bottom > viewportTop) {
        anchor = element;
        break;
      }
    }
    const postId = anchor.dataset.postId;
    const viewport = overlay ? scrollViewportRef.current : null;
    return postId ? { postId, top: anchor.getBoundingClientRect().top, scrollTop: feedScrollTop(viewport) } : null;
  }, [overlay]);

  const applyInitialPage = useCallback((page: ProfileFeedPageData, preservePosition = false) => {
    if (preservePosition) prependAnchorRef.current = captureViewportAnchor();
    setItems(page.items);
    setRangeStart(page.offset);
    setTotal(page.total);
    setHasPrevious(page.has_previous);
    setHasNext(page.has_next);
    setAnchorMissing(Boolean(anchorPostId && !page.anchor_found));
    setStatus('ready');
    setError(null);
    setPageSynchronized(true);
    if (!preservePosition) setPositioned(false);
  }, [anchorPostId, captureViewportAnchor]);

  useEffect(() => {
    if (!room?.room_id || !targetUserId) {
      setItems([]);
      setStatus('ready');
      setPositioned(true);
      return;
    }

    let cancelled = false;
    const cached = posts.peekProfileFeed(room.room_id, targetUserId, initialOptions);
    const hasImmediatePage = Boolean(cached || navigationSeed);
    if (cached) applyInitialPage(cached, Boolean(navigationSeed));
    else if (!navigationSeed) {
      setItems([]);
      setStatus('loading');
      setError(null);
      setPositioned(false);
      setPageSynchronized(false);
    }

    if (cached && posts.isProfileFeedFresh(room.room_id, targetUserId, initialOptions)) {
      return () => { cancelled = true; };
    }

    void posts.listProfileFeed(room.room_id, targetUserId, initialOptions, Boolean(cached)).then((page) => {
      if (!cancelled) applyInitialPage(page, hasImmediatePage);
    }).catch((reason) => {
      if (cancelled) return;
      if (hasImmediatePage && !isSessionDataAccessDenied(reason)) {
        setStatus('ready');
        setPageSynchronized(true);
        return;
      }
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as publicações deste perfil.');
      if (isSessionDataAccessDenied(reason)) setItems([]);
      setStatus('error');
      setPositioned(true);
    });

    return () => { cancelled = true; };
  }, [anchorPostId, applyInitialPage, navigationSeed, posts, room?.room_id, targetUserId]);

  useLayoutEffect(() => {
    if (status !== 'ready' || positioned) return;
    const targetId = anchorPostId && items.some((post) => post.id === anchorPostId)
      ? anchorPostId
      : items[0]?.id;
    if (!targetId) {
      setPositioned(true);
      return;
    }
    const target = postElementsRef.current.get(targetId);
    if (!target) return;
    const viewport = overlay ? scrollViewportRef.current : null;
    const headerHeight = headerRef.current?.offsetHeight ?? 58;
    const viewportTop = viewport?.getBoundingClientRect().top ?? 0;
    const top = feedScrollTop(viewport) + target.getBoundingClientRect().top - viewportTop - headerHeight - 12;
    scrollFeedTo(viewport, Math.max(0, top));
    setPositioned(true);
    target.focus({ preventScroll: true });
  }, [anchorPostId, items, overlay, positioned, status]);

  useLayoutEffect(() => {
    const pending = prependAnchorRef.current;
    if (!pending) return;
    const anchor = postElementsRef.current.get(pending.postId);
    if (anchor) {
      const viewport = overlay ? scrollViewportRef.current : null;
      const userScrollDelta = feedScrollTop(viewport) - pending.scrollTop;
      const expectedTop = pending.top - userScrollDelta;
      scrollFeedBy(viewport, anchor.getBoundingClientRect().top - expectedTop);
    }
    prependAnchorRef.current = null;
  }, [items, overlay]);

  const loadPrevious = useCallback(async () => {
    if (!room?.room_id || !targetUserId || !hasPrevious || paginationRef.current.previous) return;
    paginationRef.current.previous = true;
    setIsLoadingPrevious(true);
    const nextOffset = Math.max(0, rangeStart - PROFILE_FEED_PAGE_SIZE);
    const limit = rangeStart - nextOffset;
    try {
      const page = await posts.listProfileFeed(room.room_id, targetUserId, { limit, offset: nextOffset }, true);
      prependAnchorRef.current = captureViewportAnchor();
      setItems((current) => uniquePosts([...page.items, ...current]));
      setRangeStart(page.offset);
      setTotal(page.total);
      setHasPrevious(page.has_previous);
    } catch {
      prependAnchorRef.current = null;
    } finally {
      paginationRef.current.previous = false;
      setIsLoadingPrevious(false);
    }
  }, [captureViewportAnchor, hasPrevious, posts, rangeStart, room?.room_id, targetUserId]);

  const loadNext = useCallback(async () => {
    if (!room?.room_id || !targetUserId || !hasNext || paginationRef.current.next) return;
    paginationRef.current.next = true;
    setIsLoadingNext(true);
    try {
      const page = await posts.listProfileFeed(room.room_id, targetUserId, {
        limit: PROFILE_FEED_PAGE_SIZE,
        offset: rangeStart + items.length,
      }, true);
      setItems((current) => uniquePosts([...current, ...page.items]));
      setTotal(page.total);
      setHasNext(page.has_next);
    } catch {
      // Keep the already rendered feed available if an incremental page fails.
    } finally {
      paginationRef.current.next = false;
      setIsLoadingNext(false);
    }
  }, [hasNext, items.length, posts, rangeStart, room?.room_id, targetUserId]);

  useEffect(() => {
    if (!positioned || !pageSynchronized || status !== 'ready') return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (entry.target === topSentinelRef.current) void loadPrevious();
        if (entry.target === bottomSentinelRef.current) void loadNext();
      }
    }, { root: overlay ? scrollViewportRef.current : null, rootMargin: '600px 0px' });
    if (topSentinelRef.current) observer.observe(topSentinelRef.current);
    if (bottomSentinelRef.current) observer.observe(bottomSentinelRef.current);
    return () => observer.disconnect();
  }, [loadNext, loadPrevious, overlay, pageSynchronized, positioned, status]);

  const syncInteractionCaches = useCallback((postId: string, interaction: NonNullable<CouplePost['interactions']>[number]) => {
    posts.setCachedInteraction(postId, interaction);
    profiles.updatePostInteraction(postId, interaction);
    if (!room?.room_id || !userId) return;
    for (const key of [`memories:${room.room_id}:${userId}`, `home-posts:${room.room_id}:${userId}`]) {
      const cached = readSessionData<CouplePost[]>(key);
      if (!cached.hit || !cached.value.some((post) => post.id === postId)) continue;
      writeSessionData(key, cached.value.map((post) => post.id === postId ? {
        ...post,
        interactions: [
          ...(post.interactions ?? []).filter((item) => item.user_id !== interaction.user_id),
          interaction,
        ],
      } : post));
    }
  }, [posts, profiles, room?.room_id, userId]);

  const updateInteraction = useCallback((postId: string, liked: boolean, favorited: boolean) => {
    if (!userId) return;
    const previous = items.find((post) => post.id === postId);
    if (!previous) return;
    const replaceInteraction = (post: CouplePost, interaction: NonNullable<CouplePost['interactions']>[number]) => ({
      ...post,
      interactions: [
        ...(post.interactions ?? []).filter((item) => item.user_id !== userId),
        interaction,
      ],
    });
    const optimistic = {
      post_id: postId,
      user_id: userId,
      liked,
      favorited,
      updated_at: new Date().toISOString(),
    };
    setItems((current) => current.map((post) => post.id === postId ? replaceInteraction(post, optimistic) : post));
    syncInteractionCaches(postId, optimistic);
    void posts.updateInteraction(postId, userId, liked, favorited).then((saved) => {
      setItems((current) => current.map((post) => post.id === postId ? replaceInteraction(post, saved) : post));
      syncInteractionCaches(postId, saved);
    }).catch(() => {
      setItems((current) => current.map((post) => post.id === postId ? previous : post));
      syncInteractionCaches(postId, previous.interactions?.find((item) => item.user_id === userId) ?? {
        post_id: postId,
        user_id: userId,
        liked: false,
        favorited: false,
        updated_at: previous.updated_at,
      });
    });
  }, [items, posts, syncInteractionCaches, userId]);

  const finishClose = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = 0;
    }
    if (nativeFinishRef.current()) return;
    if (locationState?.fromProfile) navigate(-1);
    else navigate(mode === 'self' ? '/app/profile' : '/app/profile/partner', { replace: true });
  }, [locationState?.fromProfile, mode, navigate]);

  const goBack = useCallback(() => {
    if (closingRef.current) return;
    if (!overlay || reduceMotion) {
      closingRef.current = true;
      finishClose();
      return;
    }
    closingRef.current = true;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(finishClose, 440);
  }, [finishClose, overlay, reduceMotion]);

  useRouteLayerFocus(scrollViewportRef, goBack, !overlay || covered);
  nativeFinishRef.current = useAnimatedRouteBack(overlay && !covered, location.key, goBack, () => {
    window.clearTimeout(closeTimerRef.current);
    closingRef.current = false;
    closedRef.current = false;
    setIsClosing(false);
  });

  const authorName = targetUser?.username ?? (mode === 'self' ? 'Você' : 'Seu amor');
  const authorPhotoSource = targetUser?.avatar_url ?? targetUser?.photo_url ?? null;
  const authorPhoto = authorPhotoSource ? getCloudinaryImageUrl(authorPhotoSource, 'thumbnail') : null;

  const content = (
    <PageTransition flushTop>
      <div className="app-page profile-feed-page">
        <header ref={headerRef} className="profile-feed-header">
          <button type="button" onClick={goBack} aria-label={`Voltar ao perfil de ${authorName}`}><ArrowLeft /></button>
          <div><span className="eyebrow">PUBLICAÇÕES</span><strong>{authorName}</strong></div>
          <Avatar src={authorPhoto} name={authorName} size="sm" />
        </header>

        {status === 'loading' ? <ProfileFeedSkeleton /> : status === 'error' ? (
          <section className="profile-feed-state" role="alert">
            <Images aria-hidden="true" />
            <strong>Não foi possível abrir este feed.</strong>
            <p>{error}</p>
            <button type="button" onClick={goBack}>Voltar ao perfil</button>
          </section>
        ) : items.length === 0 ? (
          <section className="profile-feed-state">
            <Images aria-hidden="true" />
            <strong>Nenhuma publicação disponível.</strong>
            <p>Esta memória pode ter sido removida.</p>
            <button type="button" onClick={goBack}>Voltar ao perfil</button>
          </section>
        ) : (
          <>
            {anchorMissing ? <p className="profile-feed-notice" role="status">A publicação selecionada não está mais disponível. Exibindo as memórias mais próximas.</p> : null}
            <div ref={topSentinelRef} className="profile-feed-sentinel" aria-hidden="true" />
            <div className="profile-feed-list-shell">
              {isLoadingPrevious ? <div className="profile-feed-page-loader profile-feed-page-loader--previous" role="status" aria-label="Carregando publicações anteriores"><i /><i /><i /></div> : null}
              <div ref={listRef} className={`profile-feed-list${positioned ? ' is-positioned' : ''}`}>
                {items.map((post) => (
                  <div
                    key={post.id}
                    ref={(element) => {
                      if (element) postElementsRef.current.set(post.id, element);
                      else postElementsRef.current.delete(post.id);
                    }}
                    className="memory-card profile-feed-card"
                    data-post-id={post.id}
                    tabIndex={-1}
                    aria-current={post.id === anchorPostId ? 'true' : undefined}
                  >
                    <MemoryCardVisual
                      post={post}
                      interactiveMode="profile-feed"
                      authorName={authorName}
                      authorPhoto={authorPhoto}
                      currentUserId={userId}
                      priority={post.id === anchorPostId}
                      selectedMediaId={post.id === anchorPostId ? anchorMediaId ?? undefined : undefined}
                      selectedMediaPreviewSource={post.id === anchorPostId && navigationSeed?.previewMediaId === anchorMediaId
                        ? navigationSeed.previewSource
                        : undefined}
                      showShareAction={false}
                      showMoreAction={false}
                      onOpen={(photoIndex, source) => {
                        const mediaItems = postMediaItems(post);
                        const media = mediaItems[photoIndex];
                        if (!media) return;
                        // The gallery handoff can still show its cropped thumbnail.
                        // Use the existing feed URL in that case, never its crop.
                        const variant = post.display_aspect_ratio
                          ? memoryFeedImageVariant(post.memory_layout ?? (mediaItems.length > 1 ? 'mosaic' : 'single'), mediaItems.length, photoIndex, media.zoom)
                          : 'feed';
                        const viewerSource = source && source !== navigationSeed?.previewSource
                          ? source : getCloudinaryImageUrl(media.url, variant);
                        viewer.open({
                          id: media.id, imageUrl: media.url, source: viewerSource,
                          alt: `${post.caption} — foto ${photoIndex + 1}`,
                          dateValue: post.created_at, kind: 'memoria', position: photoIndex,
                        });
                      }}
                      onInteraction={updateInteraction}
                    />
                  </div>
                ))}
              </div>
            </div>
            <div ref={bottomSentinelRef} className="profile-feed-sentinel" aria-hidden="true" />
            {isLoadingNext ? <div className="profile-feed-page-loader" role="status" aria-label="Carregando mais publicações"><i /><i /><i /></div> : null}
            {!hasNext && items.length === total ? <p className="profile-feed-end">Você chegou ao começo dessas memórias.</p> : null}
          </>
        )}
      </div>
    </PageTransition>
  );

  const photoViewer = <MemoryPhotoViewer photo={viewer.photo} isOpen={viewer.isOpen} onClose={viewer.close} onExitComplete={viewer.clear} />;

  return overlay ? (
    <div
      ref={scrollViewportRef}
      className={`profile-feed-route-layer${isClosing ? ' is-closing' : ''}`}
      role="main"
      inert={covered}
      aria-hidden={covered ? true : undefined}
      aria-label={`Publicações de ${authorName}`}
      aria-busy={isClosing}
      tabIndex={-1}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && event.animationName === 'profile-route-layer-exit' && isClosing) finishClose();
      }}
    >
      {content}
      {photoViewer}
    </div>
  ) : <>{content}{photoViewer}</>;
}
