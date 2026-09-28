import { ArrowLeft, Images } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { Avatar } from '../../components/common/Avatar';
import { PageTransition } from '../../components/motion/LoveMotion';
import { useAppServices } from '../../services/AppServicesProvider';
import { getCloudinaryImageUrl, type ProfileFeedPage as ProfileFeedPageData } from '../../services/posts';
import type { CouplePost } from '../../types/domain';
import { useSessionBootstrap } from '../auth/SessionBootstrapProvider';
import { MemoryCardVisual } from '../memories/MemoryCardVisual';

type ProfileMode = 'self' | 'partner';
type FeedStatus = 'loading' | 'ready' | 'error';

const PROFILE_FEED_PAGE_SIZE = 10;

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

export function ProfileFeedPage({ mode }: { mode: ProfileMode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { posts } = useAppServices();
  const { room, userId, user, partner } = useSessionBootstrap();
  const targetUser = mode === 'self' ? user : partner;
  const targetUserId = targetUser?.user_id ?? null;
  const anchorPostId = searchParams.get('post')?.trim() || null;
  const anchorMediaId = searchParams.get('media')?.trim() || null;
  const initialOptions = {
    anchorPostId: anchorPostId ?? undefined,
    limit: PROFILE_FEED_PAGE_SIZE,
    offset: 0,
  };
  const cachedPage = room?.room_id && targetUserId
    ? posts.peekProfileFeed(room.room_id, targetUserId, initialOptions)
    : null;
  const [items, setItems] = useState<CouplePost[]>(() => cachedPage?.items ?? []);
  const [status, setStatus] = useState<FeedStatus>(() => cachedPage ? 'ready' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const [rangeStart, setRangeStart] = useState(cachedPage?.offset ?? 0);
  const [total, setTotal] = useState(cachedPage?.total ?? 0);
  const [hasPrevious, setHasPrevious] = useState(cachedPage?.has_previous ?? false);
  const [hasNext, setHasNext] = useState(cachedPage?.has_next ?? false);
  const [anchorMissing, setAnchorMissing] = useState(Boolean(cachedPage && !cachedPage.anchor_found));
  const [positioned, setPositioned] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isLoadingPrevious, setIsLoadingPrevious] = useState(false);
  const [isLoadingNext, setIsLoadingNext] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const topSentinelRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const postElementsRef = useRef(new Map<string, HTMLElement>());
  const paginationRef = useRef({ previous: false, next: false });
  const prependAnchorRef = useRef<{ postId: string; top: number } | null>(null);

  const applyInitialPage = useCallback((page: ProfileFeedPageData, preservePosition = false) => {
    setItems(page.items);
    setRangeStart(page.offset);
    setTotal(page.total);
    setHasPrevious(page.has_previous);
    setHasNext(page.has_next);
    setAnchorMissing(Boolean(anchorPostId && !page.anchor_found));
    setStatus('ready');
    setError(null);
    if (!preservePosition) setPositioned(false);
  }, [anchorPostId]);

  useEffect(() => {
    if (!room?.room_id || !targetUserId) {
      setItems([]);
      setStatus('ready');
      setPositioned(true);
      return;
    }

    let cancelled = false;
    const cached = posts.peekProfileFeed(room.room_id, targetUserId, initialOptions);
    if (cached) applyInitialPage(cached);
    else {
      setItems([]);
      setStatus('loading');
      setError(null);
      setPositioned(false);
    }

    void posts.listProfileFeed(room.room_id, targetUserId, initialOptions, Boolean(cached)).then((page) => {
      if (!cancelled) applyInitialPage(page, Boolean(cached));
    }).catch((reason) => {
      if (cancelled) return;
      setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as publicações deste perfil.');
      setStatus('error');
      setPositioned(true);
    });

    return () => { cancelled = true; };
  }, [anchorPostId, applyInitialPage, posts, room?.room_id, targetUserId]);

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
    const headerHeight = headerRef.current?.offsetHeight ?? 58;
    const top = window.scrollY + target.getBoundingClientRect().top - headerHeight - 12;
    window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
    setPositioned(true);
    window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
  }, [anchorPostId, items, positioned, status]);

  useLayoutEffect(() => {
    const pending = prependAnchorRef.current;
    if (!pending) return;
    const anchor = postElementsRef.current.get(pending.postId);
    if (anchor) window.scrollBy({ top: anchor.getBoundingClientRect().top - pending.top, behavior: 'auto' });
    prependAnchorRef.current = null;
  }, [items]);

  const loadPrevious = useCallback(async () => {
    if (!room?.room_id || !targetUserId || !hasPrevious || paginationRef.current.previous) return;
    paginationRef.current.previous = true;
    setIsLoadingPrevious(true);
    const nextOffset = Math.max(0, rangeStart - PROFILE_FEED_PAGE_SIZE);
    const limit = rangeStart - nextOffset;
    const firstPost = items[0];
    const firstElement = firstPost ? postElementsRef.current.get(firstPost.id) : null;
    if (firstPost && firstElement) {
      prependAnchorRef.current = { postId: firstPost.id, top: firstElement.getBoundingClientRect().top };
    }
    try {
      const page = await posts.listProfileFeed(room.room_id, targetUserId, { limit, offset: nextOffset }, true);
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
  }, [hasPrevious, items, posts, rangeStart, room?.room_id, targetUserId]);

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
    if (!positioned || status !== 'ready') return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (entry.target === topSentinelRef.current) void loadPrevious();
        if (entry.target === bottomSentinelRef.current) void loadNext();
      }
    }, { rootMargin: '600px 0px' });
    if (topSentinelRef.current) observer.observe(topSentinelRef.current);
    if (bottomSentinelRef.current) observer.observe(bottomSentinelRef.current);
    return () => observer.disconnect();
  }, [loadNext, loadPrevious, positioned, status]);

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
    void posts.updateInteraction(postId, userId, liked, favorited).then((saved) => {
      setItems((current) => current.map((post) => post.id === postId ? replaceInteraction(post, saved) : post));
    }).catch(() => {
      setItems((current) => current.map((post) => post.id === postId ? previous : post));
    });
  }, [items, posts, userId]);

  const completeExit = useCallback(() => {
    if ((location.state as { fromProfile?: boolean } | null)?.fromProfile) navigate(-1);
    else navigate(mode === 'self' ? '/app/profile' : '/app/profile/partner', { replace: true });
  }, [location.state, mode, navigate]);

  const goBack = useCallback(() => {
    if (!isLeaving) setIsLeaving(true);
  }, [isLeaving]);

  const authorName = targetUser?.username ?? (mode === 'self' ? 'Você' : 'Seu amor');
  const authorPhotoSource = targetUser?.avatar_url ?? targetUser?.photo_url ?? null;
  const authorPhoto = authorPhotoSource ? getCloudinaryImageUrl(authorPhotoSource, 'thumbnail') : null;

  return (
    <PageTransition flushTop leaving={isLeaving} onLeaveComplete={completeExit}>
      <div className="app-page profile-feed-page">
        <header ref={headerRef} className="profile-feed-header">
          <button type="button" onClick={goBack} disabled={isLeaving} aria-label={`Voltar ao perfil de ${authorName}`}><ArrowLeft /></button>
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
            {isLoadingPrevious ? <div className="profile-feed-page-loader" aria-label="Carregando publicações anteriores"><i /><i /><i /></div> : null}
            <div className={`profile-feed-list${positioned ? ' is-positioned' : ''}`}>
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
                    authorName={authorName}
                    authorPhoto={authorPhoto}
                    currentUserId={userId}
                    priority={post.id === anchorPostId}
                    selectedMediaId={post.id === anchorPostId ? anchorMediaId ?? undefined : undefined}
                    showShareAction={false}
                    showMoreAction={false}
                    onInteraction={updateInteraction}
                  />
                </div>
              ))}
            </div>
            <div ref={bottomSentinelRef} className="profile-feed-sentinel" aria-hidden="true" />
            {isLoadingNext ? <div className="profile-feed-page-loader" aria-label="Carregando mais publicações"><i /><i /><i /></div> : null}
            {!hasNext && items.length === total ? <p className="profile-feed-end">Você chegou ao começo dessas memórias.</p> : null}
          </>
        )}
      </div>
    </PageTransition>
  );
}
